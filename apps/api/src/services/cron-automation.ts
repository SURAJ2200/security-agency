import { randomUUID } from "node:crypto";
import { db, id, nowIso } from "../db/index.js";
import {
  aggregateMonthlyAttendance,
  getDaysInMonth,
  processDirtyTimesheetQueue,
  syncDailyTimesheetsForScope,
  type MonthlyReadinessReport,
} from "./attendance-timesheet-engine.js";
import { auditExtended } from "./audit.js";
import type { DataScope } from "./data-isolation.js";
import { notify } from "./notifications.js";
import { finalizeAttendancePeriodForScope, generateDraftPayrollRunForScope } from "./payroll-engine.js";
import { addDaysIso } from "./shift-scheduler.js";

export type CronJobType = "morning" | "night" | "tick" | "dispatch" | "preview" | "finalization" | "retry";
export type CronExecutionSource = "vercel_cron" | "external_cron" | "manual" | "retry" | "dry_run" | "test";

export type AutomationSettingsRecord = {
  id: string;
  organization_id: string;
  automation_enabled: number;
  morning_enabled: number;
  morning_time: string;
  night_enabled: number;
  night_time: string;
  timezone: string;
  payroll_cycle: string;
  month_end_preview_days_before: number;
  verification_cutoff_hours: number;
  offline_grace_minutes: number;
  auto_finalization_enabled: number;
  auto_payroll_enabled: number;
  max_retries: number;
  retry_delay_seconds: number;
  failure_recipients_json: string;
  execution_timeout_seconds: number;
  catch_up_limit_days: number;
  branch_scope_id: string | null;
  process_production_scope: number;
  process_test_scope: number;
  updated_by: string | null;
  updated_at: string;
};

export async function getOrCreateAutomationSettings(organizationId: string): Promise<AutomationSettingsRecord> {
  const existing = (await db
    .prepare(`SELECT * FROM automation_settings WHERE organization_id = ? LIMIT 1`)
    .get(organizationId)) as AutomationSettingsRecord | undefined;
  if (existing) return existing;

  const newId = id("aut_");
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO automation_settings (
         id, organization_id, automation_enabled, morning_enabled, morning_time,
         night_enabled, night_time, timezone, payroll_cycle,
         month_end_preview_days_before, verification_cutoff_hours, offline_grace_minutes,
         auto_finalization_enabled, auto_payroll_enabled, max_retries, retry_delay_seconds,
         failure_recipients_json, execution_timeout_seconds, catch_up_limit_days,
         process_production_scope, process_test_scope, created_at, updated_at
       ) VALUES (?, ?, 0, 1, '09:30', 1, '23:30', 'Asia/Kolkata', 'monthly', 1, 24, 120, 0, 0, 3, 60, '["super_admin","finance_manager","hr_manager"]', 25, 7, 1, 0, ?, ?)
       ON CONFLICT (organization_id) DO NOTHING`,
    )
    .run(newId, organizationId, now, now);

  return (await db
    .prepare(`SELECT * FROM automation_settings WHERE organization_id = ? LIMIT 1`)
    .get(organizationId)) as AutomationSettingsRecord;
}

export function getZonedDateAndTime(now: Date, timezone = "Asia/Kolkata"): { date: string; time: string; month: string } {
  const safeTz = timezone || "Asia/Kolkata";
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return { date, time, month: date.slice(0, 7) };
}

export function computeNextRunIso(settings: AutomationSettingsRecord, now: Date = new Date()): string | null {
  if (!settings.automation_enabled) return null;
  const { date, time } = getZonedDateAndTime(now, settings.timezone);
  const candidates: string[] = [];
  if (settings.morning_enabled) {
    const d = time < settings.morning_time ? date : addDaysIso(date, 1);
    candidates.push(`${d} ${settings.morning_time} ${settings.timezone}`);
  }
  if (settings.night_enabled) {
    const d = time < settings.night_time ? date : addDaysIso(date, 1);
    candidates.push(`${d} ${settings.night_time} ${settings.timezone}`);
  }
  candidates.sort();
  return candidates[0] || null;
}

/**
 * Atomic PostgreSQL distributed lock with fencing token and expired stale-lock eviction.
 * Single UPSERT statement prevents READ COMMITTED race conditions across concurrent workers.
 */
export async function acquireDistributedCronLock(
  lockKey: string,
  ownerRunId: string,
  ttlSeconds: number,
  now: Date,
  resourceScope?: string,
): Promise<{ acquired: boolean; lockToken: string | null }> {
  const nowStr = now.toISOString();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();
  const lockToken = randomUUID();

  const row = (await db
    .prepare(
      `INSERT INTO cron_locks (lock_key, owner_run_id, lock_token, resource_scope, acquired_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (lock_key) DO UPDATE
         SET owner_run_id = excluded.owner_run_id,
             lock_token = excluded.lock_token,
             resource_scope = excluded.resource_scope,
             acquired_at = excluded.acquired_at,
             expires_at = excluded.expires_at
       WHERE cron_locks.expires_at < excluded.acquired_at
       RETURNING owner_run_id, lock_token`,
    )
    .get(lockKey, ownerRunId, lockToken, resourceScope ?? null, nowStr, expiresAt)) as
    | { owner_run_id: string; lock_token: string }
    | undefined;

  if (!row || row.owner_run_id !== ownerRunId || row.lock_token !== lockToken) {
    return { acquired: false, lockToken: null };
  }
  return { acquired: true, lockToken };
}

/**
 * Verifies fencing token ownership so a paused/stale worker cannot continue mutating data after lock expiry.
 */
export async function assertCronLockOwnership(
  lockKey: string,
  ownerRunId: string,
  lockToken: string | null,
  now: Date = new Date(),
): Promise<boolean> {
  if (!lockToken) return false;
  const row = (await db
    .prepare(`SELECT owner_run_id, lock_token, expires_at FROM cron_locks WHERE lock_key = ?`)
    .get(lockKey)) as { owner_run_id: string; lock_token: string; expires_at: string } | undefined;
  return Boolean(
    row &&
      row.owner_run_id === ownerRunId &&
      row.lock_token === lockToken &&
      row.expires_at >= now.toISOString(),
  );
}

export async function releaseDistributedCronLock(lockKey: string, ownerRunId: string, lockToken?: string | null): Promise<void> {
  if (lockToken) {
    await db
      .prepare(`DELETE FROM cron_locks WHERE lock_key = ? AND owner_run_id = ? AND lock_token = ?`)
      .run(lockKey, ownerRunId, lockToken);
  } else {
    await db.prepare(`DELETE FROM cron_locks WHERE lock_key = ? AND owner_run_id = ?`).run(lockKey, ownerRunId);
  }
}

/**
 * Atomically claims a scheduled slot for (organization_id, data_scope, local_date, slot_type).
 * Ensures exactly ONE logical morning and ONE logical night run per date & scope.
 */
export async function claimScheduledCronSlot(params: {
  organizationId: string;
  dataScope: DataScope;
  localDate: string;
  slotType: "morning" | "night";
  scheduledTime: string;
  cronRunId: string;
}): Promise<boolean> {
  const row = (await db
    .prepare(
      `INSERT INTO cron_scheduled_slots (
         id, organization_id, data_scope, local_date, slot_type, scheduled_time, cron_run_id, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'triggered')
       ON CONFLICT (organization_id, data_scope, local_date, slot_type) DO NOTHING
       RETURNING id`,
    )
    .get(
      id("slot_"),
      params.organizationId,
      params.dataScope,
      params.localDate,
      params.slotType,
      params.scheduledTime,
      params.cronRunId,
    )) as { id: string } | undefined;
  return Boolean(row?.id);
}

export async function queueOutboxNotification(input: {
  organizationId: string;
  dataScope: DataScope;
  roleOrUserIds: { roles?: string[]; userIds?: string[] };
  title: string;
  body: string;
  category: string;
  meta: Record<string, unknown>;
  dedupeKey: string;
}): Promise<number> {
  const recipients = new Set<string>(input.roleOrUserIds.userIds || []);
  if (input.roleOrUserIds.roles?.length && input.dataScope === "production") {
    const ph = input.roleOrUserIds.roles.map(() => "?").join(",");
    const users = (await db
      .prepare(
        `SELECT id FROM users
         WHERE organization_id = ? AND is_active = 1 AND is_demo = 0 AND role IN (${ph})`,
      )
      .all(input.organizationId, ...input.roleOrUserIds.roles)) as Array<{ id: string }>;
    for (const u of users) recipients.add(u.id);
  }

  let queued = 0;
  for (const userId of recipients) {
    const dKey = `${input.dedupeKey}:${userId}`;
    const exists = await db.prepare(`SELECT id FROM notification_outbox WHERE dedupe_key = ? LIMIT 1`).get(dKey);
    if (exists) continue;
    await db
      .prepare(
        `INSERT INTO notification_outbox (
           id, organization_id, data_scope, user_id, title, body, category, meta_json, dedupe_key, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      )
      .run(
        id("out_"),
        input.organizationId,
        input.dataScope,
        userId,
        input.title,
        input.body,
        input.category,
        JSON.stringify(input.meta),
        dKey,
      );
    queued += 1;
  }
  return queued;
}

export async function flushNotificationOutbox(organizationId: string, maxItems = 50): Promise<{ sent: number; failed: number }> {
  const rows = (await db
    .prepare(
      `SELECT * FROM notification_outbox
       WHERE organization_id = ? AND status IN ('pending', 'failed') AND attempts < 3
       ORDER BY created_at ASC LIMIT ?`,
    )
    .all(organizationId, maxItems)) as Array<any>;

  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      await notify({
        userId: r.user_id,
        title: r.title,
        body: r.body,
        category: r.category,
        meta: JSON.parse(String(r.meta_json || "{}")),
        channels: r.data_scope === "test" ? ["in_app"] : ["in_app", "email"],
        dedupeKey: r.dedupe_key || undefined,
      });
      await db
        .prepare(`UPDATE notification_outbox SET status = 'sent', attempts = attempts + 1, sent_at = ? WHERE id = ?`)
        .run(nowIso(), r.id);
      sent += 1;
    } catch (err) {
      await db
        .prepare(`UPDATE notification_outbox SET status = 'failed', attempts = attempts + 1, last_error = ? WHERE id = ?`)
        .run(err instanceof Error ? err.message : String(err), r.id);
      failed += 1;
    }
  }
  return { sent, failed };
}

/**
 * Evaluates all due scheduled slots for today and missed days within `catch_up_limit_days`
 * using `cron_scheduled_slots`, ensuring exactly 1 morning and 1 night run per org/scope/date.
 */
export async function dispatchDueScheduledSlots(params: {
  organizationId: string;
  dataScope: DataScope;
  executionSource: CronExecutionSource;
  now?: Date;
}): Promise<Array<Record<string, any>>> {
  const now = params.now || new Date();
  const settings = await getOrCreateAutomationSettings(params.organizationId);
  if (!settings.automation_enabled) {
    return [{ status: "skipped", reason: "Automation disabled in settings", dataScope: params.dataScope }];
  }
  if (params.dataScope === "production" && !settings.process_production_scope) {
    return [{ status: "skipped", reason: "Production scope processing disabled", dataScope: params.dataScope }];
  }
  if (params.dataScope === "test" && !settings.process_test_scope) {
    return [{ status: "skipped", reason: "Test scope processing disabled", dataScope: params.dataScope }];
  }

  const zoned = getZonedDateAndTime(now, settings.timezone);
  const catchUpDays = Math.min(31, Math.max(0, Number(settings.catch_up_limit_days || 7)));
  const candidates: Array<{ localDate: string; slotType: "morning" | "night"; scheduledTime: string }> = [];

  for (let offset = catchUpDays; offset >= 0; offset--) {
    const d = offset === 0 ? zoned.date : addDaysIso(zoned.date, -offset);
    if (settings.morning_enabled) {
      if (offset > 0 || zoned.time >= settings.morning_time) {
        candidates.push({ localDate: d, slotType: "morning", scheduledTime: settings.morning_time });
      }
    }
    if (settings.night_enabled) {
      if (offset > 0 || zoned.time >= settings.night_time) {
        candidates.push({ localDate: d, slotType: "night", scheduledTime: settings.night_time });
      }
    }
  }

  const existingSlots = (await db
    .prepare(
      `SELECT local_date, slot_type FROM cron_scheduled_slots
       WHERE organization_id = ? AND data_scope = ? AND local_date >= ?`,
    )
    .all(params.organizationId, params.dataScope, addDaysIso(zoned.date, -catchUpDays))) as Array<{
    local_date: string;
    slot_type: string;
  }>;
  const claimedSet = new Set(existingSlots.map((s) => `${s.local_date}:${s.slot_type}`));

  const outcomes: Array<Record<string, any>> = [];
  for (const cand of candidates) {
    if (claimedSet.has(`${cand.localDate}:${cand.slotType}`)) continue;
    const res = await executeAutomationJob({
      organizationId: params.organizationId,
      jobType: cand.slotType,
      executionSource: params.executionSource,
      dataScope: params.dataScope,
      slotDate: cand.localDate,
      now,
    });
    outcomes.push({ localDate: cand.localDate, slotType: cand.slotType, ...res });
  }

  // Also execute any due bounded technical retries
  const retryRes = await processDueAutomationRetries({
    organizationId: params.organizationId,
    dataScope: params.dataScope,
    now,
  });
  if (retryRes.length > 0) {
    outcomes.push(...retryRes);
  }

  if (outcomes.length === 0) {
    return [{ status: "skipped", reason: "All configured scheduled slots already executed", dataScope: params.dataScope }];
  }
  return outcomes;
}

/**
 * Automatically retries failed/timed-out cron jobs respecting `max_retries` and exponential `retry_delay_seconds`.
 */
export async function processDueAutomationRetries(params: {
  organizationId: string;
  dataScope?: DataScope;
  now?: Date;
}): Promise<Array<Record<string, any>>> {
  const now = params.now || new Date();
  const settings = await getOrCreateAutomationSettings(params.organizationId);
  const scopeFilter = params.dataScope ? " AND data_scope = ?" : "";
  const scopeArgs = params.dataScope ? [params.dataScope] : [];

  const due = (await db
    .prepare(
      `SELECT * FROM cron_job_runs
       WHERE organization_id = ?${scopeFilter}
         AND status IN ('retrying', 'timed_out')
         AND retry_eligible = 1
         AND (next_retry_at IS NULL OR next_retry_at <= ?)
       ORDER BY started_at ASC
       LIMIT 3`,
    )
    .all(params.organizationId, ...scopeArgs, now.toISOString())) as Array<any>;

  const results: Array<Record<string, any>> = [];
  for (const prev of due) {
    const nextAttempt = Number(prev.attempt_number || 1) + 1;
    if (nextAttempt > Number(settings.max_retries || 3) + 1) {
      await db
        .prepare(
          `UPDATE cron_job_runs
           SET status = 'failed',
               error_code = COALESCE(error_code, 'MAX_RETRIES_EXCEEDED'),
               retry_eligible = 0
           WHERE id = ?`,
        )
        .run(prev.id);
      continue;
    }

    // Consume previous row's retry eligibility atomically before executing replacement attempt
    const claimed = await db
      .prepare(`UPDATE cron_job_runs SET status = 'retried', retry_eligible = 0 WHERE id = ? AND retry_eligible = 1`)
      .run(prev.id);
    if (claimed.changes !== 1) continue;

    let cursorPeriod: string | undefined;
    try {
      const parsed = JSON.parse(String(prev.checkpoint_json || "{}"));
      cursorPeriod = parsed.periodMonth;
    } catch {
      cursorPeriod = undefined;
    }

    const res = await executeAutomationJob({
      organizationId: params.organizationId,
      jobType: (prev.job_type as CronJobType) || "retry",
      executionSource: "retry",
      dataScope: (prev.data_scope as DataScope) || "production",
      branchId: prev.branch_id ?? null,
      periodMonth: cursorPeriod || prev.period_month,
      triggeredBy: prev.triggered_by ?? null,
      attemptNumber: nextAttempt,
      parentRunId: prev.parent_run_id || prev.id,
      now,
    });
    results.push({ retriedFromRunId: prev.id, ...res });
  }
  return results;
}

/**
 * Core idempotent cron/automation runner with atomic distributed locking,
 * permanent dirty-record queue draining, ALL historical open periods evaluation,
 * automatic bounded retries, continuation budgets for 30s serverless limits, and 100% read-only dry-run.
 */
export async function executeAutomationJob(params: {
  organizationId: string;
  jobType: CronJobType;
  executionSource: CronExecutionSource;
  dataScope?: DataScope;
  branchId?: string | null;
  periodMonth?: string;
  slotDate?: string;
  triggeredBy?: string | null;
  dryRun?: boolean;
  attemptNumber?: number;
  parentRunId?: string | null;
  now?: Date;
}): Promise<{
  runId: string;
  status: string;
  dryRun: boolean;
  summary: Record<string, any>;
}> {
  const now = params.now || new Date();
  const startedMs = Date.now();
  const settings = await getOrCreateAutomationSettings(params.organizationId);
  const dataScope: DataScope = params.dataScope || "production";
  const branchId = params.branchId !== undefined ? params.branchId : settings.branch_scope_id;
  const zoned = getZonedDateAndTime(now, settings.timezone);
  const activePeriod = params.periodMonth || zoned.month;
  const dryRun = Boolean(params.dryRun || params.executionSource === "dry_run");
  const runId = id("cron_");
  const correlationId = id("corr_");
  const startedAt = now.toISOString();
  const attemptNumber = params.attemptNumber ?? 1;

  const isScheduled = params.executionSource === "vercel_cron" || params.executionSource === "external_cron";
  const slotDate = params.slotDate || zoned.date;

  // Enforce automation & scope flags on scheduled executions
  if (isScheduled && !settings.automation_enabled) {
    return { runId, status: "skipped", dryRun, summary: { reason: "Automation disabled in settings" } };
  }
  if (isScheduled && dataScope === "production" && !settings.process_production_scope) {
    return { runId, status: "skipped", dryRun, summary: { reason: "Production scope disabled in settings" } };
  }
  if (isScheduled && dataScope === "test" && !settings.process_test_scope) {
    return { runId, status: "skipped", dryRun, summary: { reason: "Test scope disabled in settings" } };
  }

  let resolvedType = params.jobType;
  if (resolvedType === "dispatch") {
    const outcomes = await dispatchDueScheduledSlots({
      organizationId: params.organizationId,
      dataScope,
      executionSource: params.executionSource,
      now,
    });
    return {
      runId,
      status: outcomes.every((o) => o.status === "skipped") ? "skipped" : "completed",
      dryRun,
      summary: { dispatched: outcomes },
    };
  }

  if (resolvedType === "tick") {
    const withinWindow = (target: string) => {
      const [th, tm] = target.split(":").map(Number);
      const [ch, cm] = zoned.time.split(":").map(Number);
      const diff = Math.abs(ch * 60 + cm - (th * 60 + tm));
      return diff <= 15;
    };
    if (settings.morning_enabled && withinWindow(settings.morning_time)) {
      resolvedType = "morning";
    } else if (settings.night_enabled && withinWindow(settings.night_time)) {
      resolvedType = "night";
    } else if (isScheduled) {
      return { runId, status: "skipped", dryRun, summary: { reason: "Outside configured morning/night execution windows" } };
    } else {
      resolvedType = "night";
    }
  }

  if (isScheduled && resolvedType === "morning" && !settings.morning_enabled) {
    return { runId, status: "skipped", dryRun, summary: { reason: "Morning cron disabled in settings" } };
  }
  if (isScheduled && resolvedType === "night" && !settings.night_enabled) {
    return { runId, status: "skipped", dryRun, summary: { reason: "Night cron disabled in settings" } };
  }

  // Dry-run executes ZERO writes to operational/schedule/payroll tables — evaluates live source truth in memory
  if (dryRun) {
    const readiness = await aggregateMonthlyAttendance({
      organizationId: params.organizationId,
      branchId: branchId ?? null,
      dataScope,
      periodMonth: activePeriod,
      graceWindowMinutes: settings.offline_grace_minutes,
      timezone: settings.timezone,
      dryRun: true,
      now,
    });
    return {
      runId,
      status: readiness.blockers.length > 0 ? "completed_with_exceptions" : "completed",
      dryRun: true,
      summary: {
        jobType: resolvedType,
        dryRun: true,
        activePeriod,
        readiness: {
          provisional: true,
          readinessPercentage: readiness.readinessPercentage,
          readyEmployees: readiness.readyEmployees,
          blockedEmployees: readiness.blockedEmployees,
          blockers: readiness.blockers,
        },
      },
    };
  }

  // For scheduled slots, enforce strict 1-slot-per-(org, scope, local_date, slot_type) uniqueness
  if (isScheduled && (resolvedType === "morning" || resolvedType === "night")) {
    const slotTime = resolvedType === "morning" ? settings.morning_time : settings.night_time;
    const claimedSlot = await claimScheduledCronSlot({
      organizationId: params.organizationId,
      dataScope,
      localDate: slotDate,
      slotType: resolvedType,
      scheduledTime: slotTime,
      cronRunId: runId,
    });
    if (!claimedSlot) {
      return {
        runId,
        status: "skipped",
        dryRun: false,
        summary: { reason: `Scheduled ${resolvedType} slot already executed for ${slotDate} (${dataScope})` },
      };
    }
  }

  // Check stale timed_out running jobs before acquiring resource-level lock
  await db
    .prepare(
      `UPDATE cron_job_runs
       SET status = 'timed_out', retry_eligible = 1, failure_kind = 'technical',
           next_retry_at = ?,
           error_code = 'EXECUTION_TIMEOUT',
           error_details = 'Marked timed_out after exceeding execution timeout window'
       WHERE organization_id = ? AND status = 'running'
         AND NULLIF(started_at, '')::timestamptz < statement_timestamp() - make_interval(secs => ?)`,
    )
    .run(now.toISOString(), params.organizationId, Math.max(30, Number(settings.execution_timeout_seconds || 25) * 2));

  // Resource-level distributed lock shared across morning, night, manual, retry & finalization on same org+branch+scope
  const lockKey = `scope:${params.organizationId}:${branchId ?? ""}:${dataScope}`;
  const ttlSeconds = Math.max(30, Number(settings.execution_timeout_seconds || 25) + 15);
  const { acquired, lockToken } = await acquireDistributedCronLock(lockKey, runId, ttlSeconds, now, activePeriod);

  if (!acquired || !lockToken) {
    await db
      .prepare(
        `INSERT INTO cron_job_runs (
           id, job_type, started_at, completed_at, execution_source, organization_id,
           branch_id, data_scope, period_month, attempt_number, status, summary_json, correlation_id, triggered_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'skipped', ?, ?, ?)`,
      )
      .run(
        runId,
        resolvedType,
        startedAt,
        startedAt,
        params.executionSource,
        params.organizationId,
        branchId ?? null,
        dataScope,
        activePeriod,
        attemptNumber,
        JSON.stringify({ reason: "Concurrent resource lock active", lockKey }),
        correlationId,
        params.triggeredBy ?? null,
      );
    return { runId, status: "skipped", dryRun: false, summary: { reason: "Concurrent resource lock active" } };
  }

  await db
    .prepare(
      `INSERT INTO cron_job_runs (
         id, job_type, scheduled_for, started_at, execution_source, organization_id,
         branch_id, data_scope, period_month, attempt_number, parent_run_id, lock_token,
         status, correlation_id, triggered_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, ?)`,
    )
    .run(
      runId,
      resolvedType,
      startedAt,
      startedAt,
      params.executionSource,
      params.organizationId,
      branchId ?? null,
      dataScope,
      activePeriod,
      attemptNumber,
      params.parentRunId ?? null,
      lockToken,
      correlationId,
      params.triggeredBy ?? null,
    );

  try {
    const budgetMs = Math.max(5_000, Math.min(22_000, Number(settings.execution_timeout_seconds || 25) * 800));

    // 1. Drain ALL pending/dirty recalculation queue entries (regardless of age or month!)
    const queueResult = await processDirtyTimesheetQueue({
      organizationId: params.organizationId,
      branchId: branchId ?? null,
      dataScope,
      graceWindowMinutes: settings.offline_grace_minutes,
      timezone: settings.timezone,
      maxItems: 200,
      timeBudgetMs: Math.floor(budgetMs * 0.4),
      now,
    });

    // 2. Also sweep current catch-up window + active month to detect missing punches past grace window
    const catchUpDays = Math.min(31, Math.max(1, Number(settings.catch_up_limit_days || 7)));
    const totalMonthDays = getDaysInMonth(activePeriod);
    const monthStart = `${activePeriod}-01`;
    const monthEnd = `${activePeriod}-${String(totalMonthDays).padStart(2, "0")}`;
    const catchUpStart = addDaysIso(zoned.date, -catchUpDays);
    const syncFrom = params.periodMonth ? monthStart : catchUpStart > monthStart ? catchUpStart : monthStart;
    const syncTo = params.periodMonth ? monthEnd : zoned.date;

    if (!(await assertCronLockOwnership(lockKey, runId, lockToken, now))) {
      throw new Error("Distributed lock expired before catch-up sync");
    }

    const timesheetResult = await syncDailyTimesheetsForScope({
      organizationId: params.organizationId,
      branchId: branchId ?? null,
      dataScope,
      fromDate: syncFrom,
      toDate: syncTo,
      graceWindowMinutes: settings.offline_grace_minutes,
      timezone: settings.timezone,
      now,
    });

    // 3. Reconcile ALL unresolved open historical periods (e.g. from dirty queue, unfinalized shifts, or finalized without payroll)
    const openPeriodRows = (await db
      .prepare(
        `SELECT DISTINCT substr(sh.shift_date, 1, 7) as m
         FROM shifts sh
         JOIN employees e ON e.id = sh.employee_id
         WHERE e.organization_id = ? AND e.data_scope = ?
           AND NOT EXISTS (
             SELECT 1 FROM attendance_periods ap
             WHERE ap.organization_id = e.organization_id
               AND ap.data_scope = e.data_scope
               AND ap.period_month = substr(sh.shift_date, 1, 7)
               AND ap.status = 'finalized'
           )
         ORDER BY m ASC`,
      )
      .all(params.organizationId, dataScope)) as Array<{ m: string }>;

    const candidateMonths = Array.from(
      new Set([...queueResult.affectedMonths, ...openPeriodRows.map((r) => r.m), activePeriod]),
    )
      .filter((m) => /^\d{4}-\d{2}$/.test(m))
      .sort();

    let readiness: MonthlyReadinessReport | null = null;
    for (const m of candidateMonths) {
      if (Date.now() - startedMs > budgetMs) break;

      // Permanently catch missing or stale daily_timesheets rows across ALL unresolved open historical periods
      const unsyncedRows = (await db
        .prepare(
          `SELECT DISTINCT sh.shift_date
           FROM shifts sh
           JOIN employees e ON e.id = sh.employee_id
           LEFT JOIN daily_timesheets dt ON dt.unique_business_key = ('shift:' || sh.id)
           WHERE e.organization_id = ? AND e.data_scope = ?
             AND substr(sh.shift_date, 1, 7) = ?
             AND sh.shift_date <= ?
             AND (dt.id IS NULL
                  OR (dt.is_finalized = 0 AND dt.attendance_status IN ('scheduled', 'pending_verification', 'missing_check_out', 'offline_pending_sync', 'pending_correction', 'pending_overtime'))
                  OR EXISTS (
                    SELECT 1 FROM attendance a
                    WHERE a.employee_id = sh.employee_id
                      AND (a.shift_id = sh.id OR COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) = sh.shift_date)
                      AND dt.is_finalized = 0
                      AND COALESCE(a.updated_at, a.created_at, a.recorded_at) > dt.last_calculated_at
                  ))
           ORDER BY sh.shift_date ASC
           LIMIT 50`,
        )
        .all(params.organizationId, dataScope, m, zoned.date)) as Array<{ shift_date: string }>;

      if (unsyncedRows.length > 0) {
        const unsyncedDates = unsyncedRows.map((u) => String(u.shift_date).slice(0, 10));
        await syncDailyTimesheetsForScope({
          organizationId: params.organizationId,
          branchId: branchId ?? null,
          dataScope,
          fromDate: unsyncedDates[0],
          toDate: unsyncedDates[unsyncedDates.length - 1],
          dutyDates: unsyncedDates,
          graceWindowMinutes: settings.offline_grace_minutes,
          timezone: settings.timezone,
          now,
        });
      }

      const r = await aggregateMonthlyAttendance({
        organizationId: params.organizationId,
        branchId: branchId ?? null,
        dataScope,
        periodMonth: m,
        graceWindowMinutes: settings.offline_grace_minutes,
        timezone: settings.timezone,
        dryRun: false,
        now,
      });
      if (m === activePeriod) readiness = r;
    }

    if (!readiness) {
      readiness = await aggregateMonthlyAttendance({
        organizationId: params.organizationId,
        branchId: branchId ?? null,
        dataScope,
        periodMonth: activePeriod,
        graceWindowMinutes: settings.offline_grace_minutes,
        timezone: settings.timezone,
        dryRun: false,
        now,
      });
    }

    // Stage A: Month-end preview notifications (provisional)
    let monthEndPreviewTriggered = false;
    const previewTriggerDate = addDaysIso(monthEnd, -Math.max(0, Number(settings.month_end_preview_days_before ?? 1)));
    if (zoned.date >= previewTriggerDate && zoned.date <= monthEnd) {
      monthEndPreviewTriggered = true;
      await queueOutboxNotification({
        organizationId: params.organizationId,
        dataScope,
        roleOrUserIds: { roles: ["super_admin", "finance_manager", "hr_manager"] },
        title: `Provisional month-end payroll preview (${activePeriod})`,
        body: `Readiness: ${readiness.readinessPercentage}%. ${readiness.blockers.length} blocker category(ies) detected before cutoff.`,
        category: "payroll",
        meta: { periodMonth: activePeriod, provisional: true, path: "/app/admin/duty/finalization" },
        dedupeKey: `preview:${params.organizationId}:${dataScope}:${activePeriod}`,
      });
    }

    if (readiness.pendingVerifications > 0 || readiness.unresolvedExceptions > 0) {
      await queueOutboxNotification({
        organizationId: params.organizationId,
        dataScope,
        roleOrUserIds: { roles: ["operations_manager", "hr_manager", "super_admin"] },
        title: `Attendance exceptions pending (${activePeriod})`,
        body: `${readiness.pendingVerifications} pending verification, ${readiness.unresolvedExceptions} unresolved exceptions.`,
        category: "attendance",
        meta: { periodMonth: activePeriod, path: "/app/admin/duty/attendance" },
        dedupeKey: `att_exc:${params.organizationId}:${dataScope}:${zoned.date}`,
      });
    }

    // Stage B: Evaluate ALL ended unresolved historical periods (< current zoned month), oldest first
    const finalizedNoPayroll = (await db
      .prepare(
        `SELECT ap.period_month as m FROM attendance_periods ap
         WHERE ap.organization_id = ? AND ap.data_scope = ? AND ap.status = 'finalized'
           AND NOT EXISTS (
             SELECT 1 FROM payroll_runs pr
             WHERE pr.organization_id = ap.organization_id
               AND COALESCE(pr.branch_id, '') = COALESCE(ap.branch_id, '')
               AND pr.data_scope = ap.data_scope
               AND pr.period_month = ap.period_month
               AND pr.status != 'rejected'
           )`,
      )
      .all(params.organizationId, dataScope)) as Array<{ m: string }>;

    const stageBMonths = Array.from(
      new Set([
        ...candidateMonths.filter((m) => m < zoned.month),
        ...finalizedNoPayroll.map((r) => r.m).filter((m) => m < zoned.month),
      ]),
    ).sort();

    const stageBOutcomes: Array<Record<string, any>> = [];
    let continuationCursor: string | null = null;

    if (settings.auto_finalization_enabled === 1 || settings.auto_payroll_enabled === 1 || resolvedType === "finalization") {
      for (const targetMonth of stageBMonths) {
        if (Date.now() - startedMs > budgetMs) {
          continuationCursor = targetMonth;
          break;
        }
        if (!(await assertCronLockOwnership(lockKey, runId, lockToken, now))) {
          throw new Error("Distributed lock expired during historical period processing");
        }

        const existingPeriod = (await db
          .prepare(
            `SELECT id, status FROM attendance_periods
             WHERE organization_id = ? AND COALESCE(branch_id, '') = ? AND data_scope = ? AND period_month = ?`,
          )
          .get(params.organizationId, branchId ?? "", dataScope, targetMonth)) as
          | { id: string; status: string }
          | undefined;

        let finStatus = existingPeriod?.status === "finalized" ? "already_finalized" : "open";
        let finReason: string | undefined;

        if (!existingPeriod || existingPeriod.status !== "finalized") {
          if (settings.auto_finalization_enabled === 1 || resolvedType === "finalization") {
            const fin = await finalizeAttendancePeriodForScope({
              organizationId: params.organizationId,
              branchId: branchId ?? null,
              dataScope,
              periodMonth: targetMonth,
              actorUserId: params.triggeredBy || "system_cron",
              cronRunId: runId,
              graceWindowMinutes: settings.offline_grace_minutes,
              alreadyLocked: true,
              now,
            });
            if (fin.ok) {
              finStatus = "finalized";
              await queueOutboxNotification({
                organizationId: params.organizationId,
                dataScope,
                roleOrUserIds: { roles: ["super_admin", "finance_manager", "hr_manager"] },
                title: `Attendance finalized (${targetMonth})`,
                body: `All attendance verified and period locked (${dataScope} scope).`,
                category: "attendance",
                meta: { periodMonth: targetMonth, path: "/app/admin/duty/finalization" },
                dedupeKey: `fin_done:${params.organizationId}:${dataScope}:${targetMonth}`,
              });
            } else {
              finStatus = "deferred";
              finReason = fin.error;
            }
          }
        }

        let payOutcome: Record<string, any> | null = null;
        if ((finStatus === "finalized" || finStatus === "already_finalized") && settings.auto_payroll_enabled === 1) {
          const pay = await generateDraftPayrollRunForScope({
            organizationId: params.organizationId,
            branchId: branchId ?? null,
            dataScope,
            periodMonth: targetMonth,
            actorUserId: params.triggeredBy ?? null,
            generationSource: attemptNumber > 1 ? "retry" : "cron",
            cronRunId: runId,
          });
          if (pay.ok) {
            payOutcome = pay;
            if (!pay.alreadyExisted) {
              await queueOutboxNotification({
                organizationId: params.organizationId,
                dataScope,
                roleOrUserIds: { roles: ["super_admin", "finance_manager"] },
                title: `Draft payroll generated (${targetMonth})`,
                body: `${pay.employeeCount} payslip(s) ready for approval (${dataScope}). Net: ₹${pay.net.toLocaleString("en-IN")}.`,
                category: "payroll",
                meta: { runId: pay.runId, periodMonth: targetMonth, path: "/app/admin/duty/payroll" },
                dedupeKey: `pay_draft:${pay.runId}`,
              });
            }
          } else {
            payOutcome = { status: "error", error: pay.error };
          }
        }

        stageBOutcomes.push({ periodMonth: targetMonth, finalization: finStatus, reason: finReason, payroll: payOutcome });
      }
    }

    const outboxStats = await flushNotificationOutbox(params.organizationId);
    const deferredOrBizException =
      readiness.unresolvedExceptions > 0 ||
      readiness.pendingVerifications > 0 ||
      stageBOutcomes.some((o) => o.finalization === "deferred" || o.payroll?.status === "error");

    const needsContinuation = Boolean(continuationCursor || queueResult.remainingPending > 0);
    const finalStatus = needsContinuation
      ? "retrying"
      : deferredOrBizException || outboxStats.failed > 0
        ? "completed_with_exceptions"
        : "completed";

    const nextRetryAt = needsContinuation
      ? new Date(now.getTime() + Number(settings.retry_delay_seconds || 60) * 1000).toISOString()
      : null;

    const summary = {
      jobType: resolvedType,
      dryRun: false,
      activePeriod,
      queueResult,
      timesheetResult,
      candidateMonths,
      readiness: {
        provisional: true,
        readinessPercentage: readiness.readinessPercentage,
        readyEmployees: readiness.readyEmployees,
        blockedEmployees: readiness.blockedEmployees,
        blockers: readiness.blockers,
      },
      monthEndPreviewTriggered,
      stageBOutcomes,
      finalizationOutcome: stageBOutcomes[stageBOutcomes.length - 1] ?? null,
      continuationCursor,
      outboxStats,
    };

    await db
      .prepare(
        `UPDATE cron_job_runs
         SET status = ?, completed_at = ?, records_processed = ?, records_skipped = ?,
             records_failed = ?, summary_json = ?, checkpoint_json = ?,
             continuation_cursor = ?, next_retry_at = ?,
             failure_kind = ?, retry_eligible = ?
         WHERE id = ?`,
      )
      .run(
        finalStatus,
        nowIso(),
        timesheetResult.createdOrUpdated + queueResult.processedItems,
        timesheetResult.skippedFinalized,
        outboxStats.failed + queueResult.failedItems,
        JSON.stringify(summary),
        JSON.stringify({ periodMonth: continuationCursor || activePeriod }),
        continuationCursor,
        nextRetryAt,
        deferredOrBizException ? "business_exception" : null,
        needsContinuation ? 1 : 0,
        runId,
      );

    return { runId, status: finalStatus, dryRun: false, summary };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const maxRetries = Math.max(0, Number(settings.max_retries ?? 3));
    const canAutoRetry = attemptNumber <= maxRetries;
    const delaySec = Number(settings.retry_delay_seconds || 60) * Math.pow(2, Math.max(0, attemptNumber - 1));
    const nextRetryAt = canAutoRetry ? new Date(now.getTime() + delaySec * 1000).toISOString() : null;
    const failureStatus = canAutoRetry ? "retrying" : "failed";

    await db
      .prepare(
        `UPDATE cron_job_runs
         SET status = ?, completed_at = ?, records_failed = 1,
             failure_kind = 'technical', next_retry_at = ?,
             error_code = 'AUTOMATION_FAILURE', error_details = ?, retry_eligible = ?
         WHERE id = ?`,
      )
      .run(failureStatus, nowIso(), nextRetryAt, errMsg.slice(0, 500), canAutoRetry ? 1 : 0, runId);

    await queueOutboxNotification({
      organizationId: params.organizationId,
      dataScope,
      roleOrUserIds: { roles: ["super_admin", "finance_manager"] },
      title: `Payroll automation ${failureStatus} (${resolvedType})`,
      body: errMsg.slice(0, 200),
      category: "payroll",
      meta: { cronRunId: runId, path: "/app/admin/duty/finalization" },
      dedupeKey: `cron_fail:${runId}`,
    }).catch(() => {});

    await auditExtended({
      actorUserId: params.triggeredBy || "system_cron",
      organizationId: params.organizationId,
      action: "cron_job_failed",
      entityType: "cron_job_run",
      entityId: runId,
      reason: errMsg.slice(0, 300),
    }).catch(() => {});

    return { runId, status: failureStatus, dryRun: false, summary: { error: errMsg, nextRetryAt } };
  } finally {
    await releaseDistributedCronLock(lockKey, runId, lockToken).catch(() => {});
  }
}
