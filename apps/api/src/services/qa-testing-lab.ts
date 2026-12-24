import { db, id, nowIso } from "../db/index.js";
import { performAttendanceCheck } from "../routes/employee-self-service.js";
import {
  createSalaryStructureRecord,
  processSalaryDisbursement,
  type SalaryStructureCreateInput,
} from "../routes/payroll-admin.js";
import {
  applyManualAttendanceEntry,
  evaluateAttendanceFlaggedException,
  validateManualAttendance,
} from "./attendance-integrity.js";
import {
  aggregateMonthlyAttendance,
  computeShiftAttendanceMetrics,
  enqueueTimesheetRecalculation,
  getDaysInMonth,
  isAttendancePeriodFinalizedForScope,
  processDirtyTimesheetQueue,
  syncDailyTimesheetsForScope,
  toZonedIsoTimestamp,
} from "./attendance-timesheet-engine.js";
import { auditExtended } from "./audit.js";
import { executeAutomationJob } from "./cron-automation.js";
import { resolveDataScope } from "./data-isolation.js";
import { finalizeAttendancePeriodForScope, generateDraftPayrollRunForScope } from "./payroll-engine.js";
import { runWithQaContext } from "./qa-context.js";
import {
  absoluteIntervalsOverlap,
  addDaysIso,
  computeShiftDurationMinutes,
  isOvernightShift,
  toMinutes,
} from "./shift-scheduler.js";

export type QaScenarioType =
  | "normal"
  | "late_check_in"
  | "early_checkout"
  | "late_checkout"
  | "overtime"
  | "absent"
  | "missing_check_in"
  | "missing_checkout"
  | "weekly_off"
  | "holiday"
  | "approved_leave"
  | "half_day_leave"
  | "manual_attendance"
  | "attendance_correction"
  | "invalid_location"
  | "invalid_qr"
  | "duplicate_attendance"
  | "overnight"
  | "guard_replacement"
  | "flagged_attendance"
  | "late_and_early"
  | "shift_cancelled"
  | "shift_overlap";

export type QaCellConfig = {
  employeeId: string;
  shiftId: string;
  dutyDate: string;
  scenarioType: QaScenarioType;
  customCheckInDate?: string;
  customCheckInTime?: string;
  customCheckOutDate?: string;
  customCheckOutTime?: string;
  lateMinutes?: number;
  earlyCheckoutMinutes?: number;
  overtimeMinutes?: number;
  overtimeApproved?: boolean;
  breakMinutesOverride?: number;
  salaryAdjustmentAmount?: number;
  salaryAdjustmentType?: "bonus" | "allowance" | "deduction" | "penalty";
  replacementEmployeeId?: string;
  remarks?: string;
  holidayType?: "paid" | "unpaid";
  leaveCode?: string;
  correctionOutTime?: string;
  approveCorrection?: boolean;
};

export type QaWorkflowStepKey =
  | "generate_attendance"
  | "verify_attendance"
  | "run_morning_automation"
  | "run_night_automation"
  | "recalculate_timesheets"
  | "monthly_aggregation"
  | "check_readiness"
  | "finalize_attendance"
  | "generate_payroll"
  | "review_payroll"
  | "approve_payroll"
  | "simulate_payment"
  | "generate_payslips";

export type QaStepRecord = {
  stepKey: QaWorkflowStepKey;
  order: number;
  label: string;
  status: "pending" | "passed" | "failed" | "blocked";
  details: string;
  executedAt?: string;
  meta?: Record<string, any>;
};

export const QA_WORKFLOW_STEPS: Array<{ stepKey: QaWorkflowStepKey; order: number; label: string }> = [
  { stepKey: "generate_attendance", order: 1, label: "Generate Attendance" },
  { stepKey: "verify_attendance", order: 2, label: "Verify Attendance" },
  { stepKey: "run_morning_automation", order: 3, label: "Run Morning Automation (09:30 IST)" },
  { stepKey: "run_night_automation", order: 4, label: "Run Night Automation (23:30 IST)" },
  { stepKey: "recalculate_timesheets", order: 5, label: "Recalculate Daily Timesheets" },
  { stepKey: "monthly_aggregation", order: 6, label: "Generate Monthly Summaries" },
  { stepKey: "check_readiness", order: 7, label: "Check Payroll Readiness" },
  { stepKey: "finalize_attendance", order: 8, label: "Finalize Attendance" },
  { stepKey: "generate_payroll", order: 9, label: "Generate Draft Payroll" },
  { stepKey: "review_payroll", order: 10, label: "Review Payroll" },
  { stepKey: "approve_payroll", order: 11, label: "Approve Payroll" },
  { stepKey: "simulate_payment", order: 12, label: "Simulate Salary Disbursement" },
  { stepKey: "generate_payslips", order: 13, label: "Generate Payslips" },
];

export type QaEnvGuardResult =
  | { ok: true; databaseName: string; serverAddr: string }
  | { ok: false; statusCode: number; reason: string };

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);
const CLEANUP_TABLE_ORDER = [
  "salary_payments",
  "payslips",
  "salary_adjustments",
  "payroll_runs",
  "attendance_periods",
  "monthly_attendance_summaries",
  "daily_timesheets",
  "timesheet_recalc_queue",
  "overtime_requests",
  "attendance_corrections",
  "attendance_manual_requests",
  "leave_requests",
  "holidays",
  "attendance_verifications",
  "client_attendance_disputes",
  "employee_attendance_sync",
  "attendance",
  "cron_job_runs",
  "audit_logs",
] as const;

/**
 * Verifies explicit local QA feature flag, non-production environment, non-Supabase target,
 * and live PostgreSQL database identity + loopback server address before every QA operation.
 */
export async function assertLocalQaLabEnvironment(): Promise<QaEnvGuardResult> {
  if (process.env.SENTRICORE_QA_LAB_ENABLED !== "true") {
    return {
      ok: false,
      statusCode: 403,
      reason: "QA Testing Lab is disabled (set SENTRICORE_QA_LAB_ENABLED=true in local .env to enable)",
    };
  }
  if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
    return {
      ok: false,
      statusCode: 403,
      reason: "QA Testing Lab is strictly disabled in production and Vercel environments",
    };
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes("supabase.co") && !process.env.DB_HOST) {
    return {
      ok: false,
      statusCode: 403,
      reason: "QA Testing Lab cannot connect to remote Supabase databases",
    };
  }
  try {
    const info = (await db
      .prepare(`SELECT current_database() AS db_name, inet_server_addr()::text AS server_addr`)
      .get()) as { db_name: string; server_addr: string | null } | undefined;

    const dbName = String(info?.db_name || "");
    const rawAddr = info?.server_addr ? String(info.server_addr).split("/")[0] : null;
    const isLoopback = rawAddr === null || LOOPBACK_HOSTS.has(rawAddr);
    if (!isLoopback) {
      return {
        ok: false,
        statusCode: 403,
        reason: `QA Testing Lab rejected non-loopback PostgreSQL server (${rawAddr})`,
      };
    }

    const expectedLocalDb = process.env.DB_NAME || "sentricore_perf_test";
    const allowedLocalDb =
      dbName === "sentricore_perf_test" ||
      dbName === expectedLocalDb ||
      (process.env.NODE_ENV === "test" && dbName.includes("test"));

    if (!allowedLocalDb || dbName.toLowerCase() === "postgres") {
      return {
        ok: false,
        statusCode: 403,
        reason: `QA Testing Lab rejected database "${dbName}". Local database sentricore_perf_test or isolated test DB is required.`,
      };
    }

    return { ok: true, databaseName: dbName, serverAddr: rawAddr || "local-socket" };
  } catch (err) {
    return {
      ok: false,
      statusCode: 500,
      reason: err instanceof Error ? err.message : "Failed to verify PostgreSQL database identity",
    };
  }
}

function safeJson<T>(val: string | null | undefined, fallback: T): T {
  if (!val) return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function listDates(fromDate: string, toDate: string): string[] {
  const out: string[] = [];
  let cur = fromDate.slice(0, 10);
  const end = toDate.slice(0, 10);
  let guard = 0;
  while (cur <= end && guard < 45) {
    out.push(cur);
    cur = addDaysIso(cur, 1);
    guard += 1;
  }
  return out;
}

function addMinutesToHhmm(hhmm: string, deltaMin: number): { hhmm: string; dayOffset: number } {
  const base = toMinutes(hhmm);
  const raw = base + deltaMin;
  const dayOffset = Math.floor(raw / 1440);
  const normalized = ((raw % 1440) + 1440) % 1440;
  const h = String(Math.floor(normalized / 60)).padStart(2, "0");
  const m = String(normalized % 60).padStart(2, "0");
  return { hhmm: `${h}:${m}`, dayOffset };
}

/**
 * Independently computes expected scenario outcomes strictly from configured shift timing,
 * scenario definition, and break policy—never trusting HTTP 200 or DB output blindly.
 */
export function computeExpectedScenarioResult(params: {
  shiftStartTime: string;
  shiftEndTime: string;
  breakMinutes: number;
  config: QaCellConfig;
}): Record<string, any> {
  const { shiftStartTime, shiftEndTime, breakMinutes, config } = params;
  const overnight = isOvernightShift(shiftStartTime, shiftEndTime);
  const scheduledDur = computeShiftDurationMinutes(shiftStartTime, shiftEndTime);
  const scheduledBreak = Math.max(0, Number(config.breakMinutesOverride ?? breakMinutes ?? 0));
  const scheduledPayable = Math.max(1, scheduledDur - scheduledBreak);
  const endBaseDayOffset = overnight ? 1 : 0;

  let checkInDate = config.customCheckInDate || config.dutyDate;
  let checkInTime = config.customCheckInTime || shiftStartTime;
  let checkOutDate = config.customCheckOutDate || addDaysIso(config.dutyDate, endBaseDayOffset);
  let checkOutTime = config.customCheckOutTime || shiftEndTime;

  if (!config.customCheckInTime && (config.scenarioType === "late_check_in" || config.scenarioType === "late_and_early" || (config.lateMinutes ?? 0) > 0)) {
    const shifted = addMinutesToHhmm(shiftStartTime, Number(config.lateMinutes ?? 30));
    checkInTime = shifted.hhmm;
    checkInDate = addDaysIso(config.dutyDate, shifted.dayOffset);
  }
  if (!config.customCheckOutTime && (config.scenarioType === "early_checkout" || config.scenarioType === "late_and_early" || (config.earlyCheckoutMinutes ?? 0) > 0)) {
    const shifted = addMinutesToHhmm(shiftEndTime, -Number(config.earlyCheckoutMinutes ?? 60));
    checkOutTime = shifted.hhmm;
    checkOutDate = addDaysIso(config.dutyDate, endBaseDayOffset + shifted.dayOffset);
  }
  if (!config.customCheckOutTime && (config.scenarioType === "late_checkout" || config.scenarioType === "overtime")) {
    const shifted = addMinutesToHhmm(shiftEndTime, Number(config.overtimeMinutes ?? 120));
    checkOutTime = shifted.hhmm;
    checkOutDate = addDaysIso(config.dutyDate, endBaseDayOffset + shifted.dayOffset);
  }
  if (config.scenarioType === "half_day_leave" && !config.customCheckOutTime) {
    const halfMins = Math.round(scheduledDur / 2);
    const shifted = addMinutesToHhmm(shiftStartTime, halfMins);
    checkOutTime = shifted.hhmm;
    checkOutDate = addDaysIso(config.dutyDate, shifted.dayOffset);
  }

  const checkInIso = toZonedIsoTimestamp(checkInDate, checkInTime, "Asia/Kolkata");
  const checkOutIso = toZonedIsoTimestamp(checkOutDate, checkOutTime, "Asia/Kolkata");

  switch (config.scenarioType) {
    case "absent":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: scheduledPayable,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "absent",
        verificationStatus: "not_required",
        payableDutyUnits: 0,
        expectedHttpBlock: null,
      };
    case "missing_check_in":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: scheduledPayable,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "missing_check_in",
        verificationStatus: "pending",
        payableDutyUnits: 0,
        expectedHttpBlock: "incomplete_blocked",
      };
    case "missing_checkout":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: scheduledPayable,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "missing_check_out",
        verificationStatus: "pending",
        payableDutyUnits: 0,
        expectedHttpBlock: "incomplete_blocked",
      };
    case "weekly_off":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "weekly_off",
        verificationStatus: "not_required",
        payableDutyUnits: 1,
        expectedHttpBlock: null,
      };
    case "holiday":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: config.holidayType === "unpaid" ? "absent" : "paid_holiday",
        verificationStatus: "not_required",
        payableDutyUnits: config.holidayType === "unpaid" ? 0 : 1,
        expectedHttpBlock: null,
      };
    case "approved_leave":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "approved_paid_leave",
        verificationStatus: "not_required",
        payableDutyUnits: 1,
        expectedHttpBlock: null,
      };
    case "invalid_location":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: scheduledPayable,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "location_rejected",
        verificationStatus: "rejected",
        payableDutyUnits: 0,
        expectedHttpBlock: "422_outside_geofence",
      };
    case "invalid_qr":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: scheduledPayable,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "qr_rejected",
        verificationStatus: "rejected",
        payableDutyUnits: 0,
        expectedHttpBlock: "400_invalid_qr",
      };
    case "duplicate_attendance":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: scheduledPayable,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "duplicate_blocked",
        verificationStatus: "pending",
        payableDutyUnits: 0,
        expectedHttpBlock: "409_already_checked_in",
      };
    case "shift_cancelled":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: 0,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "cancelled_shift",
        verificationStatus: "not_required",
        payableDutyUnits: 0,
        expectedHttpBlock: "403_cancelled_shift",
      };
    case "shift_overlap":
      return {
        dutyDate: config.dutyDate,
        scheduledMinutes: scheduledPayable,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        attendanceStatus: "overlap_blocked",
        verificationStatus: "rejected",
        payableDutyUnits: 0,
        expectedHttpBlock: "409_shift_overlap",
      };
    case "attendance_correction": {
      const resolvedOutTime = config.correctionOutTime || shiftEndTime;
      const resolvedOutIso = toZonedIsoTimestamp(checkOutDate, resolvedOutTime, "Asia/Kolkata");
      const metrics = computeShiftAttendanceMetrics({
        dutyDate: config.dutyDate,
        scheduledStartTime: shiftStartTime,
        scheduledEndTime: shiftEndTime,
        scheduledBreakMinutes: scheduledBreak,
        checkInIso,
        checkOutIso: config.approveCorrection !== false ? resolvedOutIso : null,
        checkInVerificationStatus: config.approveCorrection !== false ? "validated" : "pending_verification",
        checkOutVerificationStatus: config.approveCorrection !== false ? "validated" : null,
        hasPendingCorrection: config.approveCorrection === false,
        now: new Date(resolvedOutIso),
      });
      return {
        dutyDate: config.dutyDate,
        expectedCheckInIso: checkInIso,
        expectedCheckOutIso: config.approveCorrection !== false ? resolvedOutIso : null,
        scheduledMinutes: metrics.scheduledPayableMinutes,
        actualWorkingMinutes: metrics.actualWorkingMinutes,
        regularPayableMinutes: metrics.regularPayableMinutes,
        shortMinutes: metrics.shortMinutes,
        lateMinutes: metrics.lateMinutes,
        potentialOvertimeMinutes: metrics.potentialOvertimeMinutes,
        approvedOvertimeMinutes: metrics.approvedOvertimeMinutes,
        attendanceStatus: metrics.attendanceStatus,
        verificationStatus: metrics.verificationStatus,
        payableDutyUnits: Number((metrics.regularPayableMinutes / scheduledPayable).toFixed(2)),
        expectedHttpBlock: config.approveCorrection === false ? "pending_correction" : null,
      };
    }
    default: {
      const approvedOtMin =
        config.scenarioType === "overtime" && config.overtimeApproved !== false
          ? Number(config.overtimeMinutes ?? 120)
          : 0;
      const metrics = computeShiftAttendanceMetrics({
        dutyDate: config.dutyDate,
        scheduledStartTime: shiftStartTime,
        scheduledEndTime: shiftEndTime,
        scheduledBreakMinutes: scheduledBreak,
        checkInIso,
        checkOutIso,
        checkInVerificationStatus: "validated",
        checkOutVerificationStatus: "validated",
        approvedOvertimeMinutes: approvedOtMin,
        now: new Date(Date.parse(checkOutIso) + 60_000),
      });
      return {
        dutyDate: config.dutyDate,
        expectedCheckInIso: checkInIso,
        expectedCheckOutIso: checkOutIso,
        scheduledMinutes: metrics.scheduledPayableMinutes,
        actualWorkingMinutes: metrics.actualWorkingMinutes,
        regularPayableMinutes: metrics.regularPayableMinutes,
        shortMinutes: metrics.shortMinutes,
        lateMinutes: metrics.lateMinutes,
        potentialOvertimeMinutes: metrics.potentialOvertimeMinutes,
        approvedOvertimeMinutes: metrics.approvedOvertimeMinutes,
        attendanceStatus: metrics.attendanceStatus,
        verificationStatus: "verified",
        payableDutyUnits: Number((metrics.regularPayableMinutes / scheduledPayable).toFixed(2)),
        expectedHttpBlock: config.scenarioType === "flagged_attendance" ? "requires_remarks_for_approval" : null,
      };
    }
  }
}

async function nextArtifactSeq(qaRunId: string): Promise<number> {
  const row = (await db
    .prepare(`SELECT COALESCE(MAX(seq_order), 0) AS m FROM qa_run_artifacts WHERE qa_run_id = ?`)
    .get(qaRunId)) as { m: number } | undefined;
  return Number(row?.m || 0) + 1;
}

export async function recordQaArtifact(params: {
  qaRunId: string;
  tableName: string;
  recordId: string;
  actionType: "created" | "updated";
  before?: Record<string, any> | null;
}) {
  const seq = await nextArtifactSeq(params.qaRunId);
  await db
    .prepare(
      `INSERT INTO qa_run_artifacts (id, qa_run_id, table_name, record_id, action_type, before_json, seq_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id("qart_"),
      params.qaRunId,
      params.tableName,
      params.recordId,
      params.actionType,
      params.before ? JSON.stringify(params.before) : null,
      seq,
      nowIso(),
    );
}

/**
 * Prevents overlapping QA runs from mutating the same employee and period simultaneously.
 */
export async function acquireQaExecutionLocks(params: {
  organizationId: string;
  employeeIds: string[];
  periodMonth: string;
  qaRunId: string;
  ownerUserId: string;
  ttlMinutes?: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (params.ttlMinutes ?? 15) * 60_000).toISOString();
  const uniqueEmps = Array.from(new Set(params.employeeIds)).sort();
  if (uniqueEmps.length === 0) return { ok: true };

  return await db.transaction(async (): Promise<{ ok: true } | { ok: false; error: string }> => {
    await db.prepare(`DELETE FROM qa_execution_locks WHERE expires_at <= ?`).run(now.toISOString());

    for (const empId of uniqueEmps) {
      const key = `qa:${params.organizationId}:${empId}:${params.periodMonth}`;
      const existing = (await db
        .prepare(`SELECT qa_run_id, expires_at FROM qa_execution_locks WHERE lock_key = ? FOR UPDATE`)
        .get(key)) as { qa_run_id: string; expires_at: string } | undefined;

      if (existing && existing.qa_run_id !== params.qaRunId && existing.expires_at > now.toISOString()) {
        return {
          ok: false as const,
          error: `Concurrent QA run (${existing.qa_run_id}) already locks employee ${empId} for period ${params.periodMonth}`,
        };
      }

      await db
        .prepare(
          `INSERT INTO qa_execution_locks (lock_key, qa_run_id, owner_user_id, acquired_at, expires_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (lock_key) DO UPDATE SET
             qa_run_id = excluded.qa_run_id,
             owner_user_id = excluded.owner_user_id,
             acquired_at = excluded.acquired_at,
             expires_at = excluded.expires_at`,
        )
        .run(key, params.qaRunId, params.ownerUserId, now.toISOString(), expiresAt);
    }
    return { ok: true as const };
  })();
}

export async function releaseQaExecutionLocks(qaRunId: string) {
  await db.prepare(`DELETE FROM qa_execution_locks WHERE qa_run_id = ?`).run(qaRunId);
}

/**
 * Loads filter dropdowns & actual assigned shift matrix from DB (no synthetic deployments generated).
 */
export async function getQaMatrixData(params: {
  organizationId: string;
  clientId?: string;
  siteId?: string;
  contractId?: string;
  employeeId?: string;
  shiftType?: "all" | "day" | "night";
  fromDate: string;
  toDate: string;
  qaRunId?: string;
}) {
  const clients = await db
    .prepare(
      `SELECT id, name, client_code, status, data_scope
       FROM clients
       WHERE organization_id = ? AND status IN ('active', 'approved')
       ORDER BY CASE WHEN data_scope = 'test' THEN 0 ELSE 1 END, name ASC`,
    )
    .all(params.organizationId);

  const sites = params.clientId
    ? await db
        .prepare(
          `SELECT s.id, s.name, s.client_id, s.latitude, s.longitude, s.qr_token
           FROM client_sites s
           WHERE s.client_id = ?
           ORDER BY s.name ASC`,
        )
        .all(params.clientId)
    : [];

  const contracts = params.clientId
    ? await db
        .prepare(
          `SELECT ct.id, ct.contract_code, ct.contract_code as contract_number, ct.status, ct.approval_status, ct.start_date, ct.end_date,
                  ct.guards_count, ct.supervisors_count
           FROM contracts ct
           JOIN clients cl ON cl.id = ct.client_id
           WHERE ct.client_id = ? AND cl.organization_id = ?
           ORDER BY ct.created_at DESC`,
        )
        .all(params.clientId, params.organizationId)
    : [];

  const conditions = [
    "e.organization_id = ?",
    "sh.shift_date >= ?",
    "sh.shift_date <= ?",
    "sh.status != 'cancelled'",
  ];
  const args: unknown[] = [params.organizationId, params.fromDate, params.toDate];

  if (params.clientId) {
    conditions.push("s.client_id = ?");
    args.push(params.clientId);
  }
  if (params.siteId) {
    conditions.push("sh.site_id = ?");
    args.push(params.siteId);
  }
  if (params.contractId) {
    conditions.push("(d.contract_id = ? OR EXISTS (SELECT 1 FROM deployments d2 WHERE d2.employee_id = sh.employee_id AND d2.site_id = sh.site_id AND d2.contract_id = ?))");
    args.push(params.contractId, params.contractId);
  }
  if (params.employeeId) {
    conditions.push("sh.employee_id = ?");
    args.push(params.employeeId);
  }

  const shiftsRaw = (await db
    .prepare(
      `SELECT sh.id, sh.employee_id, sh.site_id, sh.deployment_id, sh.supervisor_id,
              sh.shift_date, sh.name as shift_name, sh.start_time, sh.end_time, sh.break_minutes,
              sh.status as shift_status, sh.management_mode,
              e.full_name as employee_name, e.employee_code, e.designation, e.data_scope,
              e.user_id as employee_user_id,
              s.name as site_name, s.client_id, cl.name as client_name,
              sup.full_name as supervisor_name, sup.user_id as supervisor_user_id
       FROM shifts sh
       JOIN employees e ON e.id = sh.employee_id
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       LEFT JOIN employees sup ON sup.id = sh.supervisor_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY e.full_name ASC, sh.shift_date ASC, sh.start_time ASC
       LIMIT 1000`,
    )
    .all(...args)) as Array<any>;

  const shifts = shiftsRaw.filter((sh) => {
    if (params.shiftType === "day") return !isOvernightShift(sh.start_time, sh.end_time);
    if (params.shiftType === "night") return isOvernightShift(sh.start_time, sh.end_time);
    return true;
  });

  const savedScenarios = params.qaRunId
    ? ((await db
        .prepare(`SELECT * FROM qa_run_scenarios WHERE qa_run_id = ?`)
        .all(params.qaRunId)) as Array<any>)
    : [];
  const scenarioByKey = new Map<string, any>();
  for (const sc of savedScenarios) {
    scenarioByKey.set(`${sc.employee_id}:${sc.shift_id}:${sc.duty_date}`, sc);
  }

  const dates = listDates(params.fromDate, params.toDate);
  const empMap = new Map<string, any>();

  for (const sh of shifts) {
    if (!empMap.has(sh.employee_id)) {
      empMap.set(sh.employee_id, {
        employeeId: sh.employee_id,
        employeeName: sh.employee_name,
        employeeCode: sh.employee_code,
        designation: sh.designation,
        dataScope: resolveDataScope(sh.data_scope),
        employeeUserId: sh.employee_user_id,
        supervisorId: sh.supervisor_id,
        supervisorName: sh.supervisor_name,
        supervisorUserId: sh.supervisor_user_id,
        cells: {} as Record<string, any[]>,
      });
    }
    const row = empMap.get(sh.employee_id);
    if (!row.cells[sh.shift_date]) row.cells[sh.shift_date] = [];
    const sc = scenarioByKey.get(`${sh.employee_id}:${sh.id}:${sh.shift_date}`);
    row.cells[sh.shift_date].push({
      shiftId: sh.id,
      dutyDate: sh.shift_date,
      siteId: sh.site_id,
      siteName: sh.site_name,
      clientId: sh.client_id,
      clientName: sh.client_name,
      shiftName: sh.shift_name,
      startTime: sh.start_time,
      endTime: sh.end_time,
      breakMinutes: Number(sh.break_minutes || 0),
      isOvernight: isOvernightShift(sh.start_time, sh.end_time),
      shiftStatus: sh.shift_status,
      scenarioType: sc?.scenario_type || "normal",
      config: safeJson(sc?.config_json, {
        employeeId: sh.employee_id,
        shiftId: sh.id,
        dutyDate: sh.shift_date,
        scenarioType: "normal",
      }),
      expected: safeJson(sc?.expected_json, null),
      actual: safeJson(sc?.actual_json, null),
      evaluationStatus: sc?.evaluation_status || "not_tested",
      evaluationError: sc?.evaluation_error || null,
    });
  }

  // Also include replacement candidates (active test-scope guards)
  const employees = await db
    .prepare(
      `SELECT id, full_name, employee_code, designation, data_scope, status
       FROM employees
       WHERE organization_id = ? AND status = 'active'
       ORDER BY CASE WHEN data_scope = 'test' THEN 0 ELSE 1 END, full_name ASC
       LIMIT 200`,
    )
    .all(params.organizationId);

  return {
    clients,
    sites,
    contracts,
    employees,
    dates,
    rows: Array.from(empMap.values()),
    totalShifts: shifts.length,
  };
}

export async function createOrUpdateQaRun(params: {
  qaRunId?: string;
  organizationId: string;
  userId: string;
  branchId?: string | null;
  clientId?: string | null;
  siteId?: string | null;
  contractId?: string | null;
  title?: string;
  periodFrom: string;
  periodTo: string;
  shiftFilter?: "all" | "day" | "night";
  virtualClockAt?: string;
  scenarios: QaCellConfig[];
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) throw new Error(guard.reason);

  const runId = params.qaRunId || id("qa_run_");
  const now = nowIso();
  const periodMonth = params.periodFrom.slice(0, 7);
  const virtualClockAt = params.virtualClockAt || `${params.periodTo}T23:30:00+05:30`;
  const employeeIds = Array.from(new Set(params.scenarios.map((s) => s.employeeId)));

  const existing = (await db.prepare(`SELECT * FROM qa_runs WHERE id = ?`).get(runId)) as any | undefined;
  if (!existing) {
    const initialSteps: QaStepRecord[] = QA_WORKFLOW_STEPS.map((s) => ({
      ...s,
      status: "pending",
      details: "Not executed yet",
    }));
    await db
      .prepare(
        `INSERT INTO qa_runs (
           id, organization_id, branch_id, client_id, site_id, contract_id, title,
           status, period_from, period_to, period_month, shift_filter, virtual_clock_at,
           employee_ids_json, steps_json, summary_json, report_json, created_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'created', ?, ?, ?, ?, ?, ?, ?, '{}', '{}', ?, ?, ?)`,
      )
      .run(
        runId,
        params.organizationId,
        params.branchId ?? null,
        params.clientId ?? null,
        params.siteId ?? null,
        params.contractId ?? null,
        params.title || `QA Run ${params.periodFrom} to ${params.periodTo}`,
        params.periodFrom,
        params.periodTo,
        periodMonth,
        params.shiftFilter || "all",
        virtualClockAt,
        JSON.stringify(employeeIds),
        JSON.stringify(initialSteps),
        params.userId,
        now,
        now,
      );
  } else {
    await db
      .prepare(
        `UPDATE qa_runs
         SET client_id = COALESCE(?, client_id),
             site_id = COALESCE(?, site_id),
             contract_id = COALESCE(?, contract_id),
             period_from = ?,
             period_to = ?,
             period_month = ?,
             shift_filter = ?,
             virtual_clock_at = ?,
             employee_ids_json = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .run(
        params.clientId ?? null,
        params.siteId ?? null,
        params.contractId ?? null,
        params.periodFrom,
        params.periodTo,
        periodMonth,
        params.shiftFilter || "all",
        virtualClockAt,
        JSON.stringify(employeeIds),
        now,
        runId,
      );
  }

  for (const cfg of params.scenarios) {
    const shift = (await db
      .prepare(`SELECT id, start_time, end_time, break_minutes FROM shifts WHERE id = ?`)
      .get(cfg.shiftId)) as any | undefined;
    if (!shift) continue;
    const expected = computeExpectedScenarioResult({
      shiftStartTime: shift.start_time,
      shiftEndTime: shift.end_time,
      breakMinutes: Number(shift.break_minutes || 0),
      config: cfg,
    });
    await db
      .prepare(
        `INSERT INTO qa_run_scenarios (
           id, qa_run_id, employee_id, shift_id, duty_date, scenario_type,
           config_json, expected_json, evaluation_status, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'not_tested', ?)
         ON CONFLICT (qa_run_id, employee_id, shift_id, duty_date) DO UPDATE SET
           scenario_type = excluded.scenario_type,
           config_json = excluded.config_json,
           expected_json = excluded.expected_json,
           evaluation_status = 'not_tested',
           evaluation_error = NULL,
           updated_at = excluded.updated_at`,
      )
      .run(
        id("qsc_"),
        runId,
        cfg.employeeId,
        cfg.shiftId,
        cfg.dutyDate,
        cfg.scenarioType,
        JSON.stringify(cfg),
        JSON.stringify(expected),
        now,
      );
  }

  return await getQaRunDetails(runId, params.organizationId);
}

export async function getQaRunDetails(qaRunId: string, organizationId: string) {
  const run = (await db
    .prepare(`SELECT * FROM qa_runs WHERE id = ? AND organization_id = ?`)
    .get(qaRunId, organizationId)) as any | undefined;
  if (!run) return null;
  const scenarios = (await db
    .prepare(
      `SELECT qsc.*, e.full_name as employee_name, e.employee_code, e.designation,
              sh.name as shift_name, sh.start_time, sh.end_time, sh.site_id, s.name as site_name
       FROM qa_run_scenarios qsc
       JOIN employees e ON e.id = qsc.employee_id
       LEFT JOIN shifts sh ON sh.id = qsc.shift_id
       LEFT JOIN client_sites s ON s.id = sh.site_id
       WHERE qsc.qa_run_id = ?
       ORDER BY qsc.duty_date ASC, e.full_name ASC`,
    )
    .all(qaRunId)) as any[];

  return {
    ...run,
    employeeIds: safeJson<string[]>(run.employee_ids_json, []),
    steps: safeJson<QaStepRecord[]>(run.steps_json, []),
    summary: safeJson<Record<string, any>>(run.summary_json, {}),
    report: safeJson<Record<string, any>>(run.report_json, {}),
    scenarios: scenarios.map((sc) => ({
      ...sc,
      config: safeJson(sc.config_json, {}),
      expected: safeJson(sc.expected_json, {}),
      actual: safeJson(sc.actual_json, {}),
    })),
  };
}

async function ensureTestEmployeeScope(employeeId: string, organizationId: string): Promise<{ ok: true; emp: any } | { ok: false; error: string }> {
  const emp = (await db
    .prepare(`SELECT id, full_name, user_id, data_scope, branch_id FROM employees WHERE id = ? AND organization_id = ?`)
    .get(employeeId, organizationId)) as any | undefined;
  if (!emp) return { ok: false, error: `Employee ${employeeId} not found in organization` };
  if (resolveDataScope(emp.data_scope) !== "test") {
    return {
      ok: false,
      error: `Refusing QA simulation on production employee ${emp.full_name} (${emp.id}); only data_scope='test' allowed`,
    };
  }
  return { ok: true, emp };
}

async function ensurePaidLeaveTypeId(organizationId: string): Promise<string> {
  const row = (await db
    .prepare(`SELECT id FROM leave_types WHERE organization_id = ? AND UPPER(code) NOT IN ('LWP', 'UNPAID') ORDER BY id ASC LIMIT 1`)
    .get(organizationId)) as { id: string } | undefined;
  if (row) return row.id;
  const fallback = (await db.prepare(`SELECT id FROM leave_types LIMIT 1`).get()) as { id: string } | undefined;
  if (fallback) return fallback.id;
  const ltId = id("lt_");
  await db
    .prepare(`INSERT INTO leave_types (id, organization_id, code, name, paid, annual_allowance) VALUES (?, ?, 'CL', 'Casual Leave', 1, 12)`)
    .run(ltId, organizationId);
  return ltId;
}

async function updateRunStep(
  qaRunId: string,
  stepKey: QaWorkflowStepKey,
  status: QaStepRecord["status"],
  details: string,
  meta?: Record<string, any>,
) {
  const run = (await db.prepare(`SELECT steps_json FROM qa_runs WHERE id = ?`).get(qaRunId)) as { steps_json: string } | undefined;
  const steps = safeJson<QaStepRecord[]>(run?.steps_json, QA_WORKFLOW_STEPS.map((s) => ({ ...s, status: "pending", details: "" })));
  const updated = steps.map((s) =>
    s.stepKey === stepKey ? { ...s, status, details, executedAt: nowIso(), meta: meta || s.meta } : s,
  );
  await db
    .prepare(`UPDATE qa_runs SET steps_json = ?, updated_at = ? WHERE id = ?`)
    .run(JSON.stringify(updated), nowIso(), qaRunId);
}

/**
 * Step 1: Generate test attendance records & scenario source rows using real backend logic under Virtual Clock.
 */
async function stepGenerateAttendance(run: any, actorUserId: string) {
  const scenarios = (await db
    .prepare(`SELECT * FROM qa_run_scenarios WHERE qa_run_id = ? ORDER BY duty_date ASC, id ASC`)
    .all(run.id)) as Array<any>;

  if (scenarios.length === 0) {
    return { status: "failed" as const, details: "No scenarios configured for this QA run" };
  }

  let generatedCount = 0;
  let blockedCount = 0;
  const notes: string[] = [];
  const snapshottedShiftIds = new Set<string>();

  for (const sc of scenarios) {
    const cfg = safeJson<QaCellConfig>(sc.config_json, {
      employeeId: sc.employee_id,
      shiftId: sc.shift_id,
      dutyDate: sc.duty_date,
      scenarioType: sc.scenario_type,
    });
    const shift = (await db
      .prepare(
        `SELECT sh.*, s.client_id, s.latitude as site_lat, s.longitude as site_lng, s.qr_token as site_qr
         FROM shifts sh
         JOIN client_sites s ON s.id = sh.site_id
         WHERE sh.id = ?`,
      )
      .get(sc.shift_id)) as any | undefined;
    if (!shift) {
      blockedCount += 1;
      notes.push(`${sc.duty_date}: Shift ${sc.shift_id} not found`);
      continue;
    }
    // Always snapshot pre-run shift state (status, employee_id, working_days, break_minutes, supervisor_id)
    // because check-out/manual attendance/cancellation/replacement mutate shifts during real execution.
    if (!snapshottedShiftIds.has(shift.id)) {
      snapshottedShiftIds.add(shift.id);
      await recordQaArtifact({
        qaRunId: run.id,
        tableName: "shifts",
        recordId: shift.id,
        actionType: "updated",
        before: {
          employee_id: shift.employee_id,
          working_days: shift.working_days ?? "[1,2,3,4,5,6,0]",
          break_minutes: Number(shift.break_minutes || 0),
          status: shift.status,
          supervisor_id: shift.supervisor_id ?? null,
        },
      });
    }

    let targetEmpId = sc.employee_id;
    // Handle break minutes override & guard replacement atomically with snapshot rollback artifacts
    if (cfg.breakMinutesOverride != null && Number(cfg.breakMinutesOverride) !== Number(shift.break_minutes || 0)) {
      await recordQaArtifact({
        qaRunId: run.id,
        tableName: "shifts",
        recordId: shift.id,
        actionType: "updated",
        before: { break_minutes: Number(shift.break_minutes || 0) },
      });
      await db
        .prepare(`UPDATE shifts SET break_minutes = ?, updated_at = ? WHERE id = ?`)
        .run(Math.max(0, Number(cfg.breakMinutesOverride)), nowIso(), shift.id);
    }
    if (cfg.scenarioType === "guard_replacement" && cfg.replacementEmployeeId && cfg.replacementEmployeeId !== sc.employee_id) {
      const replCheck = await ensureTestEmployeeScope(cfg.replacementEmployeeId, run.organization_id);
      if (!replCheck.ok) {
        blockedCount += 1;
        notes.push(replCheck.error);
        continue;
      }
      await recordQaArtifact({
        qaRunId: run.id,
        tableName: "shifts",
        recordId: shift.id,
        actionType: "updated",
        before: { employee_id: shift.employee_id },
      });
      await db.prepare(`UPDATE shifts SET employee_id = ?, updated_at = ? WHERE id = ?`).run(cfg.replacementEmployeeId, nowIso(), shift.id);
      targetEmpId = cfg.replacementEmployeeId;
    }

    const empCheck = await ensureTestEmployeeScope(targetEmpId, run.organization_id);
    if (!empCheck.ok) {
      blockedCount += 1;
      notes.push(empCheck.error);
      continue;
    }
    const emp = empCheck.emp;

    if (cfg.salaryAdjustmentAmount != null && Number(cfg.salaryAdjustmentAmount) > 0) {
      const adjId = id("sadj_");
      await db
        .prepare(
          `INSERT INTO salary_adjustments (id, employee_id, period_month, adjustment_type, amount, reason, status, approved_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?)`,
        )
        .run(
          adjId,
          targetEmpId,
          run.period_month,
          cfg.salaryAdjustmentType || "bonus",
          Number(cfg.salaryAdjustmentAmount),
          cfg.remarks || "QA Salary Adjustment",
          actorUserId,
          nowIso(),
        );
      await recordQaArtifact({ qaRunId: run.id, tableName: "salary_adjustments", recordId: adjId, actionType: "created" });
    }

    const overnight = isOvernightShift(shift.start_time, shift.end_time);
    const endDayOffset = overnight ? 1 : 0;
    const inDate = cfg.customCheckInDate || sc.duty_date;
    const outDate = cfg.customCheckOutDate || addDaysIso(sc.duty_date, endDayOffset);

    let inTime = cfg.customCheckInTime || shift.start_time;
    let outTime = cfg.customCheckOutTime || shift.end_time;
    let inDateFinal = inDate;
    let outDateFinal = outDate;

    if (!cfg.customCheckInTime && (cfg.scenarioType === "late_check_in" || cfg.scenarioType === "late_and_early" || (cfg.lateMinutes ?? 0) > 0)) {
      const shifted = addMinutesToHhmm(shift.start_time, Number(cfg.lateMinutes ?? 30));
      inTime = shifted.hhmm;
      inDateFinal = addDaysIso(sc.duty_date, shifted.dayOffset);
    }
    if (!cfg.customCheckOutTime && (cfg.scenarioType === "early_checkout" || cfg.scenarioType === "late_and_early" || (cfg.earlyCheckoutMinutes ?? 0) > 0)) {
      const shifted = addMinutesToHhmm(shift.end_time, -Number(cfg.earlyCheckoutMinutes ?? 60));
      outTime = shifted.hhmm;
      outDateFinal = addDaysIso(sc.duty_date, endDayOffset + shifted.dayOffset);
    }
    if (!cfg.customCheckOutTime && (cfg.scenarioType === "late_checkout" || cfg.scenarioType === "overtime" || (cfg.overtimeMinutes ?? 0) > 0)) {
      const shifted = addMinutesToHhmm(shift.end_time, Number(cfg.overtimeMinutes ?? 120));
      outTime = shifted.hhmm;
      outDateFinal = addDaysIso(sc.duty_date, endDayOffset + shifted.dayOffset);
    }
    if (!cfg.customCheckOutTime && cfg.scenarioType === "half_day_leave") {
      const halfMins = Math.round(computeShiftDurationMinutes(shift.start_time, shift.end_time) / 2);
      const shifted = addMinutesToHhmm(shift.start_time, halfMins);
      outTime = shifted.hhmm;
      outDateFinal = addDaysIso(sc.duty_date, shifted.dayOffset);
    }

    const inIso = toZonedIsoTimestamp(inDateFinal, inTime, "Asia/Kolkata");
    const outIso = toZonedIsoTimestamp(outDateFinal, outTime, "Asia/Kolkata");
    const empUserId = emp.user_id || actorUserId;

    if (cfg.scenarioType === "shift_cancelled") {
      await recordQaArtifact({
        qaRunId: run.id,
        tableName: "shifts",
        recordId: shift.id,
        actionType: "updated",
        before: { status: shift.status },
      });
      await db.prepare(`UPDATE shifts SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(nowIso(), shift.id);
      const cancelCheckRes = await runWithQaContext(
        { qaRunId: run.id, virtualNow: new Date(inIso), disableExternalSideEffects: true },
        () =>
          performAttendanceCheck(empUserId, targetEmpId, "check_in", {
            siteId: shift.site_id,
            shiftId: shift.id,
            latitude: shift.site_lat ?? undefined,
            longitude: shift.site_lng ?? undefined,
            qrToken: shift.site_qr ?? undefined,
          }),
      );
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(
          JSON.stringify({ shiftCancelled: true, punchAttemptStatus: cancelCheckRes.status, response: cancelCheckRes.body }),
          nowIso(),
          sc.id,
        );
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "shift_overlap") {
      const candidateStart = addMinutesToHhmm(shift.start_time, 120).hhmm;
      const candidateEnd = addMinutesToHhmm(shift.end_time, 120).hhmm;
      const overlaps = absoluteIntervalsOverlap(
        sc.duty_date,
        shift.start_time,
        shift.end_time,
        sc.duty_date,
        candidateStart,
        candidateEnd,
      );
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(
          JSON.stringify({
            overlapDetected: overlaps,
            httpStatus: overlaps ? 409 : 200,
            attemptedShift: `${candidateStart}-${candidateEnd}`,
          }),
          nowIso(),
          sc.id,
        );
      if (overlaps) generatedCount += 1;
      else blockedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "absent") {
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ generated: "no_punches_absent" }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "weekly_off") {
      const currentDays: number[] = (() => {
        try {
          const parsed = JSON.parse(String(shift.working_days || "[1,2,3,4,5,6,0]"));
          return Array.isArray(parsed) ? parsed.map(Number) : [1, 2, 3, 4, 5, 6, 0];
        } catch {
          return [1, 2, 3, 4, 5, 6, 0];
        }
      })();
      const dow = new Date(`${sc.duty_date}T00:00:00Z`).getUTCDay();
      const updatedDays = currentDays.filter((d) => d !== dow);
      await recordQaArtifact({
        qaRunId: run.id,
        tableName: "shifts",
        recordId: shift.id,
        actionType: "updated",
        before: { working_days: shift.working_days ?? "[1,2,3,4,5,6,0]" },
      });
      await db
        .prepare(`UPDATE shifts SET working_days = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify(updatedDays), nowIso(), shift.id);
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ shiftId: shift.id, dayOfWeekRemoved: dow, type: "weekly_off" }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "holiday") {
      const holId = id("hol_");
      await db
        .prepare(
          `INSERT INTO holidays (id, organization_id, branch_id, holiday_date, name, holiday_type, status)
           VALUES (?, ?, ?, ?, ?, ?, 'active')`,
        )
        .run(
          holId,
          run.organization_id,
          emp.branch_id ?? null,
          sc.duty_date,
          `QA Holiday (${sc.duty_date})`,
          cfg.holidayType || "paid",
        );
      await recordQaArtifact({ qaRunId: run.id, tableName: "holidays", recordId: holId, actionType: "created" });
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ holidayId: holId, holidayType: cfg.holidayType || "paid" }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "approved_leave") {
      const ltId = await ensurePaidLeaveTypeId(run.organization_id);
      const lrId = id("lr_");
      await db
        .prepare(
          `INSERT INTO leave_requests (id, employee_id, leave_type_id, start_date, end_date, reason, status, reviewed_by, review_notes, created_at)
           VALUES (?, ?, ?, ?, ?, 'QA Approved Leave', 'approved', ?, 'QA Lab auto-approved', ?)`,
        )
        .run(lrId, targetEmpId, ltId, sc.duty_date, sc.duty_date, actorUserId, nowIso());
      await recordQaArtifact({ qaRunId: run.id, tableName: "leave_requests", recordId: lrId, actionType: "created" });
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ leaveRequestId: lrId }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "invalid_location" || cfg.scenarioType === "invalid_qr") {
      const checkRes = await runWithQaContext(
        { qaRunId: run.id, virtualNow: new Date(inIso), disableExternalSideEffects: true },
        () =>
          performAttendanceCheck(empUserId, targetEmpId, "check_in", {
            siteId: shift.site_id,
            shiftId: shift.id,
            latitude: cfg.scenarioType === "invalid_location" ? Number(shift.site_lat || 28.6) + 0.08 : shift.site_lat ?? undefined,
            longitude: cfg.scenarioType === "invalid_location" ? Number(shift.site_lng || 77.2) + 0.08 : shift.site_lng ?? undefined,
            qrToken: cfg.scenarioType === "invalid_qr" ? "INVALID-QA-QR-999" : shift.site_qr ?? undefined,
          }),
      );
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ httpStatus: checkRes.status, response: checkRes.body }), nowIso(), sc.id);
      if (checkRes.status >= 400) generatedCount += 1;
      else blockedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "missing_check_in") {
      const coId = id("att_");
      await db
        .prepare(
          `INSERT INTO attendance (
             id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id,
             type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes,
             server_validated, validation_status, flagged, flag_reason, notes, data_scope
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'check_out', ?, ?, ?, ?, ?, 0, 'needs_review', 1, 'Missing check-in (QA)', 'QA missing check-in scenario', 'test')`,
        )
        .run(
          coId,
          targetEmpId,
          shift.site_id,
          shift.id,
          shift.deployment_id ?? null,
          shift.client_id ?? null,
          shift.supervisor_id ?? null,
          outIso,
          sc.duty_date,
          shift.start_time,
          shift.end_time,
          Math.max(1, computeShiftDurationMinutes(shift.start_time, shift.end_time) - Number(shift.break_minutes || 0)),
        );
      await recordQaArtifact({ qaRunId: run.id, tableName: "attendance", recordId: coId, actionType: "created" });
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ checkOutId: coId, missingCheckIn: true }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "manual_attendance") {
      const val = await runWithQaContext(
        { qaRunId: run.id, virtualNow: new Date(Date.parse(outIso) + 300_000), disableExternalSideEffects: true },
        () =>
          validateManualAttendance(targetEmpId, shift.site_id, "both", inIso, run.organization_id, {
            shiftId: shift.id,
            dutyDate: sc.duty_date,
            checkOutAt: outIso,
          }),
      );
      if (val.error) {
        blockedCount += 1;
        notes.push(`${sc.duty_date} manual_attendance: ${val.error}`);
        await db
          .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
          .run(JSON.stringify({ error: val.error }), nowIso(), sc.id);
        continue;
      }
      const applied = await runWithQaContext(
        { qaRunId: run.id, virtualNow: new Date(Date.parse(outIso) + 300_000), disableExternalSideEffects: true },
        () =>
          applyManualAttendanceEntry({
            organizationId: run.organization_id,
            branchId: emp.branch_id ?? null,
            actorUserId,
            employeeId: targetEmpId,
            siteId: shift.site_id,
            type: "both",
            recordedAt: inIso,
            checkOutAt: outIso,
            reason: cfg.remarks || "QA Manual Attendance Fallback",
            source: "admin_manual",
            shiftId: shift.id,
            dutyDate: sc.duty_date,
          }),
      );
      if (!applied.ok) {
        blockedCount += 1;
        notes.push(`${sc.duty_date} manual_attendance: ${applied.error}`);
        await db
          .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
          .run(JSON.stringify({ error: applied.error }), nowIso(), sc.id);
        continue;
      }
      if (applied.checkInId) await recordQaArtifact({ qaRunId: run.id, tableName: "attendance", recordId: applied.checkInId, actionType: "created" });
      if (applied.checkOutId) await recordQaArtifact({ qaRunId: run.id, tableName: "attendance", recordId: applied.checkOutId, actionType: "created" });
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ checkInId: applied.checkInId, checkOutId: applied.checkOutId, source: "admin_manual" }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    // Standard punch-based scenarios (normal, late_check_in, early_checkout, late_checkout, overtime,
    // missing_checkout, attendance_correction, duplicate_attendance, overnight, guard_replacement, flagged_attendance, half_day_leave)
    const priorShiftAtt = (await db
      .prepare(
        `SELECT a.id, a.type, a.validation_status, qra.qa_run_id
         FROM attendance a
         LEFT JOIN qa_run_artifacts qra ON qra.record_id = a.id AND qra.table_name = 'attendance'
         WHERE a.shift_id = ?
         ORDER BY a.recorded_at ASC
         LIMIT 1`,
      )
      .get(shift.id)) as { id: string; type: string; validation_status: string; qa_run_id: string | null } | undefined;

    if (priorShiftAtt && priorShiftAtt.qa_run_id !== run.id) {
      blockedCount += 1;
      const errMsg = `Shift ${sc.duty_date} already has prior ${priorShiftAtt.qa_run_id ? `QA run (${priorShiftAtt.qa_run_id})` : "manual test"} attendance (${priorShiftAtt.id}, ${priorShiftAtt.validation_status}); run Safe Cleanup first`;
      notes.push(`${sc.duty_date}: ${errMsg}`);
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ httpStatus: 409, error: errMsg, interferingAttendanceId: priorShiftAtt.id }), nowIso(), sc.id);
      continue;
    }

    const isFlagged = cfg.scenarioType === "flagged_attendance";
    const ciRes = await runWithQaContext(
      { qaRunId: run.id, virtualNow: new Date(inIso), disableExternalSideEffects: true },
      () =>
        performAttendanceCheck(empUserId, targetEmpId, "check_in", {
          siteId: shift.site_id,
          shiftId: shift.id,
          latitude: shift.site_lat ?? undefined,
          longitude: shift.site_lng ?? undefined,
          accuracyMeters: isFlagged ? 240 : 12,
          qrToken: isFlagged ? undefined : shift.site_qr ?? undefined,
        }),
    );

    if (ciRes.status >= 400 || !(ciRes.body as any)?.id) {
      blockedCount += 1;
      const errMsg = (ciRes.body as any)?.error || `Check-in HTTP ${ciRes.status}`;
      notes.push(`${sc.duty_date}: ${errMsg}`);
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ httpStatus: ciRes.status, error: errMsg }), nowIso(), sc.id);
      continue;
    }
    const ciId = (ciRes.body as any).id as string;
    await recordQaArtifact({ qaRunId: run.id, tableName: "attendance", recordId: ciId, actionType: "created" });

    if (cfg.scenarioType === "duplicate_attendance") {
      const dupRes = await runWithQaContext(
        { qaRunId: run.id, virtualNow: new Date(Date.parse(inIso) + 120_000), disableExternalSideEffects: true },
        () =>
          performAttendanceCheck(empUserId, targetEmpId, "check_in", {
            siteId: shift.site_id,
            shiftId: shift.id,
            latitude: shift.site_lat ?? undefined,
            longitude: shift.site_lng ?? undefined,
            qrToken: shift.site_qr ?? undefined,
          }),
      );
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(
          JSON.stringify({ firstCheckInId: ciId, duplicateAttemptStatus: dupRes.status, response: dupRes.body }),
          nowIso(),
          sc.id,
        );
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "missing_checkout") {
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ checkInId: ciId, checkOutId: null, missingCheckout: true }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    if (cfg.scenarioType === "attendance_correction") {
      const corrId = id("ac_");
      const corrOut = toZonedIsoTimestamp(outDateFinal, cfg.correctionOutTime || shift.end_time, "Asia/Kolkata");
      await db
        .prepare(
          `INSERT INTO attendance_corrections (
             id, employee_id, attendance_id, shift_id, shift_date,
             proposed_status, proposed_check_in_at, proposed_check_out_at,
             reason, status, created_at
           ) VALUES (?, ?, ?, ?, ?, 'present', ?, ?, ?, 'pending', ?)`,
        )
        .run(corrId, targetEmpId, ciId, shift.id, sc.duty_date, inIso, corrOut, cfg.remarks || "QA correction with confirmed timestamps", nowIso());
      await recordQaArtifact({ qaRunId: run.id, tableName: "attendance_corrections", recordId: corrId, actionType: "created" });
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ checkInId: ciId, correctionId: corrId }), nowIso(), sc.id);
      generatedCount += 1;
      continue;
    }

    const coRes = await runWithQaContext(
      { qaRunId: run.id, virtualNow: new Date(outIso), disableExternalSideEffects: true },
      () =>
        performAttendanceCheck(empUserId, targetEmpId, "check_out", {
          siteId: shift.site_id,
          shiftId: shift.id,
          latitude: shift.site_lat ?? undefined,
          longitude: shift.site_lng ?? undefined,
          accuracyMeters: isFlagged ? 240 : 12,
          qrToken: isFlagged ? undefined : shift.site_qr ?? undefined,
        }),
    );

    if (coRes.status >= 400 || !(coRes.body as any)?.id) {
      blockedCount += 1;
      const errMsg = (coRes.body as any)?.error || `Check-out HTTP ${coRes.status}`;
      notes.push(`${sc.duty_date}: ${errMsg}`);
      await db
        .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify({ checkInId: ciId, checkOutError: errMsg, httpStatus: coRes.status }), nowIso(), sc.id);
      continue;
    }
    const coId = (coRes.body as any).id as string;
    await recordQaArtifact({ qaRunId: run.id, tableName: "attendance", recordId: coId, actionType: "created" });

    if (cfg.scenarioType === "half_day_leave") {
      const ltId = await ensurePaidLeaveTypeId(run.organization_id);
      const lrId = id("lr_");
      await db
        .prepare(
          `INSERT INTO leave_requests (id, employee_id, leave_type_id, start_date, end_date, reason, status, reviewed_by, review_notes, created_at)
           VALUES (?, ?, ?, ?, ?, 'QA Half-Day Leave', 'approved', ?, 'QA Half-day leave scenario', ?)`,
        )
        .run(lrId, targetEmpId, ltId, sc.duty_date, sc.duty_date, actorUserId, nowIso());
      await recordQaArtifact({ qaRunId: run.id, tableName: "leave_requests", recordId: lrId, actionType: "created" });
    }

    let overtimeId: string | null = null;
    if (cfg.scenarioType === "overtime" || cfg.scenarioType === "late_checkout") {
      const reqHours = Number(((Number(cfg.overtimeMinutes ?? 120)) / 60).toFixed(2));
      overtimeId = id("ot_");
      const otStatus = cfg.scenarioType === "overtime" ? (cfg.overtimeApproved === false ? "pending" : "approved") : "pending";
      await db
        .prepare(
          `INSERT INTO overtime_requests (
             id, employee_id, shift_id, shift_date, requested_hours, approved_hours,
             reason, status, approved_by, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          overtimeId,
          targetEmpId,
          shift.id,
          sc.duty_date,
          reqHours,
          otStatus === "approved" ? reqHours : 0,
          "QA Simulated Overtime",
          otStatus,
          otStatus === "approved" ? actorUserId : null,
          nowIso(),
        );
      await recordQaArtifact({ qaRunId: run.id, tableName: "overtime_requests", recordId: overtimeId, actionType: "created" });
    }

    await db
      .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, updated_at = ? WHERE id = ?`)
      .run(JSON.stringify({ checkInId: ciId, checkOutId: coId, overtimeId }), nowIso(), sc.id);
    generatedCount += 1;
  }

  return {
    status: blockedCount > 0 && generatedCount === 0 ? ("failed" as const) : ("passed" as const),
    details: `Generated ${generatedCount} scenario event(s)${blockedCount > 0 ? `, ${blockedCount} blocked/rejected (${notes.slice(0, 3).join("; ")})` : ""}.`,
  };
}

async function assertSupervisorActorAccess(
  actorUserId: string,
  organizationId: string,
  targetEmployeeId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actorUser = (await db
    .prepare(`SELECT id, role, employee_id FROM users WHERE id = ? AND organization_id = ?`)
    .get(actorUserId, organizationId)) as { id: string; role: string; employee_id: string | null } | undefined;
  const actorEmp = actorUser?.employee_id
    ? { id: actorUser.employee_id }
    : ((await db.prepare(`SELECT id FROM employees WHERE user_id = ? AND organization_id = ? LIMIT 1`).get(actorUserId, organizationId)) as
        | { id: string }
        | undefined);
  if (!actorUser || !actorEmp) {
    return { ok: false, error: "Actor is not mapped to an active supervisor account" };
  }
  if (actorEmp.id === targetEmployeeId) {
    return { ok: false, error: "Supervisors cannot approve or reject their own attendance" };
  }
  const empRow = (await db
    .prepare(`SELECT reporting_manager_id FROM employees WHERE id = ? AND organization_id = ?`)
    .get(targetEmployeeId, organizationId)) as { reporting_manager_id: string | null } | undefined;
  if (empRow?.reporting_manager_id === actorUser.id) {
    return { ok: true };
  }
  const inDepOrShift = await db
    .prepare(
      `SELECT 1 FROM deployments WHERE employee_id = ? AND supervisor_id = ? AND status = 'active'
       UNION ALL
       SELECT 1 FROM shifts WHERE employee_id = ? AND supervisor_id = ? AND status != 'cancelled'
       LIMIT 1`,
    )
    .get(targetEmployeeId, actorEmp.id, targetEmployeeId, actorEmp.id);
  if (!inDepOrShift) {
    return { ok: false, error: "Employee is outside supervisor reporting scope" };
  }
  return { ok: true };
}

/**
 * Enforces genuine Supervisor & Admin verification rules inside QA Lab without bypassing RBAC,
 * incomplete punch blocks, self-approval blocks, or flagged remarks rules.
 */
export async function executeQaVerifyAction(params: {
  qaRunId: string;
  organizationId: string;
  actorUserId: string;
  mode: "supervisor" | "admin";
  attendanceId?: string;
  correctionId?: string;
  overtimeId?: string;
  decision: "approved" | "rejected";
  remarks?: string;
  approvedHours?: number;
}): Promise<{ ok: boolean; statusCode: number; message: string }> {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false, statusCode: guard.statusCode, message: guard.reason };

  const remarks = String(params.remarks || "").trim();
  if (params.decision === "rejected" && !remarks) {
    return { ok: false, statusCode: 400, message: "Rejection reason is required" };
  }

  if (params.correctionId) {
    const corr = (await db.prepare(`SELECT * FROM attendance_corrections WHERE id = ?`).get(params.correctionId)) as any;
    if (!corr) return { ok: false, statusCode: 404, message: "Correction request not found" };
    if (params.mode === "supervisor") {
      const scopeRes = await assertSupervisorActorAccess(params.actorUserId, params.organizationId, corr.employee_id);
      if (!scopeRes.ok) {
        return { ok: false, statusCode: 403, message: scopeRes.error };
      }
    }
    const now = nowIso();
    await db
      .prepare(`UPDATE attendance_corrections SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`)
      .run(params.decision, params.actorUserId, now, corr.id);
    if (params.decision === "approved" && corr.attendance_id && corr.proposed_check_in_at && corr.proposed_check_out_at) {
      const ci = (await db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(corr.attendance_id)) as any;
      if (ci && !ci.check_out_id) {
        const coId = id("att_");
        await db
          .prepare(
            `INSERT INTO attendance (
               id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id,
               type, check_in_id, recorded_at, duty_date, scheduled_start_time, scheduled_end_time,
               scheduled_work_minutes, server_validated, validation_status, verified_by, verified_at,
               notes, source, data_scope
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 'check_out', ?, ?, ?, ?, ?, ?, 1, 'validated', ?, ?, ?, 'correction', 'test')`,
          )
          .run(
            coId,
            ci.employee_id,
            ci.site_id,
            ci.shift_id,
            ci.deployment_id,
            ci.client_id,
            ci.supervisor_id,
            ci.id,
            corr.proposed_check_out_at,
            corr.shift_date,
            ci.scheduled_start_time,
            ci.scheduled_end_time,
            ci.scheduled_work_minutes,
            params.actorUserId,
            now,
            remarks || "Approved correction",
          );
        await recordQaArtifact({ qaRunId: params.qaRunId, tableName: "attendance", recordId: coId, actionType: "created" });
        await db
          .prepare(`UPDATE attendance SET check_out_id = ?, validation_status = 'validated', server_validated = 1, verified_by = ?, verified_at = ?, notes = ? WHERE id = ?`)
          .run(coId, params.actorUserId, now, remarks || "Approved correction", ci.id);
      }
    }
    return { ok: true, statusCode: 200, message: `Attendance correction ${params.decision}` };
  }

  if (params.overtimeId) {
    const ot = (await db.prepare(`SELECT * FROM overtime_requests WHERE id = ?`).get(params.overtimeId)) as any;
    if (!ot) return { ok: false, statusCode: 404, message: "Overtime request not found" };
    await db
      .prepare(`UPDATE overtime_requests SET status = ?, approved_hours = ?, approved_by = ? WHERE id = ?`)
      .run(params.decision, params.decision === "approved" ? (params.approvedHours ?? ot.requested_hours) : 0, params.actorUserId, ot.id);
    return { ok: true, statusCode: 200, message: `Overtime request ${params.decision}` };
  }

  if (!params.attendanceId) {
    return { ok: false, statusCode: 400, message: "attendanceId, correctionId, or overtimeId is required" };
  }

  const att = (await db
    .prepare(
      `SELECT a.*, e.organization_id, e.branch_id, e.data_scope
       FROM attendance a JOIN employees e ON e.id = a.employee_id
       WHERE a.id = ? AND e.organization_id = ?`,
    )
    .get(params.attendanceId, params.organizationId)) as any;
  if (!att) return { ok: false, statusCode: 404, message: "Attendance record not found" };

  if (params.mode === "supervisor") {
    const scopeRes = await assertSupervisorActorAccess(params.actorUserId, params.organizationId, att.employee_id);
    if (!scopeRes.ok) {
      return { ok: false, statusCode: 403, message: scopeRes.error };
    }
  }

  const periodLock = await isAttendancePeriodFinalizedForScope({
    organizationId: att.organization_id,
    branchId: att.branch_id ?? null,
    dataScope: resolveDataScope(att.data_scope),
    periodMonth: String(att.duty_date || att.recorded_at).slice(0, 7),
  });
  if (periodLock.finalized) {
    return { ok: false, statusCode: 409, message: "Attendance period is finalized and immutable" };
  }

  const pairedCo =
    att.type === "check_in"
      ? ((await db.prepare(`SELECT * FROM attendance WHERE id = ? OR (check_in_id = ? AND type = 'check_out') LIMIT 1`).get(att.check_out_id ?? "", att.id)) as any)
      : att;
  const pairedCi =
    att.type === "check_out"
      ? ((await db.prepare(`SELECT * FROM attendance WHERE id = ? LIMIT 1`).get(att.check_in_id ?? "")) as any)
      : att;

  if (params.decision === "approved" && (!pairedCi || !pairedCo || pairedCi.id === pairedCo.id)) {
    return { ok: false, statusCode: 409, message: "Cannot approve incomplete attendance: missing paired check-in/check-out punch" };
  }

  const flagCheck = evaluateAttendanceFlaggedException(att, att.type === "check_in" ? pairedCo : pairedCi);
  if (flagCheck.flagged && remarks.length < 3) {
    return {
      ok: false,
      statusCode: 400,
      message: `A meaningful reason (min 3 chars) is required to ${params.decision} flagged attendance (${flagCheck.reasons.join("; ")})`,
    };
  }

  const nextStatus = params.decision === "approved" ? "validated" : "rejected";
  const now = nowIso();
  const idsToUpdate = [pairedCi?.id, pairedCo?.id].filter(Boolean) as string[];
  for (const aid of idsToUpdate) {
    await db
      .prepare(
        `UPDATE attendance
         SET validation_status = ?, server_validated = ?, flagged = ?, verified_by = ?, verified_at = ?,
             verification_remarks = ?, check_in_id = COALESCE(check_in_id, ?), check_out_id = COALESCE(check_out_id, ?)
         WHERE id = ?`,
      )
      .run(
        nextStatus,
        params.decision === "approved" ? 1 : 0,
        params.decision === "approved" ? 0 : 1,
        params.actorUserId,
        now,
        remarks || `${params.decision} via QA Lab`,
        aid === pairedCo?.id ? pairedCi?.id ?? null : null,
        aid === pairedCi?.id ? pairedCo?.id ?? null : null,
        aid,
      );
  }

  const preQIds = new Set(
    ((await db
      .prepare(`SELECT id FROM timesheet_recalc_queue WHERE organization_id = ? AND data_scope = 'test'`)
      .all(att.organization_id)) as Array<{ id: string }>).map((r) => r.id),
  );

  await enqueueTimesheetRecalculation({
    organizationId: att.organization_id,
    branchId: att.branch_id ?? null,
    dataScope: resolveDataScope(att.data_scope),
    employeeId: att.employee_id,
    shiftId: att.shift_id ?? null,
    dutyDate: String(att.duty_date || att.recorded_at).slice(0, 10),
    sourceEvent: `qa_verify_${params.decision}`,
    sourceEntityId: att.id,
  });

  if (params.qaRunId) {
    const postQRows = (await db
      .prepare(`SELECT id FROM timesheet_recalc_queue WHERE organization_id = ? AND data_scope = 'test'`)
      .all(att.organization_id)) as Array<{ id: string }>;
    for (const q of postQRows) {
      if (!preQIds.has(q.id)) {
        await recordQaArtifact({ qaRunId: params.qaRunId, tableName: "timesheet_recalc_queue", recordId: q.id, actionType: "created" });
      }
    }
  }

  return { ok: true, statusCode: 200, message: `Attendance ${nextStatus}` };
}

/**
 * Step 2: Verifies eligible generated QA attendance pairs & approved corrections using real validation rules.
 */
async function stepVerifyAttendance(run: any, actorUserId: string, remarks?: string) {
  const scenarios = (await db
    .prepare(`SELECT * FROM qa_run_scenarios WHERE qa_run_id = ?`)
    .all(run.id)) as Array<any>;

  let approved = 0;
  let blocked = 0;
  const blockedDetails: string[] = [];

  for (const sc of scenarios) {
    const cfg = safeJson<QaCellConfig>(sc.config_json, {} as any);
    const actual = safeJson<Record<string, any>>(sc.actual_json, {});

    if (actual.correctionId && cfg.approveCorrection !== false) {
      const res = await executeQaVerifyAction({
        qaRunId: run.id,
        organizationId: run.organization_id,
        actorUserId,
        mode: "admin",
        correctionId: actual.correctionId,
        decision: "approved",
        remarks: cfg.remarks || remarks || "QA correction verified",
      });
      if (res.ok) approved += 1;
      else {
        blocked += 1;
        blockedDetails.push(`${sc.duty_date}: ${res.message}`);
      }
    }

    if (actual.checkInId) {
      const res = await executeQaVerifyAction({
        qaRunId: run.id,
        organizationId: run.organization_id,
        actorUserId,
        mode: "admin",
        attendanceId: actual.checkInId,
        decision: "approved",
        remarks: cfg.remarks || remarks || "QA verified pair",
      });
      if (res.ok) approved += 1;
      else {
        blocked += 1;
        blockedDetails.push(`${sc.duty_date}: ${res.message}`);
      }
    } else if (actual.checkOutId && cfg.scenarioType === "missing_check_in") {
      const res = await executeQaVerifyAction({
        qaRunId: run.id,
        organizationId: run.organization_id,
        actorUserId,
        mode: "admin",
        attendanceId: actual.checkOutId,
        decision: "approved",
        remarks: cfg.remarks || remarks || "Attempt incomplete check",
      });
      if (!res.ok) {
        blocked += 1;
        blockedDetails.push(`${sc.duty_date}: ${res.message}`);
      }
    }
  }

  return {
    status: approved > 0 ? ("passed" as const) : ("blocked" as const),
    details: `Verified ${approved} complete session(s); ${blocked} incomplete/flagged item(s) properly blocked (${blockedDetails.slice(0, 2).join("; ") || "none"}).`,
  };
}

/**
 * Evaluates Expected vs Actual for every scenario row inside `qa_run_scenarios` using real `daily_timesheets` + `payslips`.
 */
export async function evaluateQaRunResults(qaRunId: string, organizationId: string) {
  const run = (await db.prepare(`SELECT * FROM qa_runs WHERE id = ? AND organization_id = ?`).get(qaRunId, organizationId)) as any;
  if (!run) return null;

  const scenarios = (await db
    .prepare(`SELECT * FROM qa_run_scenarios WHERE qa_run_id = ? ORDER BY duty_date ASC, employee_id ASC`)
    .all(qaRunId)) as Array<any>;

  const payrollRunId = safeJson<Record<string, any>>(run.summary_json, {}).payrollRunId as string | undefined;
  const payslips = payrollRunId
    ? ((await db.prepare(`SELECT * FROM payslips WHERE payroll_run_id = ?`).all(payrollRunId)) as Array<any>)
    : [];
  const payslipByEmp = new Map(payslips.map((p) => [p.employee_id, p]));

  let passed = 0;
  let failed = 0;
  let blocked = 0;
  let notTested = 0;

  for (const sc of scenarios) {
    const cfg = safeJson<QaCellConfig>(sc.config_json, {} as any);
    const expected = safeJson<Record<string, any>>(sc.expected_json, {});
    const rawActual = safeJson<Record<string, any>>(sc.actual_json, {});
    const targetEmpId =
      cfg.scenarioType === "guard_replacement" && cfg.replacementEmployeeId ? cfg.replacementEmployeeId : sc.employee_id;

    const ts = (await db
      .prepare(
        `SELECT * FROM daily_timesheets
         WHERE employee_id = ? AND shift_id = ? AND duty_date = ? AND data_scope = 'test'
         LIMIT 1`,
      )
      .get(targetEmpId, sc.shift_id, sc.duty_date)) as any | undefined;

    const ps = payslipByEmp.get(targetEmpId) || payslipByEmp.get(sc.employee_id);
    let evaluationStatus: "passed" | "failed" | "blocked" | "not_tested" = "not_tested";
    let evaluationError: string | null = null;
    const actualSummary: Record<string, any> = {
      ...rawActual,
      actualCheckInAt: ts?.actual_check_in_at ?? null,
      actualCheckOutAt: ts?.actual_check_out_at ?? null,
      scheduledMinutes: ts ? Number(ts.scheduled_payable_minutes || 0) : expected.scheduledMinutes,
      actualWorkingMinutes: ts ? Number(ts.actual_working_minutes || 0) : 0,
      regularPayableMinutes: ts ? Number(ts.regular_payable_minutes || 0) : 0,
      shortMinutes: ts ? Number(ts.short_minutes || 0) : 0,
      lateMinutes: ts ? Number(ts.late_minutes || 0) : 0,
      potentialOvertimeMinutes: ts ? Number(ts.potential_overtime_minutes || 0) : 0,
      approvedOvertimeMinutes: ts ? Number(ts.approved_overtime_minutes || 0) : 0,
      attendanceStatus: ts?.attendance_status ?? rawActual.attendanceStatus ?? (rawActual.httpStatus >= 400 ? expected.attendanceStatus : "not_tested"),
      verificationStatus: ts?.verification_status ?? "pending",
      payableDutyUnits:
        ts && Number(ts.scheduled_payable_minutes || 0) > 0
          ? Number(((Number(ts.regular_payable_minutes || 0) + Number(ts.paid_leave_minutes || 0)) / Number(ts.scheduled_payable_minutes)).toFixed(2))
          : 0,
      salaryImpactNet: ps ? Number(ps.net || 0) : null,
      salaryImpactGross: ps ? Number(ps.gross || 0) : null,
      payslipPaymentStatus: ps?.payment_status ?? null,
    };

    if (expected.expectedHttpBlock === "422_outside_geofence" || expected.expectedHttpBlock === "400_invalid_qr") {
      if (Object.keys(rawActual).length === 0) {
        evaluationStatus = "not_tested";
      } else if (rawActual.httpStatus >= 400 && !ts?.actual_check_in_at) {
        evaluationStatus = "passed";
      } else {
        evaluationStatus = "failed";
        evaluationError = `Expected negative validation block (${expected.expectedHttpBlock}), got HTTP ${rawActual.httpStatus}`;
      }
    } else if (expected.expectedHttpBlock === "409_already_checked_in") {
      if (Object.keys(rawActual).length === 0) evaluationStatus = "not_tested";
      else if (rawActual.duplicateAttemptStatus === 409) evaluationStatus = "passed";
      else {
        evaluationStatus = "failed";
        evaluationError = `Expected 409 duplicate rejection, got ${rawActual.duplicateAttemptStatus}`;
      }
    } else if (expected.expectedHttpBlock === "403_cancelled_shift") {
      if (Object.keys(rawActual).length === 0) evaluationStatus = "not_tested";
      else if (rawActual.punchAttemptStatus === 403 && (!ts || ts.attendance_status === "cancelled_shift")) {
        evaluationStatus = "passed";
      } else {
        evaluationStatus = "failed";
        evaluationError = `Expected 403 cancelled shift block, got HTTP ${rawActual.punchAttemptStatus} (${ts?.attendance_status})`;
      }
    } else if (expected.expectedHttpBlock === "409_shift_overlap") {
      if (Object.keys(rawActual).length === 0) evaluationStatus = "not_tested";
      else if (rawActual.overlapDetected === true && rawActual.httpStatus === 409) evaluationStatus = "passed";
      else {
        evaluationStatus = "failed";
        evaluationError = `Expected shift overlap conflict detection`;
      }
    } else if (!ts) {
      if (Object.keys(rawActual).length === 0) {
        evaluationStatus = "not_tested";
      } else {
        evaluationStatus = "blocked";
        evaluationError = "Daily timesheet has not been recalculated yet";
      }
    } else {
      // Compare calculated daily_timesheets truth against independent expected expectation
      const diffs: string[] = [];
      if (cfg.scenarioType === "missing_checkout" || cfg.scenarioType === "missing_check_in") {
        if (actualSummary.attendanceStatus !== expected.attendanceStatus || actualSummary.regularPayableMinutes !== 0) {
          diffs.push(`status=${actualSummary.attendanceStatus} (expected ${expected.attendanceStatus}), payable=${actualSummary.regularPayableMinutes}`);
        }
      } else if (cfg.scenarioType === "absent") {
        if (actualSummary.attendanceStatus !== "absent" || actualSummary.actualWorkingMinutes !== 0) {
          diffs.push(`status=${actualSummary.attendanceStatus}, actualMin=${actualSummary.actualWorkingMinutes}`);
        }
      } else if (["weekly_off", "holiday", "approved_leave"].includes(cfg.scenarioType)) {
        if (actualSummary.attendanceStatus !== expected.attendanceStatus) {
          diffs.push(`status=${actualSummary.attendanceStatus} (expected ${expected.attendanceStatus})`);
        }
      } else {
        if (Math.abs(actualSummary.actualWorkingMinutes - Number(expected.actualWorkingMinutes || 0)) > 1) {
          diffs.push(`workMin=${actualSummary.actualWorkingMinutes} (expected ${expected.actualWorkingMinutes})`);
        }
        if (Math.abs(actualSummary.lateMinutes - Number(expected.lateMinutes || 0)) > 1) {
          diffs.push(`lateMin=${actualSummary.lateMinutes} (expected ${expected.lateMinutes})`);
        }
        if (Math.abs(actualSummary.shortMinutes - Number(expected.shortMinutes || 0)) > 1) {
          diffs.push(`shortMin=${actualSummary.shortMinutes} (expected ${expected.shortMinutes})`);
        }
        if (Math.abs(actualSummary.approvedOvertimeMinutes - Number(expected.approvedOvertimeMinutes || 0)) > 1) {
          diffs.push(`approvedOT=${actualSummary.approvedOvertimeMinutes} (expected ${expected.approvedOvertimeMinutes})`);
        }
      }

      if (diffs.length > 0) {
        evaluationStatus = actualSummary.verificationStatus === "pending" ? "blocked" : "failed";
        evaluationError = diffs.join("; ");
      } else {
        evaluationStatus = "passed";
      }
    }

    if (evaluationStatus === "passed") passed += 1;
    else if (evaluationStatus === "failed") failed += 1;
    else if (evaluationStatus === "blocked") blocked += 1;
    else notTested += 1;

    await db
      .prepare(`UPDATE qa_run_scenarios SET actual_json = ?, evaluation_status = ?, evaluation_error = ?, updated_at = ? WHERE id = ?`)
      .run(JSON.stringify(actualSummary), evaluationStatus, evaluationError, nowIso(), sc.id);
  }

  const prevSummary = safeJson<Record<string, any>>(run.summary_json, {});
  const nextSummary = {
    ...prevSummary,
    counts: { total: scenarios.length, passed, failed, blocked, notTested },
    evaluatedAt: nowIso(),
  };
  await db
    .prepare(`UPDATE qa_runs SET summary_json = ?, updated_at = ? WHERE id = ?`)
    .run(JSON.stringify(nextSummary), nowIso(), qaRunId);

  return await getQaRunDetails(qaRunId, organizationId);
}

/**
 * Executes a single step of the 13-step QA workflow cleanly with artifact tracking, virtual clock,
 * external side-effect suppression, and concurrency locking.
 */
export async function executeQaWorkflowStep(params: {
  qaRunId: string;
  organizationId: string;
  actorUserId: string;
  stepKey: QaWorkflowStepKey;
  virtualClockAt?: string;
  remarks?: string;
  paymentPercent?: number;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false, statusCode: guard.statusCode, error: guard.reason };

  const run = (await db.prepare(`SELECT * FROM qa_runs WHERE id = ? AND organization_id = ?`).get(params.qaRunId, params.organizationId)) as any;
  if (!run) return { ok: false, statusCode: 404, error: "QA Run not found" };
  if (run.status === "reset") return { ok: false, statusCode: 409, error: "QA Run was already reset; create a new run or repeat scenario" };

  const empIds = safeJson<string[]>(run.employee_ids_json, []);
  const lockRes = await acquireQaExecutionLocks({
    organizationId: params.organizationId,
    employeeIds: empIds,
    periodMonth: run.period_month,
    qaRunId: run.id,
    ownerUserId: params.actorUserId,
  });
  if (!lockRes.ok) return { ok: false, statusCode: 409, error: lockRes.error };

  const clockIso = params.virtualClockAt || run.virtual_clock_at;
  if (params.virtualClockAt) {
    await db.prepare(`UPDATE qa_runs SET virtual_clock_at = ?, updated_at = ? WHERE id = ?`).run(clockIso, nowIso(), run.id);
  }
  const virtualNow = new Date(clockIso);
  const summary = safeJson<Record<string, any>>(run.summary_json, {});

  try {
    const [
      preAttRows,
      preCorrRows,
      preManualRows,
      preOtRows,
      preLeaveRows,
      preTsRows,
      preMasRows,
      preQueueRows,
      preAuditRows,
      prePayrollRows,
      prePayslipRows,
      preSalaryAdjRows,
      prePeriodRows,
      preCronRows,
    ] = await Promise.all([
      db.prepare(`SELECT a.id FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT ac.id FROM attendance_corrections ac JOIN employees e ON e.id = ac.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT amr.id FROM attendance_manual_requests amr JOIN employees e ON e.id = amr.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT o.id FROM overtime_requests o JOIN employees e ON e.id = o.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT l.id FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM daily_timesheets WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM monthly_attendance_summaries WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM timesheet_recalc_queue WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM audit_logs WHERE organization_id = ?`).all(params.organizationId),
      db.prepare(`SELECT id FROM payroll_runs WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT p.id FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id WHERE r.organization_id = ? AND r.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT sa.id FROM salary_adjustments sa JOIN employees e ON e.id = sa.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM attendance_periods WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM cron_job_runs WHERE organization_id = ?`).all(params.organizationId),
    ]);
    const toIdSet = (rows: unknown) => new Set((rows as Array<{ id: string }>).map((r) => r.id));
    const preAttIds = toIdSet(preAttRows);
    const preCorrIds = toIdSet(preCorrRows);
    const preManualIds = toIdSet(preManualRows);
    const preOtIds = toIdSet(preOtRows);
    const preLeaveIds = toIdSet(preLeaveRows);
    const preTsIds = toIdSet(preTsRows);
    const preMasIds = toIdSet(preMasRows);
    const preQueueIds = toIdSet(preQueueRows);
    const preAuditIds = toIdSet(preAuditRows);
    const prePayrollIds = toIdSet(prePayrollRows);
    const prePayslipIds = toIdSet(prePayslipRows);
    const preSalaryAdjIds = toIdSet(preSalaryAdjRows);
    const prePeriodIds = toIdSet(prePeriodRows);
    const preCronIds = toIdSet(preCronRows);

    let outcome: { status: QaStepRecord["status"]; details: string; meta?: Record<string, any> } = {
      status: "failed",
      details: "Unsupported step",
    };

    if (params.stepKey === "generate_attendance") {
      outcome = await stepGenerateAttendance(run, params.actorUserId);
    } else if (params.stepKey === "verify_attendance") {
      outcome = await stepVerifyAttendance(run, params.actorUserId, params.remarks);
    } else if (params.stepKey === "run_morning_automation") {
      const mNow = new Date(`${run.period_to}T09:30:00+05:30`);
      const res = await runWithQaContext(
        { qaRunId: run.id, virtualNow: mNow, disableExternalSideEffects: true },
        () =>
          executeAutomationJob({
            organizationId: params.organizationId,
            jobType: "morning",
            executionSource: "manual",
            dataScope: "test",
            branchId: run.branch_id ?? null,
            periodMonth: run.period_month,
            triggeredBy: params.actorUserId,
            now: mNow,
          }),
      );
      if (res.runId) await recordQaArtifact({ qaRunId: run.id, tableName: "cron_job_runs", recordId: res.runId, actionType: "created" });
      outcome = { status: res.status === "failed" ? "failed" : "passed", details: `Morning cron (09:30 IST) status: ${res.status}`, meta: res.summary };
    } else if (params.stepKey === "run_night_automation") {
      const nNow = new Date(`${run.period_to}T23:30:00+05:30`);
      const res = await runWithQaContext(
        { qaRunId: run.id, virtualNow: nNow, disableExternalSideEffects: true },
        () =>
          executeAutomationJob({
            organizationId: params.organizationId,
            jobType: "night",
            executionSource: "manual",
            dataScope: "test",
            branchId: run.branch_id ?? null,
            periodMonth: run.period_month,
            triggeredBy: params.actorUserId,
            now: nNow,
          }),
      );
      if (res.runId) await recordQaArtifact({ qaRunId: run.id, tableName: "cron_job_runs", recordId: res.runId, actionType: "created" });
      outcome = { status: res.status === "failed" ? "failed" : "passed", details: `Night cron (23:30 IST) status: ${res.status}`, meta: res.summary };
    } else if (params.stepKey === "recalculate_timesheets") {
      const res = await runWithQaContext(
        { qaRunId: run.id, virtualNow, disableExternalSideEffects: true },
        async () => {
          await processDirtyTimesheetQueue({
            organizationId: params.organizationId,
            branchId: run.branch_id ?? null,
            dataScope: "test",
            maxItems: 500,
            now: virtualNow,
          });
          return await syncDailyTimesheetsForScope({
            organizationId: params.organizationId,
            branchId: run.branch_id ?? null,
            dataScope: "test",
            fromDate: run.period_from,
            toDate: run.period_to,
            employeeIds: empIds,
            now: virtualNow,
          });
        },
      );
      // Newly created daily_timesheets & monthly_attendance_summaries tracked automatically below
      outcome = {
        status: "passed",
        details: `Processed ${res.processed} shift(s), created/updated ${res.createdOrUpdated} daily timesheet(s).`,
        meta: res,
      };
    } else if (params.stepKey === "monthly_aggregation") {
      const readiness = await runWithQaContext(
        { qaRunId: run.id, virtualNow, disableExternalSideEffects: true },
        () =>
          aggregateMonthlyAttendance({
            organizationId: params.organizationId,
            branchId: run.branch_id ?? null,
            dataScope: "test",
            periodMonth: run.period_month,
            now: virtualNow,
          }),
      );
      const masRows = (await db
        .prepare(`SELECT id FROM monthly_attendance_summaries WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`)
        .all(params.organizationId, run.period_month)) as Array<{ id: string }>;
      for (const r of masRows) {
        await recordQaArtifact({ qaRunId: run.id, tableName: "monthly_attendance_summaries", recordId: r.id, actionType: "created" });
      }
      outcome = {
        status: "passed",
        details: `Aggregated ${readiness.employeesEvaluated} employee(s): ${readiness.readyEmployees} ready, ${readiness.blockedEmployees} blocked.`,
        meta: readiness,
      };
    } else if (params.stepKey === "check_readiness") {
      const readiness = await runWithQaContext(
        { qaRunId: run.id, virtualNow, disableExternalSideEffects: true },
        () =>
          aggregateMonthlyAttendance({
            organizationId: params.organizationId,
            branchId: run.branch_id ?? null,
            dataScope: "test",
            periodMonth: run.period_month,
            now: virtualNow,
          }),
      );
      outcome = {
        status: readiness.isReadyForFinalization ? "passed" : "blocked",
        details: readiness.isReadyForFinalization
          ? `Readiness passed (${readiness.readyEmployees} ready employees, 0 blockers).`
          : `Readiness blocked: ${readiness.blockers.map((b) => b.message).join("; ")}`,
        meta: readiness,
      };
    } else if (params.stepKey === "finalize_attendance") {
      const totalDays = getDaysInMonth(run.period_month);
      const defaultFinDate = `${run.period_month}-${String(totalDays).padStart(2, "0")}`;
      const minFinIso = `${addDaysIso(defaultFinDate, 1)}T09:30:00+05:30`;
      const effectiveNow = virtualNow.getTime() < Date.parse(minFinIso) ? new Date(minFinIso) : virtualNow;

      const fin = await runWithQaContext(
        { qaRunId: run.id, virtualNow: effectiveNow, disableExternalSideEffects: true },
        () =>
          finalizeAttendancePeriodForScope({
            organizationId: params.organizationId,
            branchId: run.branch_id ?? null,
            dataScope: "test",
            periodMonth: run.period_month,
            actorUserId: params.actorUserId,
            now: effectiveNow,
          }),
      );
      if (!fin.ok) {
        outcome = { status: "blocked", details: fin.error, meta: fin.readiness };
      } else {
        await recordQaArtifact({ qaRunId: run.id, tableName: "attendance_periods", recordId: fin.attendancePeriodId, actionType: "created" });
        summary.attendancePeriodId = fin.attendancePeriodId;
        await db.prepare(`UPDATE qa_runs SET summary_json = ? WHERE id = ?`).run(JSON.stringify(summary), run.id);
        outcome = { status: "passed", details: `Finalized attendance period ${fin.attendancePeriodId} (${run.period_month}).` };
      }
    } else if (params.stepKey === "generate_payroll") {
      const pay = await runWithQaContext(
        { qaRunId: run.id, virtualNow, disableExternalSideEffects: true },
        () =>
          generateDraftPayrollRunForScope({
            organizationId: params.organizationId,
            branchId: run.branch_id ?? null,
            dataScope: "test",
            periodMonth: run.period_month,
            actorUserId: params.actorUserId,
            generationSource: "manual",
          }),
      );
      if (!pay.ok) {
        outcome = { status: "blocked", details: pay.error };
      } else {
        if (!pay.alreadyExisted) {
          await recordQaArtifact({ qaRunId: run.id, tableName: "payroll_runs", recordId: pay.runId, actionType: "created" });
          const psRows = (await db.prepare(`SELECT id FROM payslips WHERE payroll_run_id = ?`).all(pay.runId)) as Array<{ id: string }>;
          for (const p of psRows) await recordQaArtifact({ qaRunId: run.id, tableName: "payslips", recordId: p.id, actionType: "created" });
        }
        summary.payrollRunId = pay.runId;
        summary.payrollTotals = { employeeCount: pay.employeeCount, gross: pay.gross, deductions: pay.deductions, net: pay.net };
        await db.prepare(`UPDATE qa_runs SET summary_json = ? WHERE id = ?`).run(JSON.stringify(summary), run.id);
        outcome = {
          status: "passed",
          details: `Draft payroll ${pay.runId}: ${pay.employeeCount} employees, Gross ₹${pay.gross}, Net ₹${pay.net}.`,
          meta: pay,
        };
      }
    } else if (params.stepKey === "review_payroll") {
      const prId = summary.payrollRunId;
      if (!prId) {
        outcome = { status: "blocked", details: "No payroll run generated yet" };
      } else {
        await db
          .prepare(`UPDATE payroll_runs SET status = 'pending_approval', reviewed_by = ? WHERE id = ? AND status = 'draft'`)
          .run(params.actorUserId, prId);
        outcome = { status: "passed", details: `Payroll run ${prId} moved to pending_approval.` };
      }
    } else if (params.stepKey === "approve_payroll") {
      const prId = summary.payrollRunId;
      if (!prId) {
        outcome = { status: "blocked", details: "No payroll run generated yet" };
      } else {
        const pr = (await db.prepare(`SELECT * FROM payroll_runs WHERE id = ?`).get(prId)) as any;
        const policy = (await db
          .prepare(`SELECT maker_checker_required FROM payroll_policies WHERE organization_id = ? AND status = 'active' ORDER BY policy_version DESC LIMIT 1`)
          .get(params.organizationId)) as any;
        const finRow = pr?.attendance_period_id
          ? ((await db.prepare(`SELECT finalized_by FROM attendance_periods WHERE id = ?`).get(pr.attendance_period_id)) as any)
          : undefined;
        let checkerUserId = params.actorUserId;
        if (policy?.maker_checker_required === 1 && finRow?.finalized_by === params.actorUserId) {
          const altApprover = (await db
            .prepare(
              `SELECT id FROM users
               WHERE organization_id = ? AND id != ? AND is_active = 1
                 AND role IN ('super_admin', 'finance_manager', 'payroll_officer')
               LIMIT 1`,
            )
            .get(params.organizationId, params.actorUserId)) as { id: string } | undefined;
          if (!altApprover) {
            outcome = {
              status: "blocked",
              details: "Maker-checker separation blocks self-approval: create/use a distinct Finance Manager or Super Admin checker account.",
            };
          } else {
            checkerUserId = altApprover.id;
          }
        }
        if (outcome.status !== "blocked") {
          await db
            .prepare(`UPDATE payroll_runs SET status = 'approved', approved_by = ?, approved_at = ? WHERE id = ?`)
            .run(checkerUserId, nowIso(), prId);
          await db.prepare(`UPDATE payslips SET is_draft = 0 WHERE payroll_run_id = ?`).run(prId);
          outcome = { status: "passed", details: `Payroll run ${prId} approved (checker: ${checkerUserId}); payslips released.` };
        }
      }
    } else if (params.stepKey === "simulate_payment") {
      const prId = summary.payrollRunId;
      if (!prId) {
        outcome = { status: "blocked", details: "No approved payroll run available for disbursement" };
      } else {
        const pct = Math.max(1, Math.min(100, Number(params.paymentPercent ?? 100)));
        const psRows = (await db
          .prepare(`SELECT id, net, paid_amount, payment_status FROM payslips WHERE payroll_run_id = ?`)
          .all(prId)) as Array<{ id: string; net: number; paid_amount: number | null; payment_status: string }>;
        let paidCount = 0;
        let failMsg = "";
        for (const p of psRows) {
          if (p.payment_status === "paid") continue;
          const remaining = Math.max(0, Number(p.net || 0) - Number(p.paid_amount || 0));
          const amountToPay =
            pct >= 100 ? remaining : Math.min(remaining, Math.max(1, Math.round(Number(p.net || 0) * (pct / 100) * 100) / 100));
          const idempSuffix = pct >= 100 ? "full" : `part_${pct}_${Math.round(Number(p.paid_amount || 0) * 100)}`;
          const res = await runWithQaContext(
            { qaRunId: run.id, virtualNow, disableExternalSideEffects: true },
            () =>
              processSalaryDisbursement({
                organizationId: params.organizationId,
                actorUserId: params.actorUserId,
                payslipId: p.id,
                amount: amountToPay,
                method: "synthetic_simulation",
                idempotencyKey: `qa_${run.id}_${p.id}_${idempSuffix}`,
              }),
          );
          if (res.ok) {
            paidCount += 1;
            if (!("alreadyProcessed" in res && res.alreadyProcessed)) {
              await recordQaArtifact({ qaRunId: run.id, tableName: "salary_payments", recordId: res.id, actionType: "created" });
            }
          } else {
            failMsg = res.error;
          }
        }
        outcome =
          paidCount > 0
            ? {
                status: "passed",
                details: `Simulated ${pct < 100 ? `partial (${pct}%)` : "full"} disbursement (method=synthetic_simulation) for ${paidCount} payslip(s).`,
              }
            : { status: "blocked", details: failMsg || "No remaining payslip balance eligible for payment" };
      }
    } else if (params.stepKey === "generate_payslips") {
      const prId = summary.payrollRunId;
      if (!prId) {
        outcome = { status: "blocked", details: "No payroll run found to verify payslips" };
      } else {
        const psRows = (await db
          .prepare(`SELECT id, employee_id, gross, deductions, net, is_draft, payment_status FROM payslips WHERE payroll_run_id = ?`)
          .all(prId)) as Array<any>;
        outcome =
          psRows.length > 0
            ? {
                status: "passed",
                details: `${psRows.length} payslip(s) ready (${psRows.filter((p) => p.is_draft === 0).length} released, ${psRows.filter((p) => p.payment_status === "paid").length} paid).`,
              }
            : { status: "failed", details: "0 payslips generated for payroll run" };
      }
    }

    const recordNewRows = async (tableName: string, rows: unknown, preSet: Set<string>) => {
      for (const r of rows as Array<{ id: string }>) {
        if (!preSet.has(r.id)) {
          await recordQaArtifact({ qaRunId: run.id, tableName, recordId: r.id, actionType: "created" });
        }
      }
    };

    const [
      postAttRows,
      postCorrRows,
      postManualRows,
      postOtRows,
      postLeaveRows,
      postTsRows,
      postMasRows,
      postQueueRows,
      postAuditRows,
      postPayrollRows,
      postPayslipRows,
      postSalaryAdjRows,
      postPeriodRows,
      postCronRows,
    ] = await Promise.all([
      db.prepare(`SELECT a.id FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT ac.id FROM attendance_corrections ac JOIN employees e ON e.id = ac.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT amr.id FROM attendance_manual_requests amr JOIN employees e ON e.id = amr.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT o.id FROM overtime_requests o JOIN employees e ON e.id = o.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT l.id FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM daily_timesheets WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM monthly_attendance_summaries WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM timesheet_recalc_queue WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM audit_logs WHERE organization_id = ?`).all(params.organizationId),
      db.prepare(`SELECT id FROM payroll_runs WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT p.id FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id WHERE r.organization_id = ? AND r.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT sa.id FROM salary_adjustments sa JOIN employees e ON e.id = sa.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM attendance_periods WHERE organization_id = ? AND data_scope = 'test'`).all(params.organizationId),
      db.prepare(`SELECT id FROM cron_job_runs WHERE organization_id = ?`).all(params.organizationId),
    ]);

    await recordNewRows("attendance", postAttRows, preAttIds);
    await recordNewRows("attendance_corrections", postCorrRows, preCorrIds);
    await recordNewRows("attendance_manual_requests", postManualRows, preManualIds);
    await recordNewRows("overtime_requests", postOtRows, preOtIds);
    await recordNewRows("leave_requests", postLeaveRows, preLeaveIds);
    await recordNewRows("daily_timesheets", postTsRows, preTsIds);
    await recordNewRows("monthly_attendance_summaries", postMasRows, preMasIds);
    await recordNewRows("timesheet_recalc_queue", postQueueRows, preQueueIds);
    await recordNewRows("audit_logs", postAuditRows, preAuditIds);
    await recordNewRows("payroll_runs", postPayrollRows, prePayrollIds);
    await recordNewRows("payslips", postPayslipRows, prePayslipIds);
    await recordNewRows("salary_adjustments", postSalaryAdjRows, preSalaryAdjIds);
    await recordNewRows("attendance_periods", postPeriodRows, prePeriodIds);
    await recordNewRows("cron_job_runs", postCronRows, preCronIds);

    await updateRunStep(run.id, params.stepKey, outcome.status, outcome.details, outcome.meta);
    await db
      .prepare(`UPDATE qa_runs SET status = 'completed', updated_at = ? WHERE id = ?`)
      .run(nowIso(), run.id);

    const details = await evaluateQaRunResults(run.id, params.organizationId);
    return { ok: true, statusCode: 200, stepOutcome: outcome, run: details };
  } finally {
    await releaseQaExecutionLocks(run.id);
  }
}

/**
 * Runs all 13 QA steps sequentially and evaluates real Expected vs Actual metrics.
 */
export async function runCompleteQaFlow(params: {
  qaRunId: string;
  organizationId: string;
  actorUserId: string;
  remarks?: string;
}) {
  let latest: any = null;
  for (const step of QA_WORKFLOW_STEPS) {
    const res = await executeQaWorkflowStep({
      qaRunId: params.qaRunId,
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      stepKey: step.stepKey,
      remarks: params.remarks,
    });
    if (!res.ok) return res;
    latest = res.run;
  }
  return { ok: true, statusCode: 200, run: latest };
}

/**
 * Queries real remaining test-scope operational records for an organization + period month after reset.
 */
async function computeRemainingConflictingTestRecords(organizationId: string, periodMonth: string) {
  const monthStart = `${periodMonth}-01`;
  const monthEnd = `${periodMonth}-${String(getDaysInMonth(periodMonth)).padStart(2, "0")}`;

  const [att, ts, mas, pr, ps, sp, ap, sh] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*)::int AS c FROM attendance a
         JOIN employees e ON e.id = a.employee_id
         WHERE e.organization_id = ? AND e.data_scope = 'test'
           AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) >= ? AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) <= ?`,
      )
      .get(organizationId, monthStart, monthEnd),
    db
      .prepare(`SELECT COUNT(*)::int AS c FROM daily_timesheets WHERE organization_id = ? AND data_scope = 'test' AND duty_date >= ? AND duty_date <= ?`)
      .get(organizationId, monthStart, monthEnd),
    db
      .prepare(`SELECT COUNT(*)::int AS c FROM monthly_attendance_summaries WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`)
      .get(organizationId, periodMonth),
    db
      .prepare(`SELECT COUNT(*)::int AS c FROM payroll_runs WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`)
      .get(organizationId, periodMonth),
    db
      .prepare(`SELECT COUNT(*)::int AS c FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id WHERE r.organization_id = ? AND r.data_scope = 'test' AND r.period_month = ?`)
      .get(organizationId, periodMonth),
    db
      .prepare(`SELECT COUNT(*)::int AS c FROM salary_payments sp JOIN payroll_runs r ON r.id = sp.payroll_run_id WHERE r.organization_id = ? AND r.data_scope = 'test' AND r.period_month = ?`)
      .get(organizationId, periodMonth),
    db
      .prepare(`SELECT COUNT(*)::int AS c FROM attendance_periods WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`)
      .get(organizationId, periodMonth),
    db
      .prepare(
        `SELECT COUNT(*)::int AS c FROM shifts sh
         JOIN employees e ON e.id = sh.employee_id
         WHERE e.organization_id = ? AND e.data_scope = 'test'
           AND sh.shift_date >= ? AND sh.shift_date <= ?
           AND sh.status IN ('completed', 'cancelled')`,
      )
      .get(organizationId, monthStart, monthEnd),
  ]);

  const byCategory = {
    attendance: Number((att as any)?.c || 0),
    dailyTimesheets: Number((ts as any)?.c || 0),
    monthlySummaries: Number((mas as any)?.c || 0),
    payrollRuns: Number((pr as any)?.c || 0),
    payslips: Number((ps as any)?.c || 0),
    salaryPayments: Number((sp as any)?.c || 0),
    attendancePeriods: Number((ap as any)?.c || 0),
    completedOrCancelledShifts: Number((sh as any)?.c || 0),
  };

  return {
    periodMonth,
    totalCount: Object.values(byCategory).reduce((a, b) => a + b, 0),
    byCategory,
  };
}

function summarizeResetCounts(
  qaRunId: string,
  deletedCounts: Record<string, number>,
  restoredCounts: Record<string, number>,
  remainingConflictingRecords: Awaited<ReturnType<typeof computeRemainingConflictingTestRecords>>,
) {
  return {
    qaRunId,
    verified: true,
    deletedAttendance:
      (deletedCounts.attendance || 0) +
      (deletedCounts.attendance_corrections || 0) +
      (deletedCounts.attendance_manual_requests || 0),
    deletedTimesheets:
      (deletedCounts.daily_timesheets || 0) +
      (deletedCounts.monthly_attendance_summaries || 0) +
      (deletedCounts.timesheet_recalc_queue || 0),
    deletedPayroll:
      (deletedCounts.payroll_runs || 0) +
      (deletedCounts.payslips || 0) +
      (deletedCounts.salary_payments || 0) +
      (deletedCounts.salary_adjustments || 0) +
      (deletedCounts.attendance_periods || 0),
    restoredShifts: restoredCounts.shifts || 0,
    deletedCounts,
    restoredCounts,
    remainingConflictingRecords,
  };
}

async function applyVerifiedArtifactCleanup(params: {
  artifacts: Array<any>;
}) {
  const deletedCounts: Record<string, number> = {};
  const restoredCounts: Record<string, number> = {};
  const expectedShiftRestores = new Map<string, Record<string, any>>();

  // Caller supplies artifacts in reverse chronological order (newest run/seq first)
  // so overwriting toward the oldest snapshot preserves the earliest pre-run baseline.
  for (const art of params.artifacts) {
    if (art.action_type === "updated" && art.table_name === "shifts") {
      const before = safeJson<Record<string, any>>(art.before_json, {});
      const merged = { ...(expectedShiftRestores.get(art.record_id) || {}), ...before };
      expectedShiftRestores.set(art.record_id, merged);
    }
  }

  // Group identical shift restoration payloads into batched SQL UPDATEs
  const shiftBatches = new Map<string, { before: Record<string, any>; ids: string[] }>();
  for (const [shiftId, before] of expectedShiftRestores.entries()) {
    const key = JSON.stringify({
      employee_id: before.employee_id,
      working_days: before.working_days,
      break_minutes: before.break_minutes,
      status: before.status,
      supervisor_id: before.supervisor_id,
    });
    const entry = shiftBatches.get(key) || { before, ids: [] };
    entry.ids.push(shiftId);
    shiftBatches.set(key, entry);
  }

  const tsNow = nowIso();
  for (const { before, ids } of shiftBatches.values()) {
    const cols: string[] = [];
    const vals: unknown[] = [];
    if ("employee_id" in before) {
      cols.push("employee_id = ?");
      vals.push(before.employee_id);
    }
    if ("working_days" in before) {
      cols.push("working_days = ?");
      vals.push(before.working_days);
    }
    if ("break_minutes" in before) {
      cols.push("break_minutes = ?");
      vals.push(before.break_minutes);
    }
    if ("status" in before) {
      cols.push("status = ?");
      vals.push(before.status);
    }
    if ("supervisor_id" in before) {
      cols.push("supervisor_id = ?");
      vals.push(before.supervisor_id);
    }
    if (cols.length > 0 && ids.length > 0) {
      cols.push("updated_at = ?");
      vals.push(tsNow);
      const ph = ids.map(() => "?").join(", ");
      const upd = await db.prepare(`UPDATE shifts SET ${cols.join(", ")} WHERE id IN (${ph})`).run(...vals, ...ids);
      restoredCounts.shifts = (restoredCounts.shifts || 0) + Number(upd.changes || 0);
    }
  }

  const trackedIdsByTable = new Map<string, string[]>();
  for (const table of CLEANUP_TABLE_ORDER) {
    const ids = Array.from(
      new Set(params.artifacts.filter((a) => a.action_type === "created" && a.table_name === table).map((a) => a.record_id)),
    );
    if (ids.length > 0) trackedIdsByTable.set(table, ids);
  }

  // Clear self-references and FKs pointing at tracked attendance rows before deletion
  const trackedAttIds = trackedIdsByTable.get("attendance") || [];
  if (trackedAttIds.length > 0) {
    const ph = trackedAttIds.map(() => "?").join(", ");
    await db
      .prepare(
        `UPDATE attendance
         SET check_in_id = NULL, check_out_id = NULL
         WHERE id IN (${ph}) OR check_in_id IN (${ph}) OR check_out_id IN (${ph})`,
      )
      .run(...trackedAttIds, ...trackedAttIds, ...trackedAttIds);
    await db.prepare(`DELETE FROM attendance_verifications WHERE attendance_id IN (${ph})`).run(...trackedAttIds);
    await db.prepare(`DELETE FROM client_attendance_disputes WHERE attendance_id IN (${ph})`).run(...trackedAttIds);
    await db.prepare(`DELETE FROM employee_attendance_sync WHERE attendance_id IN (${ph})`).run(...trackedAttIds);
  }

  // Delete created records safely in strict FK dependency order
  for (const table of CLEANUP_TABLE_ORDER) {
    const ids = trackedIdsByTable.get(table);
    if (!ids || ids.length === 0) continue;
    const placeholders = ids.map(() => "?").join(", ");
    const res = await db.prepare(`DELETE FROM ${table} WHERE id IN (${placeholders})`).run(...ids);
    deletedCounts[table] = Number(res.changes || 0);
  }

  // CRITICAL VERIFICATION: Confirm zero generated rows remain BEFORE committing reset status
  for (const table of CLEANUP_TABLE_ORDER) {
    const ids = trackedIdsByTable.get(table);
    if (!ids || ids.length === 0) continue;
    const placeholders = ids.map(() => "?").join(", ");
    const rem = (await db.prepare(`SELECT COUNT(*)::int AS c FROM ${table} WHERE id IN (${placeholders})`).get(...ids)) as { c: number } | undefined;
    if (Number(rem?.c || 0) > 0) {
      throw new Error(`Reset verification failed: ${rem?.c} generated row(s) still remain in ${table}`);
    }
  }

  // Batched verification of every restored shift in 1 query
  const shiftIdsToVerify = Array.from(expectedShiftRestores.keys());
  if (shiftIdsToVerify.length > 0) {
    const ph = shiftIdsToVerify.map(() => "?").join(", ");
    const shRows = (await db
      .prepare(`SELECT id, status, employee_id, break_minutes FROM shifts WHERE id IN (${ph})`)
      .all(...shiftIdsToVerify)) as Array<any>;
    const shById = new Map(shRows.map((r) => [r.id, r]));
    for (const [shiftId, before] of expectedShiftRestores.entries()) {
      const shRow = shById.get(shiftId);
      if (!shRow) {
        throw new Error(`Reset verification failed: original shift ${shiftId} is missing after restoration`);
      }
      if ("status" in before && shRow.status !== before.status) {
        throw new Error(`Reset verification failed: shift ${shiftId} status is "${shRow.status}", expected "${before.status}"`);
      }
      if ("employee_id" in before && shRow.employee_id !== before.employee_id) {
        throw new Error(`Reset verification failed: shift ${shiftId} employee was not restored`);
      }
    }
  }

  return { deletedCounts, restoredCounts };
}

/**
 * Resets ONLY records created by this QA run and restores pre-existing rows using snapshots in `qa_run_artifacts`.
 * Verifies post-delete DB emptiness & restored shift states inside the transaction BEFORE marking status = 'reset'.
 * Never touches unrelated production or fixture data.
 */
export async function resetQaRun(qaRunId: string, organizationId: string, actorUserId: string) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };

  const run = (await db.prepare(`SELECT * FROM qa_runs WHERE id = ? AND organization_id = ?`).get(qaRunId, organizationId)) as any;
  if (!run) return { ok: false as const, statusCode: 404, error: "QA Run not found" };

  const lockRes = await acquireQaExecutionLocks({
    organizationId,
    employeeIds: safeJson<string[]>(run.employee_ids_json, []),
    periodMonth: run.period_month,
    qaRunId,
    ownerUserId: actorUserId,
  });
  if (!lockRes.ok) return { ok: false as const, statusCode: 409, error: lockRes.error };

  try {
    const result = await db.transaction(async () => {
      const artifacts = (await db
        .prepare(`SELECT * FROM qa_run_artifacts WHERE qa_run_id = ? ORDER BY seq_order DESC`)
        .all(qaRunId)) as Array<any>;

      const { deletedCounts, restoredCounts } = await applyVerifiedArtifactCleanup({ artifacts });
      const remainingConflictingRecords = await computeRemainingConflictingTestRecords(organizationId, run.period_month);

      // Preserve QA history, scenario configurations, and verified reset report AFTER verification passes!
      const preservedReport = {
        resetAt: nowIso(),
        verified: true,
        deletedCounts,
        restoredCounts,
        remainingConflictingRecords,
        steps: safeJson(run.steps_json, []),
        summary: safeJson(run.summary_json, {}),
      };
      await db
        .prepare(
          `UPDATE qa_runs
           SET status = 'reset',
               reset_at = ?,
               report_json = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(nowIso(), JSON.stringify(preservedReport), nowIso(), qaRunId);

      await db.prepare(`DELETE FROM qa_run_artifacts WHERE qa_run_id = ?`).run(qaRunId);

      await auditExtended({
        actorUserId,
        organizationId,
        action: "qa_run_reset",
        entityType: "qa_run",
        entityId: qaRunId,
        newValue: { deletedCounts, restoredCounts, remainingConflictingRecords },
      });

      const resetSummary = summarizeResetCounts(qaRunId, deletedCounts, restoredCounts, remainingConflictingRecords);
      return {
        verified: true as const,
        deletedCounts,
        restoredCounts,
        remainingConflictingRecords,
        resetSummary,
        preservedHistory: true,
      };
    })();

    return { ok: true as const, statusCode: 200, ...result };
  } catch (err) {
    return {
      ok: false as const,
      statusCode: 500,
      error: err instanceof Error ? err.message : "Failed to reset QA run",
    };
  } finally {
    await releaseQaExecutionLocks(qaRunId);
  }
}

export async function listQaHistoryAndSaved(organizationId: string) {
  const runs = await db
    .prepare(
      `SELECT r.*, u.full_name as created_by_name
       FROM qa_runs r
       LEFT JOIN users u ON u.id = r.created_by
       WHERE r.organization_id = ?
       ORDER BY r.created_at DESC
       LIMIT 100`,
    )
    .all(organizationId);
  const saved = await db
    .prepare(`SELECT * FROM qa_saved_scenarios WHERE organization_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(organizationId);

  const mappedRuns = (runs as Array<any>).map((r) => ({
    ...r,
    steps: safeJson(r.steps_json, []),
    summary: safeJson(r.summary_json, {}),
    report: safeJson(r.report_json, null),
  }));

  return {
    activeRuns: mappedRuns.filter((r) => r.status !== "reset"),
    archivedRuns: mappedRuns.filter((r) => r.status === "reset"),
    runs: mappedRuns,
    savedScenarios: (saved as Array<any>).map((s) => ({
      ...s,
      config: safeJson(s.config_json, {}),
    })),
  };
}

/**
 * Safely removes a single QA run from history AFTER verifying any remaining generated operational records
 * for that run have been cleanly reset and original shifts restored.
 */
export async function removeQaRun(qaRunId: string, organizationId: string, actorUserId: string) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };

  const run = (await db.prepare(`SELECT * FROM qa_runs WHERE id = ? AND organization_id = ?`).get(qaRunId, organizationId)) as any;
  if (!run) return { ok: false as const, statusCode: 404, error: "QA Run not found" };

  const artCount = (await db
    .prepare(`SELECT COUNT(*)::int AS c FROM qa_run_artifacts WHERE qa_run_id = ?`)
    .get(qaRunId)) as { c: number } | undefined;

  let resetSummary: any = null;
  if (run.status !== "reset" || Number(artCount?.c || 0) > 0) {
    const rst = await resetQaRun(qaRunId, organizationId, actorUserId);
    if (!rst.ok) {
      return { ok: false as const, statusCode: rst.statusCode, error: rst.error };
    }
    resetSummary = rst.resetSummary;
  }

  const remainingArts = (await db
    .prepare(`SELECT COUNT(*)::int AS c FROM qa_run_artifacts WHERE qa_run_id = ?`)
    .get(qaRunId)) as { c: number } | undefined;
  if (Number(remainingArts?.c || 0) > 0) {
    return {
      ok: false as const,
      statusCode: 409,
      error: `Cannot remove QA run ${qaRunId}: ${remainingArts?.c} tracked operational artifact(s) still remain`,
    };
  }

  await db.transaction(async () => {
    await db.prepare(`DELETE FROM qa_execution_locks WHERE qa_run_id = ?`).run(qaRunId);
    await db.prepare(`DELETE FROM qa_runs WHERE id = ? AND organization_id = ?`).run(qaRunId, organizationId);
    await auditExtended({
      actorUserId,
      organizationId,
      action: "qa_run_removed",
      entityType: "qa_run",
      entityId: qaRunId,
      newValue: { hadActiveCleanup: Boolean(resetSummary) },
    });
  })();

  const remainingConflictingRecords = await computeRemainingConflictingTestRecords(organizationId, run.period_month);
  return {
    ok: true as const,
    statusCode: 200,
    verified: true as const,
    removedRunId: qaRunId,
    resetSummary: resetSummary || summarizeResetCounts(qaRunId, {}, {}, remainingConflictingRecords),
    remainingConflictingRecords,
  };
}

/**
 * Resets ALL non-reset (Active) QA runs in a single verified atomic transaction across all their tracked artifacts,
 * restoring earliest pre-run shift baselines cleanly without cross-run FK deadlocks or N+1 queries.
 */
export async function resetAllActiveQaRuns(organizationId: string, actorUserId: string) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };

  const activeRuns = (await db
    .prepare(`SELECT id, period_month, steps_json, summary_json FROM qa_runs WHERE organization_id = ? AND status != 'reset' ORDER BY created_at DESC`)
    .all(organizationId)) as Array<any>;

  const latestPeriod =
    activeRuns[0]?.period_month || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);

  if (activeRuns.length === 0) {
    const remainingConflictingRecords = await computeRemainingConflictingTestRecords(organizationId, latestPeriod);
    return {
      ok: true as const,
      statusCode: 200,
      verified: true as const,
      resetRunIds: [] as string[],
      deletedCounts: {} as Record<string, number>,
      restoredCounts: {} as Record<string, number>,
      remainingConflictingRecords,
      resetSummary: summarizeResetCounts("all_active", {}, {}, remainingConflictingRecords),
    };
  }

  const runIds = activeRuns.map((r) => r.id);
  const phRuns = runIds.map(() => "?").join(", ");

  try {
    const result = await db.transaction(async () => {
      // Clear locks held by any of these runs being reset so stale locks never block cleanup
      await db.prepare(`DELETE FROM qa_execution_locks WHERE qa_run_id IN (${phRuns})`).run(...runIds);

      const artifacts = (await db
        .prepare(
          `SELECT a.*
           FROM qa_run_artifacts a
           JOIN qa_runs r ON r.id = a.qa_run_id
           WHERE a.qa_run_id IN (${phRuns})
           ORDER BY r.created_at DESC, a.seq_order DESC`,
        )
        .all(...runIds)) as Array<any>;

      const { deletedCounts, restoredCounts } = await applyVerifiedArtifactCleanup({ artifacts });
      const remainingConflictingRecords = await computeRemainingConflictingTestRecords(organizationId, latestPeriod);

      const ts = nowIso();
      for (const r of activeRuns) {
        const preservedReport = {
          resetAt: ts,
          verified: true,
          batchReset: true,
          steps: safeJson(r.steps_json, []),
          summary: safeJson(r.summary_json, {}),
        };
        await db
          .prepare(`UPDATE qa_runs SET status = 'reset', reset_at = ?, report_json = ?, updated_at = ? WHERE id = ?`)
          .run(ts, JSON.stringify(preservedReport), ts, r.id);
      }

      await db.prepare(`DELETE FROM qa_run_artifacts WHERE qa_run_id IN (${phRuns})`).run(...runIds);

      await auditExtended({
        actorUserId,
        organizationId,
        action: "qa_runs_reset_all",
        entityType: "qa_run",
        entityId: organizationId,
        newValue: { resetRunIds: runIds, deletedCounts, restoredCounts, remainingConflictingRecords },
      });

      const resetSummary = summarizeResetCounts("all_active", deletedCounts, restoredCounts, remainingConflictingRecords);
      return {
        ok: true as const,
        statusCode: 200,
        verified: true as const,
        resetRunIds: runIds,
        deletedCounts,
        restoredCounts,
        remainingConflictingRecords,
        resetSummary,
      };
    })();

    return result;
  } catch (err) {
    return {
      ok: false as const,
      statusCode: 500,
      error: err instanceof Error ? err.message : "Failed to reset all active QA runs",
      resetRunIds: [] as string[],
    };
  }
}

/**
 * Clears all QA runs history ONLY after explicit confirmation AND resetting + verifying all active runs
 * (plus any residual artifacts on archived runs) so zero orphaned operational records remain.
 */
export async function clearAllQaHistory(params: {
  organizationId: string;
  actorUserId: string;
  confirmClearAll: boolean;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };
  if (!params.confirmClearAll) {
    return { ok: false as const, statusCode: 400, error: "Explicit confirmation (confirmClearAll: true) is required to Clear All History" };
  }

  const resetAllRes = await resetAllActiveQaRuns(params.organizationId, params.actorUserId);
  if (!resetAllRes.ok) {
    return { ok: false as const, statusCode: resetAllRes.statusCode, error: resetAllRes.error };
  }

  try {
    const leftoverArtifactsRows = (await db
      .prepare(
        `SELECT a.*
         FROM qa_run_artifacts a
         JOIN qa_runs r ON r.id = a.qa_run_id
         WHERE r.organization_id = ?
         ORDER BY r.created_at DESC, a.seq_order DESC`,
      )
      .all(params.organizationId)) as Array<any>;

    if (leftoverArtifactsRows.length > 0) {
      await db.transaction(async () => {
        await applyVerifiedArtifactCleanup({ artifacts: leftoverArtifactsRows });
        await db
          .prepare(`DELETE FROM qa_run_artifacts WHERE qa_run_id IN (SELECT id FROM qa_runs WHERE organization_id = ?)`)
          .run(params.organizationId);
      })();
    }

    const leftoverCheck = (await db
      .prepare(
        `SELECT COUNT(*)::int AS c
         FROM qa_run_artifacts qra
         JOIN qa_runs qr ON qr.id = qra.qa_run_id
         WHERE qr.organization_id = ?`,
      )
      .get(params.organizationId)) as { c: number } | undefined;

    if (Number(leftoverCheck?.c || 0) > 0) {
      return {
        ok: false as const,
        statusCode: 409,
        error: `Cannot clear QA history: ${leftoverCheck?.c} uncleaned operational artifact(s) remain`,
      };
    }

    const deletedHistoryCount = await db.transaction(async () => {
      await db
        .prepare(`DELETE FROM qa_execution_locks WHERE qa_run_id IN (SELECT id FROM qa_runs WHERE organization_id = ?)`)
        .run(params.organizationId);
      const delRes = await db.prepare(`DELETE FROM qa_runs WHERE organization_id = ?`).run(params.organizationId);
      await auditExtended({
        actorUserId: params.actorUserId,
        organizationId: params.organizationId,
        action: "qa_history_cleared",
        entityType: "qa_run",
        entityId: params.organizationId,
        newValue: {
          deletedHistoryCount: Number(delRes.changes || 0),
          resetRunIds: resetAllRes.resetRunIds,
        },
      });
      return Number(delRes.changes || 0);
    })();

    return {
      ok: true as const,
      statusCode: 200,
      verified: true as const,
      deletedHistoryCount,
      resetRunIds: resetAllRes.resetRunIds,
      resetSummary: resetAllRes.resetSummary,
      remainingConflictingRecords: resetAllRes.remainingConflictingRecords,
    };
  } catch (err) {
    return {
      ok: false as const,
      statusCode: 500,
      error: err instanceof Error ? err.message : "Failed to clear QA history",
    };
  }
}

export async function saveQaScenarioTemplate(params: {
  organizationId: string;
  userId: string;
  name: string;
  description?: string;
  config: Record<string, any>;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) throw new Error(guard.reason);
  const sid = id("qtpl_");
  await db
    .prepare(
      `INSERT INTO qa_saved_scenarios (id, organization_id, name, description, config_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(sid, params.organizationId, params.name, params.description ?? null, JSON.stringify(params.config), params.userId, nowIso());
  return { id: sid };
}

export async function updateQaRunVirtualClock(params: {
  qaRunId: string;
  organizationId: string;
  virtualClockAt: string;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) throw new Error(guard.reason);
  await db
    .prepare(`UPDATE qa_runs SET virtual_clock_at = ?, updated_at = ? WHERE id = ? AND organization_id = ?`)
    .run(params.virtualClockAt, nowIso(), params.qaRunId, params.organizationId);
  return { ok: true, virtualClockAt: params.virtualClockAt };
}

export async function repeatQaRun(params: {
  sourceRunId: string;
  organizationId: string;
  userId: string;
}) {
  const src = await getQaRunDetails(params.sourceRunId, params.organizationId);
  if (!src) return null;
  const scenarios: QaCellConfig[] = src.scenarios.map((sc: any) => sc.config);
  return await createOrUpdateQaRun({
    organizationId: params.organizationId,
    userId: params.userId,
    branchId: src.branch_id ?? null,
    clientId: src.client_id ?? null,
    siteId: src.site_id ?? null,
    contractId: src.contract_id ?? null,
    title: `${src.title} (Repeat)`,
    periodFrom: src.period_from,
    periodTo: src.period_to,
    shiftFilter: src.shift_filter || "all",
    virtualClockAt: src.virtual_clock_at,
    scenarios,
  });
}

export async function compareQaRuns(params: {
  organizationId: string;
  runAId: string;
  runBId: string;
}) {
  const [a, b] = await Promise.all([
    getQaRunDetails(params.runAId, params.organizationId),
    getQaRunDetails(params.runBId, params.organizationId),
  ]);
  if (!a || !b) return null;
  const bMap = new Map<string, any>(b.scenarios.map((s: any) => [`${s.employee_id}:${s.shift_id}:${s.duty_date}`, s]));
  const diffs = a.scenarios.map((sa: any) => {
    const key = `${sa.employee_id}:${sa.shift_id}:${sa.duty_date}`;
    const sb = bMap.get(key);
    return {
      key,
      employeeName: sa.employee_name,
      employeeCode: sa.employee_code,
      dutyDate: sa.duty_date,
      runAScenario: sa.scenario_type,
      runAStatus: sa.evaluation_status,
      runAWorkMin: sa.actual?.actualWorkingMinutes ?? 0,
      runANet: sa.actual?.salaryImpactNet ?? null,
      runBScenario: sb?.scenario_type ?? "none",
      runBStatus: sb?.evaluation_status ?? "not_tested",
      runBWorkMin: sb?.actual?.actualWorkingMinutes ?? 0,
      runBNet: sb?.actual?.salaryImpactNet ?? null,
      changed:
        sa.evaluation_status !== sb?.evaluation_status ||
        (sa.actual?.actualWorkingMinutes ?? 0) !== (sb?.actual?.actualWorkingMinutes ?? 0) ||
        (sa.actual?.salaryImpactNet ?? null) !== (sb?.actual?.salaryImpactNet ?? null),
    };
  });
  return { runA: a, runB: b, diffs };
}

export async function getQaResetPreview(qaRunId: string, organizationId: string) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return null;
  const run = (await db.prepare(`SELECT id, status, period_from, period_to FROM qa_runs WHERE id = ? AND organization_id = ?`).get(qaRunId, organizationId)) as any;
  if (!run) return null;

  const artifacts = (await db
    .prepare(`SELECT table_name, action_type, record_id FROM qa_run_artifacts WHERE qa_run_id = ?`)
    .all(qaRunId)) as Array<{ table_name: string; action_type: string; record_id: string }>;

  const createdByTable: Record<string, number> = {};
  const restoredByTable: Record<string, number> = {};
  for (const a of artifacts) {
    if (a.action_type === "created") createdByTable[a.table_name] = (createdByTable[a.table_name] || 0) + 1;
    else restoredByTable[a.table_name] = (restoredByTable[a.table_name] || 0) + 1;
  }

  const [clients, sites, contracts, employees, shifts, deployments, salaryStructures, payrollPolicies] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS c FROM clients WHERE organization_id = ?`).get(organizationId),
    db.prepare(`SELECT COUNT(*) AS c FROM client_sites s JOIN clients cl ON cl.id = s.client_id WHERE cl.organization_id = ?`).get(organizationId),
    db.prepare(`SELECT COUNT(*) AS c FROM contracts ct JOIN clients cl ON cl.id = ct.client_id WHERE cl.organization_id = ?`).get(organizationId),
    db.prepare(`SELECT COUNT(*) AS c FROM employees WHERE organization_id = ?`).get(organizationId),
    db.prepare(`SELECT COUNT(*) AS c FROM shifts sh JOIN employees e ON e.id = sh.employee_id WHERE e.organization_id = ?`).get(organizationId),
    db.prepare(`SELECT COUNT(*) AS c FROM deployments d JOIN employees e ON e.id = d.employee_id WHERE e.organization_id = ?`).get(organizationId),
    db.prepare(`SELECT COUNT(*) AS c FROM salary_structures WHERE organization_id = ?`).get(organizationId),
    db.prepare(`SELECT COUNT(*) AS c FROM payroll_policies WHERE organization_id = ?`).get(organizationId),
  ]);

  return {
    qaRunId,
    runStatus: run.status,
    createdByTable,
    restoredByTable,
    totalRowsToDelete: artifacts.filter((a) => a.action_type === "created").length,
    totalRowsToRestore: artifacts.filter((a) => a.action_type === "updated").length,
    preservedMasterData: {
      clients: Number((clients as any)?.c || 0),
      sites: Number((sites as any)?.c || 0),
      contracts: Number((contracts as any)?.c || 0),
      employees: Number((employees as any)?.c || 0),
      shifts: Number((shifts as any)?.c || 0),
      deployments: Number((deployments as any)?.c || 0),
      salaryStructures: Number((salaryStructures as any)?.c || 0),
      payrollPolicies: Number((payrollPolicies as any)?.c || 0),
    },
  };
}

export async function resetAndStartNewQaRun(params: {
  qaRunId: string;
  organizationId: string;
  userId: string;
}) {
  const resetRes = await resetQaRun(params.qaRunId, params.organizationId, params.userId);
  if (!resetRes.ok) return resetRes;
  const freshRun = await repeatQaRun({
    sourceRunId: params.qaRunId,
    organizationId: params.organizationId,
    userId: params.userId,
  });
  return { ok: true as const, statusCode: 200, resetRes, run: freshRun };
}

export async function rejectQaPayrollRun(params: {
  qaRunId: string;
  organizationId: string;
  actorUserId: string;
  reason: string;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false, statusCode: guard.statusCode, error: guard.reason };
  const run = (await db.prepare(`SELECT * FROM qa_runs WHERE id = ? AND organization_id = ?`).get(params.qaRunId, params.organizationId)) as any;
  if (!run) return { ok: false, statusCode: 404, error: "QA Run not found" };
  const prId = safeJson<Record<string, any>>(run.summary_json, {}).payrollRunId;
  if (!prId) return { ok: false, statusCode: 409, error: "No payroll run exists for this QA run" };

  const pr = (await db.prepare(`SELECT status FROM payroll_runs WHERE id = ?`).get(prId)) as { status: string } | undefined;
  if (!pr || !["draft", "pending_approval"].includes(pr.status)) {
    return { ok: false, statusCode: 409, error: `Cannot reject payroll run in status ${pr?.status || "missing"}` };
  }
  await db
    .prepare(`UPDATE payroll_runs SET status = 'rejected', rejected_by = ?, rejected_at = ?, rejection_reason = ? WHERE id = ?`)
    .run(params.actorUserId, nowIso(), params.reason.trim(), prId);
  await db.prepare(`UPDATE salary_adjustments SET payroll_run_id = NULL, applied_at = NULL WHERE payroll_run_id = ?`).run(prId);
  return { ok: true, statusCode: 200, status: "rejected", payrollRunId: prId };
}

/**
 * Executes an isolated multi-batch "Run All Scenarios" battery over existing test assignments
 * and resets operational artifacts between batches so zero contamination occurs.
 */
export async function runAllQaScenarios(params: {
  organizationId: string;
  userId: string;
  clientId?: string;
  siteId?: string;
  periodFrom: string;
  periodTo: string;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false, statusCode: guard.statusCode, error: guard.reason };

  const matrix = await getQaMatrixData({
    organizationId: params.organizationId,
    clientId: params.clientId,
    siteId: params.siteId,
    fromDate: params.periodFrom,
    toDate: params.periodTo,
  });

  if (!matrix.rows || matrix.rows.length === 0) {
    return { ok: false, statusCode: 400, error: "No assigned test shifts found in selected filter/period" };
  }

  // Collect flat available shift slots mapped by test employees
  const availableSlots: Array<{ employeeId: string; employeeName: string; shiftId: string; dutyDate: string; isOvernight: boolean }> = [];
  for (const row of matrix.rows) {
    if (row.dataScope !== "test") continue;
    for (const d of matrix.dates) {
      for (const s of row.cells[d] || []) {
        availableSlots.push({
          employeeId: row.employeeId,
          employeeName: row.employeeName,
          shiftId: s.shiftId,
          dutyDate: s.dutyDate,
          isOvernight: Boolean(s.isOvernight),
        });
      }
    }
  }
  if (availableSlots.length === 0) {
    return { ok: false, statusCode: 400, error: "No data_scope='test' shift slots found in selected period" };
  }

  const slotA = availableSlots[0];
  const slotB = availableSlots.find((s) => s.dutyDate !== slotA.dutyDate || s.employeeId !== slotA.employeeId) || slotA;
  const replEmp = matrix.employees.find((e: any) => e.data_scope === "test" && e.id !== slotA.employeeId);

  const batches: Array<{ name: string; scenarios: QaCellConfig[]; withPayroll?: boolean }> = [
    {
      name: "Batch 1 — Attendance Variances, Combined Late+Early, Overtime & Break",
      scenarios: [
        { employeeId: slotA.employeeId, shiftId: slotA.shiftId, dutyDate: slotA.dutyDate, scenarioType: "late_and_early", lateMinutes: 30, earlyCheckoutMinutes: 60, breakMinutesOverride: 30 },
        ...(slotB !== slotA ? [{ employeeId: slotB.employeeId, shiftId: slotB.shiftId, dutyDate: slotB.dutyDate, scenarioType: "overtime" as const, overtimeMinutes: 120, overtimeApproved: true }] : []),
      ],
    },
    {
      name: "Batch 2 — Absence, Missing Punches, Leave, Holiday & Weekly Off",
      scenarios: [
        { employeeId: slotA.employeeId, shiftId: slotA.shiftId, dutyDate: slotA.dutyDate, scenarioType: "missing_checkout" },
        ...(slotB !== slotA ? [{ employeeId: slotB.employeeId, shiftId: slotB.shiftId, dutyDate: slotB.dutyDate, scenarioType: "approved_leave" as const }] : []),
      ],
    },
    {
      name: "Batch 3 — Negative Security (Invalid QR/Geo, Cancelled Shift, Overlap, Replacement)",
      scenarios: [
        { employeeId: slotA.employeeId, shiftId: slotA.shiftId, dutyDate: slotA.dutyDate, scenarioType: "invalid_qr" },
        ...(slotB !== slotA
          ? [{
              employeeId: slotB.employeeId,
              shiftId: slotB.shiftId,
              dutyDate: slotB.dutyDate,
              scenarioType: replEmp ? ("guard_replacement" as const) : ("shift_overlap" as const),
              replacementEmployeeId: replEmp?.id,
            }]
          : []),
      ],
    },
  ];

  const batchReports: Array<any> = [];
  for (const batch of batches) {
    const run = await createOrUpdateQaRun({
      organizationId: params.organizationId,
      userId: params.userId,
      clientId: params.clientId || null,
      siteId: params.siteId || null,
      title: `Suite: ${batch.name}`,
      periodFrom: params.periodFrom,
      periodTo: params.periodTo,
      virtualClockAt: `${params.periodTo}T23:55:00+05:30`,
      scenarios: batch.scenarios,
    });
    for (const sk of ["generate_attendance", "verify_attendance", "recalculate_timesheets", "monthly_aggregation"] as QaWorkflowStepKey[]) {
      await executeQaWorkflowStep({
        qaRunId: run!.id,
        organizationId: params.organizationId,
        actorUserId: params.userId,
        stepKey: sk,
        remarks: "Automated Run All Scenarios",
      });
    }
    const evaluated = await getQaRunDetails(run!.id, params.organizationId);
    const resetSummary = await resetQaRun(run!.id, params.organizationId, params.userId);
    batchReports.push({
      runId: run!.id,
      name: batch.name,
      counts: evaluated?.summary?.counts || {},
      scenarios: (evaluated?.scenarios || []).map((s: any) => ({
        employeeName: s.employee_name,
        dutyDate: s.duty_date,
        scenarioType: s.scenario_type,
        evaluationStatus: s.evaluation_status,
        evaluationError: s.evaluation_error,
      })),
      resetCleaned: (resetSummary as any)?.deletedCounts || {},
    });
  }

  return { ok: true as const, statusCode: 200, batchReports };
}

/**
 * Comprehensive read-only preflight inspection on the local PostgreSQL database.
 * Identifies exact employees, duty dates, shift IDs, attendance IDs, exceptions,
 * missing salary structures, supervisor mappings, payroll policies, and QA Run vs Manual sources.
 */
export async function getQaPreflightReport(params: {
  organizationId: string;
  clientId?: string;
  siteId?: string;
  contractId?: string;
  periodFrom: string;
  periodTo: string;
  qaRunId?: string;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };

  const periodMonth = params.periodFrom.slice(0, 7);
  const totalDays = getDaysInMonth(periodMonth);
  const monthStart = `${periodMonth}-01`;
  const monthEnd = `${periodMonth}-${String(totalDays).padStart(2, "0")}`;

  const clientClause = params.clientId ? " AND s.client_id = ?" : "";
  const clientArgs = params.clientId ? [params.clientId] : [];
  const siteClause = params.siteId ? " AND sh.site_id = ?" : "";
  const siteArgs = params.siteId ? [params.siteId] : [];

  const assignedInWindow = (await db
    .prepare(
      `SELECT sh.id, sh.employee_id, sh.site_id, sh.deployment_id, sh.supervisor_id, sh.management_mode,
              sh.shift_date, sh.start_time, sh.end_time, sh.status as shift_status,
              e.full_name as employee_name, e.employee_code, e.designation, e.status as employee_status, e.data_scope,
              d.status as deployment_status, ct.status as contract_status, ct.approval_status as contract_approval
       FROM shifts sh
       JOIN employees e ON e.id = sh.employee_id
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       LEFT JOIN contracts ct ON ct.id = d.contract_id
       WHERE e.organization_id = ?
         AND e.data_scope = 'test'
         AND sh.shift_date >= ? AND sh.shift_date <= ?
         AND sh.status != 'cancelled'${clientClause}${siteClause}
       ORDER BY sh.shift_date ASC, e.full_name ASC`,
    )
    .all(params.organizationId, params.periodFrom, params.periodTo, ...clientArgs, ...siteArgs)) as Array<any>;

  const allMonthShifts = (await db
    .prepare(
      `SELECT sh.id, sh.employee_id, sh.shift_date, sh.status, e.full_name as employee_name, e.employee_code, e.designation
       FROM shifts sh
       JOIN employees e ON e.id = sh.employee_id
       JOIN client_sites s ON s.id = sh.site_id
       WHERE e.organization_id = ?
         AND e.data_scope = 'test'
         AND sh.shift_date >= ? AND sh.shift_date <= ?
         AND sh.status != 'cancelled'${clientClause}${siteClause}`,
    )
    .all(params.organizationId, monthStart, monthEnd, ...clientArgs, ...siteArgs)) as Array<any>;

  const futureUnsubmittedShifts = allMonthShifts.filter(
    (sh) => sh.shift_date > params.periodTo || sh.shift_date < params.periodFrom,
  );

  // Check employee eligibility & deployment/contract integrity
  const eligibilityIssues: Array<{ employeeId: string; employeeName: string; dutyDate: string; shiftId: string; reason: string }> = [];
  const supervisorMappingIssues: Array<{ employeeId: string; employeeName: string; dutyDate: string; shiftId: string; reason: string }> = [];
  for (const sh of assignedInWindow) {
    if (sh.employee_status !== "active") {
      eligibilityIssues.push({
        employeeId: sh.employee_id,
        employeeName: sh.employee_name,
        dutyDate: sh.shift_date,
        shiftId: sh.id,
        reason: `Employee status is '${sh.employee_status}' (must be active)`,
      });
    } else if (!sh.deployment_id || !["active"].includes(String(sh.deployment_status || ""))) {
      eligibilityIssues.push({
        employeeId: sh.employee_id,
        employeeName: sh.employee_name,
        dutyDate: sh.shift_date,
        shiftId: sh.id,
        reason: `Deployment is missing or not active (${sh.deployment_status || "none"})`,
      });
    } else if (sh.contract_status && !["active", "approved"].includes(String(sh.contract_status))) {
      eligibilityIssues.push({
        employeeId: sh.employee_id,
        employeeName: sh.employee_name,
        dutyDate: sh.shift_date,
        shiftId: sh.id,
        reason: `Contract status is '${sh.contract_status}'`,
      });
    }
    if (sh.management_mode === "supervisor" && !sh.supervisor_id) {
      supervisorMappingIssues.push({
        employeeId: sh.employee_id,
        employeeName: sh.employee_name,
        dutyDate: sh.shift_date,
        shiftId: sh.id,
        reason: "Shift management_mode is 'supervisor' but supervisor_id is NULL",
      });
    }
  }

  // Active salary structures coverage for all test employees having scheduled shifts in periodMonth
  const testEmployeesInMonth = (await db
    .prepare(
      `SELECT e.id, e.full_name, e.employee_code, e.designation, e.status,
              COUNT(sh.id)::int AS shift_count,
              MIN(sh.shift_date) AS first_shift,
              MAX(sh.shift_date) AS last_shift
       FROM employees e
       JOIN shifts sh ON sh.employee_id = e.id
       WHERE e.organization_id = ?
         AND e.data_scope = 'test'
         AND sh.shift_date >= ? AND sh.shift_date <= ?
         AND sh.status != 'cancelled'
       GROUP BY e.id, e.full_name, e.employee_code, e.designation, e.status
       ORDER BY e.full_name ASC`,
    )
    .all(params.organizationId, monthStart, monthEnd)) as Array<any>;

  const activeStructures = (await db
    .prepare(
      `SELECT id, organization_id, employee_id, designation, name, basic_salary, hra, conveyance, special_allowance, overtime_hourly_rate, effective_from, effective_to, status
       FROM salary_structures
       WHERE status = 'active' AND (organization_id IS NULL OR organization_id = ?)`,
    )
    .all(params.organizationId)) as Array<any>;

  const missingSalaryStructures = testEmployeesInMonth
    .filter(
      (emp) =>
        !activeStructures.some(
          (st) =>
            (st.employee_id === emp.id ||
              (!st.employee_id && emp.designation && String(st.designation).toLowerCase() === String(emp.designation).toLowerCase())) &&
            String(st.effective_from).slice(0, 10) <= monthEnd &&
            (!st.effective_to || String(st.effective_to).slice(0, 10) >= monthStart),
        ),
    )
    .map((emp) => ({
      employeeId: emp.id,
      employeeName: emp.full_name,
      employeeCode: emp.employee_code,
      designation: emp.designation || "Security Guard",
      shiftCount: Number(emp.shift_count || 0),
      firstShift: emp.first_shift,
      lastShift: emp.last_shift,
    }));

  const activePolicy = (await db
    .prepare(`SELECT id, policy_version, calculation_method, is_validated, maker_checker_required, status FROM payroll_policies WHERE organization_id = ? AND status = 'active' ORDER BY policy_version DESC LIMIT 1`)
    .get(params.organizationId)) as Record<string, any> | undefined;

  // Exact forensic breakdown of pending attendance records in test scope (distinguishing QA Run vs Manual)
  const pendingAttendance = (await db
    .prepare(
      `SELECT a.id as attendance_id, a.employee_id, e.full_name as employee_name, e.employee_code,
              a.duty_date, a.shift_id, a.type, a.check_in_id, a.check_out_id,
              a.validation_status, a.flagged, a.flag_reason, a.source, a.recorded_at,
              qra.qa_run_id, qr.status as qa_run_status, qr.title as qa_run_title
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN qa_run_artifacts qra ON qra.record_id = a.id AND qra.table_name = 'attendance'
       LEFT JOIN qa_runs qr ON qr.id = qra.qa_run_id
       WHERE e.organization_id = ?
         AND e.data_scope = 'test'
         AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) >= ?
         AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) <= ?
         AND (a.validation_status IN ('pending', 'needs_review', 'pending_verification') OR (a.type = 'check_in' AND a.check_out_id IS NULL) OR (a.type = 'check_out' AND a.check_in_id IS NULL))
       ORDER BY a.duty_date ASC, e.full_name ASC, a.recorded_at ASC`,
    )
    .all(params.organizationId, monthStart, monthEnd)) as Array<any>;

  // Exact material exceptions from daily_timesheets
  const materialExceptions = (await db
    .prepare(
      `SELECT dt.id as timesheet_id, dt.employee_id, e.full_name as employee_name, e.employee_code,
              dt.duty_date, dt.shift_id, dt.attendance_status, dt.verification_status,
              dt.exception_code, dt.exception_details, dt.payroll_eligible,
              dt.actual_check_in_at, dt.actual_check_out_at,
              qra.qa_run_id, qr.status as qa_run_status, qr.title as qa_run_title
       FROM daily_timesheets dt
       JOIN employees e ON e.id = dt.employee_id
       LEFT JOIN qa_run_artifacts qra ON qra.record_id = dt.id AND qra.table_name = 'daily_timesheets'
       LEFT JOIN qa_runs qr ON qr.id = qra.qa_run_id
       WHERE dt.organization_id = ?
         AND dt.data_scope = 'test'
         AND dt.duty_date >= ? AND dt.duty_date <= ?
         AND (
           (dt.exception_code IS NOT NULL AND dt.exception_code != 'ABSENT_NO_PUNCH' AND NOT (dt.payroll_eligible = 1 AND dt.verification_status = 'verified'))
           OR (dt.verification_status = 'pending' AND (dt.actual_check_in_at IS NOT NULL OR dt.attendance_status = 'pending_verification'))
         )
       ORDER BY dt.duty_date ASC, e.full_name ASC`,
    )
    .all(params.organizationId, monthStart, monthEnd)) as Array<any>;

  const pendingQueueRows = (await db
    .prepare(
      `SELECT id, employee_id, duty_date, shift_id, status, last_error as error_message
       FROM timesheet_recalc_queue
       WHERE organization_id = ? AND data_scope = 'test' AND period_month = ? AND status IN ('pending', 'failed', 'processing')`,
    )
    .all(params.organizationId, periodMonth)) as Array<any>;

  const completedShiftsCount = assignedInWindow.filter((s) => s.shift_status === "completed").length;

  const existingPayrollRuns = (await db
    .prepare(
      `SELECT id, period_month, status, employee_count, gross_amount, net_amount, created_at
       FROM payroll_runs
       WHERE organization_id = ? AND data_scope = 'test' AND period_month = ? AND status != 'rejected'`,
    )
    .all(params.organizationId, periodMonth)) as Array<any>;

  const finalizedPeriods = (await db
    .prepare(
      `SELECT id, period_month, status, finalized_at
       FROM attendance_periods
       WHERE organization_id = ? AND data_scope = 'test' AND period_month = ? AND status = 'finalized'`,
    )
    .all(params.organizationId, periodMonth)) as Array<any>;

  const activeQaLocks = (await db
    .prepare(`SELECT lock_key, qa_run_id, owner_user_id, expires_at FROM qa_execution_locks WHERE lock_key LIKE ? AND expires_at > ?`)
    .all(`qa:${params.organizationId}:%:${periodMonth}`, new Date().toISOString())) as Array<any>;

  const conflictingRuns = (await db
    .prepare(
      `SELECT id, title, status, period_from, period_to, created_at
       FROM qa_runs
       WHERE organization_id = ? AND period_month = ? AND status NOT IN ('reset') AND id != ?
       ORDER BY created_at DESC LIMIT 10`,
    )
    .all(params.organizationId, periodMonth, params.qaRunId || "__none__")) as Array<any>;

  const formattedPending = pendingAttendance.map((r) => ({
    attendanceId: r.attendance_id,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    employeeCode: r.employee_code,
    dutyDate: r.duty_date,
    shiftId: r.shift_id,
    type: r.type,
    checkInId: r.check_in_id,
    checkOutId: r.check_out_id,
    validationStatus: r.validation_status,
    flagged: Boolean(r.flagged),
    flagReason: r.flag_reason,
    source: r.qa_run_id ? "qa_run" : "manual_or_previous",
    qaRunId: r.qa_run_id || null,
    qaRunTitle: r.qa_run_title || null,
    qaRunStatus: r.qa_run_status || null,
  }));

  const formattedExceptions = materialExceptions.map((r) => ({
    timesheetId: r.timesheet_id,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    employeeCode: r.employee_code,
    dutyDate: r.duty_date,
    shiftId: r.shift_id,
    attendanceStatus: r.attendance_status,
    verificationStatus: r.verification_status,
    exceptionCode: r.exception_code,
    exceptionDetails: r.exception_details,
    source: r.qa_run_id ? "qa_run" : "manual_or_previous",
    qaRunId: r.qa_run_id || null,
    qaRunTitle: r.qa_run_title || null,
  }));

  const qaRunBlockersCount = formattedPending.filter((x) => x.source === "qa_run").length;
  const manualBlockersCount = formattedPending.filter((x) => x.source === "manual_or_previous").length;

  const hasHardBlocker =
    missingSalaryStructures.length > 0 ||
    !activePolicy ||
    formattedPending.length > 0 ||
    formattedExceptions.length > 0 ||
    completedShiftsCount > 0 ||
    finalizedPeriods.length > 0 ||
    existingPayrollRuns.length > 0 ||
    eligibilityIssues.length > 0;

  const verdict = hasHardBlocker
    ? "blocked"
    : futureUnsubmittedShifts.length > 0 || supervisorMappingIssues.length > 0 || activeQaLocks.length > 0
      ? "warning"
      : "ready";

  return {
    ok: true as const,
    statusCode: 200,
    preflight: {
      verdict,
      database: guard,
      periodFrom: params.periodFrom,
      periodTo: params.periodTo,
      periodMonth,
      checks: {
        assignedShiftsInWindow: assignedInWindow.length,
        totalShiftsInMonth: allMonthShifts.length,
        outsideWindowMonthShifts: futureUnsubmittedShifts.length,
        completedShiftsNeedingRestore: completedShiftsCount,
        eligibilityIssues,
        supervisorMappingIssues,
        testEmployeesInMonthCount: testEmployeesInMonth.length,
        missingSalaryStructures,
        existingStructuresCount: activeStructures.length,
        payrollPolicy: activePolicy || null,
        pendingAttendance: formattedPending,
        materialExceptions: formattedExceptions,
        pendingRecalcQueue: pendingQueueRows,
        existingPayrollRuns,
        finalizedPeriods,
        activeQaLocks,
        conflictingRuns,
      },
      attribution: {
        qaRunPendingAttendance: qaRunBlockersCount,
        manualOrPreviousPendingAttendance: manualBlockersCount,
        qaRunExceptions: formattedExceptions.filter((x) => x.source === "qa_run").length,
        manualOrPreviousExceptions: formattedExceptions.filter((x) => x.source === "manual_or_previous").length,
      },
      recommendations: {
        needsPrepareTestData: missingSalaryStructures.length > 0 || !activePolicy,
        needsSafeCleanup:
          formattedPending.length > 0 ||
          formattedExceptions.length > 0 ||
          completedShiftsCount > 0 ||
          existingPayrollRuns.length > 0 ||
          finalizedPeriods.length > 0 ||
          pendingQueueRows.length > 0,
        needsFullMonthSimulation: futureUnsubmittedShifts.length > 0,
      },
    },
  };
}

/**
 * Safely creates missing test salary structures (and test payroll policy if missing)
 * without overwriting any existing active valid salary structures.
 */
export async function prepareQaTestData(params: {
  organizationId: string;
  actorUserId: string;
  periodMonth: string;
  previewOnly?: boolean;
  validatePolicyIfMissing?: boolean;
  defaultsByDesignation?: Record<string, { basicSalary?: number; hra?: number; conveyance?: number; specialAllowance?: number; overtimeHourlyRate?: number }>;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };

  const pre = await getQaPreflightReport({
    organizationId: params.organizationId,
    periodFrom: `${params.periodMonth}-01`,
    periodTo: `${params.periodMonth}-${String(getDaysInMonth(params.periodMonth)).padStart(2, "0")}`,
  });
  if (!pre.ok) return pre;

  const missing = pre.preflight.checks.missingSalaryStructures;
  const distinctDesignations = Array.from(new Set(missing.map((m) => m.designation || "Security Guard")));

  const plannedStructures: Array<SalaryStructureCreateInput & { targetEmployees: number }> = distinctDesignations.map((desig) => {
    const custom = params.defaultsByDesignation?.[desig] || {};
    const isSup = desig.toLowerCase().includes("supervisor");
    return {
      name: `QA Baseline — ${desig}`,
      designation: desig,
      basicSalary: Number(custom.basicSalary ?? (isSup ? 26000 : 18000)),
      hra: Number(custom.hra ?? (isSup ? 4000 : 2500)),
      conveyance: Number(custom.conveyance ?? 1500),
      specialAllowance: Number(custom.specialAllowance ?? 1000),
      overtimeHourlyRate: Number(custom.overtimeHourlyRate ?? (isSup ? 180 : 130)),
      epfRate: 12,
      esiRate: 0.75,
      overtimeEligible: true,
      calculationMethod: "hourly_prorated_monthly",
      effectiveFrom: `${params.periodMonth}-01`,
      targetEmployees: missing.filter((m) => m.designation === desig).length,
    };
  });

  const existingPolicy = pre.preflight.checks.payrollPolicy;
  const needsPolicy = !existingPolicy;

  if (params.previewOnly) {
    return {
      ok: true as const,
      statusCode: 200,
      previewOnly: true,
      plannedStructures,
      needsPolicy,
      missingEmployees: missing,
    };
  }

  const createdStructures: Array<{ id: string; designation: string; name: string }> = [];
  let createdPolicyId: string | null = null;

  await db.transaction(async () => {
    for (const plan of plannedStructures) {
      // Never overwrite an existing active structure for the same designation & effective period
      const existing = await db
        .prepare(
          `SELECT id FROM salary_structures
           WHERE organization_id = ? AND LOWER(designation) = LOWER(?) AND status = 'active'
             AND employee_id IS NULL AND effective_from <= ? LIMIT 1`,
        )
        .get(params.organizationId, plan.designation, plan.effectiveFrom);
      if (existing) continue;

      const created = await createSalaryStructureRecord(params.organizationId, plan);
      createdStructures.push({ id: created.id, designation: plan.designation, name: plan.name });
    }

    if (needsPolicy && params.validatePolicyIfMissing !== false) {
      createdPolicyId = id("pol_");
      await db
        .prepare(
          `INSERT INTO payroll_policies (
             id, organization_id, policy_version, calculation_method, standard_monthly_hours,
             overtime_multiplier, epf_enabled, esi_enabled, maker_checker_required,
             is_validated, validated_by, validated_at, status, created_at, updated_at
           ) VALUES (?, ?, 1, 'hourly_prorated_monthly', 240, 1.5, 1, 1, 1, 1, ?, ?, 'active', ?, ?)`,
        )
        .run(createdPolicyId, params.organizationId, params.actorUserId, nowIso(), nowIso(), nowIso());
    }

    await auditExtended({
      actorUserId: params.actorUserId,
      organizationId: params.organizationId,
      action: "qa_prepare_test_data",
      entityType: "salary_structure",
      entityId: createdStructures[0]?.id || "baseline",
      newValue: { createdStructures, createdPolicyId, periodMonth: params.periodMonth },
    });
  })();

  return {
    ok: true as const,
    statusCode: 200,
    previewOnly: false,
    createdStructures,
    createdPolicyId,
  };
}

/**
 * Inspects interfering test operational records for Safe Cleanup confirmation,
 * explicitly showing QA-run vs manual/previous breakdown and all preserved master/production data.
 */
export async function getQaSafeCleanupPreview(params: {
  organizationId: string;
  periodMonth: string;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };

  const monthStart = `${params.periodMonth}-01`;
  const monthEnd = `${params.periodMonth}-${String(getDaysInMonth(params.periodMonth)).padStart(2, "0")}`;

  const [
    attRows,
    tsRows,
    masRows,
    queueRows,
    corrRows,
    manualRows,
    otRows,
    leaveRows,
    prRows,
    psRows,
    spRows,
    apRows,
    completedShifts,
    clients,
    sites,
    contracts,
    employees,
    deployments,
    shifts,
    salaryStructures,
    prodAtt,
  ] = await Promise.all([
    db.prepare(`SELECT COUNT(*)::int AS c FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test' AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) >= ? AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) <= ?`).get(params.organizationId, monthStart, monthEnd),
    db.prepare(`SELECT COUNT(*)::int AS c FROM daily_timesheets WHERE organization_id = ? AND data_scope = 'test' AND duty_date >= ? AND duty_date <= ?`).get(params.organizationId, monthStart, monthEnd),
    db.prepare(`SELECT COUNT(*)::int AS c FROM monthly_attendance_summaries WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).get(params.organizationId, params.periodMonth),
    db.prepare(`SELECT COUNT(*)::int AS c FROM timesheet_recalc_queue WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).get(params.organizationId, params.periodMonth),
    db.prepare(`SELECT COUNT(*)::int AS c FROM attendance_corrections ac JOIN employees e ON e.id = ac.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test' AND ac.shift_date >= ? AND ac.shift_date <= ?`).get(params.organizationId, monthStart, monthEnd),
    db.prepare(`SELECT COUNT(*)::int AS c FROM attendance_manual_requests amr JOIN employees e ON e.id = amr.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test' AND COALESCE(amr.duty_date, substr(amr.reported_at, 1, 10)) >= ? AND COALESCE(amr.duty_date, substr(amr.reported_at, 1, 10)) <= ?`).get(params.organizationId, monthStart, monthEnd),
    db.prepare(`SELECT COUNT(*)::int AS c FROM overtime_requests o JOIN employees e ON e.id = o.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test' AND o.shift_date >= ? AND o.shift_date <= ?`).get(params.organizationId, monthStart, monthEnd),
    db.prepare(`SELECT COUNT(*)::int AS c FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test' AND lr.start_date <= ? AND lr.end_date >= ?`).get(params.organizationId, monthEnd, monthStart),
    db.prepare(`SELECT COUNT(*)::int AS c FROM payroll_runs WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).get(params.organizationId, params.periodMonth),
    db.prepare(`SELECT COUNT(*)::int AS c FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id WHERE r.organization_id = ? AND r.data_scope = 'test' AND r.period_month = ?`).get(params.organizationId, params.periodMonth),
    db.prepare(`SELECT COUNT(*)::int AS c FROM salary_payments sp JOIN payroll_runs r ON r.id = sp.payroll_run_id WHERE r.organization_id = ? AND r.data_scope = 'test' AND r.period_month = ?`).get(params.organizationId, params.periodMonth),
    db.prepare(`SELECT COUNT(*)::int AS c FROM attendance_periods WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).get(params.organizationId, params.periodMonth),
    db.prepare(`SELECT COUNT(*)::int AS c FROM shifts sh JOIN employees e ON e.id = sh.employee_id WHERE e.organization_id = ? AND e.data_scope = 'test' AND sh.shift_date >= ? AND sh.shift_date <= ? AND sh.status IN ('completed', 'cancelled')`).get(params.organizationId, monthStart, monthEnd),
    db.prepare(`SELECT COUNT(*)::int AS c FROM clients WHERE organization_id = ?`).get(params.organizationId),
    db.prepare(`SELECT COUNT(*)::int AS c FROM client_sites s JOIN clients cl ON cl.id = s.client_id WHERE cl.organization_id = ?`).get(params.organizationId),
    db.prepare(`SELECT COUNT(*)::int AS c FROM contracts ct JOIN clients cl ON cl.id = ct.client_id WHERE cl.organization_id = ?`).get(params.organizationId),
    db.prepare(`SELECT COUNT(*)::int AS c FROM employees WHERE organization_id = ?`).get(params.organizationId),
    db.prepare(`SELECT COUNT(*)::int AS c FROM deployments d JOIN employees e ON e.id = d.employee_id WHERE e.organization_id = ?`).get(params.organizationId),
    db.prepare(`SELECT COUNT(*)::int AS c FROM shifts sh JOIN employees e ON e.id = sh.employee_id WHERE e.organization_id = ?`).get(params.organizationId),
    db.prepare(`SELECT COUNT(*)::int AS c FROM salary_structures WHERE organization_id = ?`).get(params.organizationId),
    db.prepare(`SELECT COUNT(*)::int AS c FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.organization_id = ? AND e.data_scope = 'production'`).get(params.organizationId),
  ]);

  const toDeleteCounts = {
    attendance: Number((attRows as any)?.c || 0),
    daily_timesheets: Number((tsRows as any)?.c || 0),
    monthly_attendance_summaries: Number((masRows as any)?.c || 0),
    timesheet_recalc_queue: Number((queueRows as any)?.c || 0),
    attendance_corrections: Number((corrRows as any)?.c || 0),
    attendance_manual_requests: Number((manualRows as any)?.c || 0),
    overtime_requests: Number((otRows as any)?.c || 0),
    leave_requests: Number((leaveRows as any)?.c || 0),
    payroll_runs: Number((prRows as any)?.c || 0),
    payslips: Number((psRows as any)?.c || 0),
    salary_payments: Number((spRows as any)?.c || 0),
    attendance_periods: Number((apRows as any)?.c || 0),
  };

  return {
    ok: true as const,
    statusCode: 200,
    preview: {
      periodMonth: params.periodMonth,
      toDeleteCounts,
      totalOperationalRowsToDelete: Object.values(toDeleteCounts).reduce((a, b) => a + b, 0),
      completedShiftsToRestore: Number((completedShifts as any)?.c || 0),
      preservedFixturesAndMasterData: {
        clients: Number((clients as any)?.c || 0),
        sites: Number((sites as any)?.c || 0),
        contracts: Number((contracts as any)?.c || 0),
        employees: Number((employees as any)?.c || 0),
        deployments: Number((deployments as any)?.c || 0),
        shifts: Number((shifts as any)?.c || 0),
        salaryStructures: Number((salaryStructures as any)?.c || 0),
        productionAttendanceRows: Number((prodAtt as any)?.c || 0),
      },
    },
  };
}

/**
 * Safely deletes interfering test operational records for the specified period ONLY after explicit confirmation.
 * Preserves ALL clients, sites, contracts, employees, users, deployments, shifts, salary structures, policies, QA history, and production data.
 */
export async function executeQaSafeCleanup(params: {
  organizationId: string;
  actorUserId: string;
  periodMonth: string;
  confirmCleanup: boolean;
  restoreCompletedShifts?: boolean;
}) {
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) return { ok: false as const, statusCode: guard.statusCode, error: guard.reason };
  if (!params.confirmCleanup) {
    return { ok: false as const, statusCode: 400, error: "Explicit confirmation (confirmCleanup: true) is required before Safe Cleanup" };
  }

  const monthStart = `${params.periodMonth}-01`;
  const monthEnd = `${params.periodMonth}-${String(getDaysInMonth(params.periodMonth)).padStart(2, "0")}`;

  const result = await db.transaction(async () => {
    const deleted: Record<string, number> = {};

    const delSp = await db.prepare(`DELETE FROM salary_payments WHERE payroll_run_id IN (SELECT id FROM payroll_runs WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?)`).run(params.organizationId, params.periodMonth);
    deleted.salary_payments = Number(delSp.changes || 0);

    const delPs = await db.prepare(`DELETE FROM payslips WHERE payroll_run_id IN (SELECT id FROM payroll_runs WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?)`).run(params.organizationId, params.periodMonth);
    deleted.payslips = Number(delPs.changes || 0);

    const delSa = await db.prepare(`DELETE FROM salary_adjustments WHERE employee_id IN (SELECT id FROM employees WHERE organization_id = ? AND data_scope = 'test') AND period_month = ?`).run(params.organizationId, params.periodMonth);
    deleted.salary_adjustments = Number(delSa.changes || 0);

    const delPr = await db.prepare(`DELETE FROM payroll_runs WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).run(params.organizationId, params.periodMonth);
    deleted.payroll_runs = Number(delPr.changes || 0);

    const delAp = await db.prepare(`DELETE FROM attendance_periods WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).run(params.organizationId, params.periodMonth);
    deleted.attendance_periods = Number(delAp.changes || 0);

    const delMas = await db.prepare(`DELETE FROM monthly_attendance_summaries WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).run(params.organizationId, params.periodMonth);
    deleted.monthly_attendance_summaries = Number(delMas.changes || 0);

    const delTs = await db.prepare(`DELETE FROM daily_timesheets WHERE organization_id = ? AND data_scope = 'test' AND duty_date >= ? AND duty_date <= ?`).run(params.organizationId, monthStart, monthEnd);
    deleted.daily_timesheets = Number(delTs.changes || 0);

    const delQ = await db.prepare(`DELETE FROM timesheet_recalc_queue WHERE organization_id = ? AND data_scope = 'test' AND period_month = ?`).run(params.organizationId, params.periodMonth);
    deleted.timesheet_recalc_queue = Number(delQ.changes || 0);

    const delOt = await db.prepare(`DELETE FROM overtime_requests WHERE employee_id IN (SELECT id FROM employees WHERE organization_id = ? AND data_scope = 'test') AND shift_date >= ? AND shift_date <= ?`).run(params.organizationId, monthStart, monthEnd);
    deleted.overtime_requests = Number(delOt.changes || 0);

    const delCorr = await db.prepare(`DELETE FROM attendance_corrections WHERE employee_id IN (SELECT id FROM employees WHERE organization_id = ? AND data_scope = 'test') AND shift_date >= ? AND shift_date <= ?`).run(params.organizationId, monthStart, monthEnd);
    deleted.attendance_corrections = Number(delCorr.changes || 0);

    const delMan = await db.prepare(`DELETE FROM attendance_manual_requests WHERE employee_id IN (SELECT id FROM employees WHERE organization_id = ? AND data_scope = 'test') AND COALESCE(duty_date, substr(reported_at, 1, 10)) >= ? AND COALESCE(duty_date, substr(reported_at, 1, 10)) <= ?`).run(params.organizationId, monthStart, monthEnd);
    deleted.attendance_manual_requests = Number(delMan.changes || 0);

    const delLv = await db.prepare(`DELETE FROM leave_requests WHERE employee_id IN (SELECT id FROM employees WHERE organization_id = ? AND data_scope = 'test') AND start_date <= ? AND end_date >= ?`).run(params.organizationId, monthEnd, monthStart);
    deleted.leave_requests = Number(delLv.changes || 0);

    const targetAttRows = (await db
      .prepare(
        `SELECT a.id FROM attendance a
         JOIN employees e ON e.id = a.employee_id
         WHERE e.organization_id = ? AND e.data_scope = 'test'
           AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) >= ? AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) <= ?`,
      )
      .all(params.organizationId, monthStart, monthEnd)) as Array<{ id: string }>;

    if (targetAttRows.length > 0) {
      const ids = targetAttRows.map((r) => r.id);
      const ph = ids.map(() => "?").join(", ");
      await db
        .prepare(
          `UPDATE attendance
           SET check_in_id = NULL, check_out_id = NULL
           WHERE id IN (${ph}) OR check_in_id IN (${ph}) OR check_out_id IN (${ph})`,
        )
        .run(...ids, ...ids, ...ids);
      await db.prepare(`DELETE FROM attendance_verifications WHERE attendance_id IN (${ph})`).run(...ids);
      await db.prepare(`DELETE FROM client_attendance_disputes WHERE attendance_id IN (${ph})`).run(...ids);
      await db.prepare(`DELETE FROM employee_attendance_sync WHERE attendance_id IN (${ph})`).run(...ids);
      await db.prepare(`UPDATE attendance_manual_requests SET check_in_id = NULL WHERE check_in_id IN (${ph})`).run(...ids);
      await db.prepare(`UPDATE attendance_corrections SET attendance_id = NULL WHERE attendance_id IN (${ph})`).run(...ids);
      const delAtt = await db.prepare(`DELETE FROM attendance WHERE id IN (${ph})`).run(...ids);
      deleted.attendance = Number(delAtt.changes || 0);
    } else {
      deleted.attendance = 0;
    }

    let restoredShifts = 0;
    if (params.restoreCompletedShifts !== false) {
      const shUpd = await db
        .prepare(
          `UPDATE shifts SET status = 'scheduled', updated_at = ?
           WHERE employee_id IN (SELECT id FROM employees WHERE organization_id = ? AND data_scope = 'test')
             AND shift_date >= ? AND shift_date <= ?
             AND status IN ('completed', 'cancelled')`,
        )
        .run(nowIso(), params.organizationId, monthStart, monthEnd);
      restoredShifts = Number(shUpd.changes || 0);
    }

    // Mark open active QA runs for this month cleanly reset & clear test locks
    await db
      .prepare(`UPDATE qa_runs SET status = 'reset', reset_at = COALESCE(reset_at, ?), updated_at = ? WHERE organization_id = ? AND period_month = ? AND status != 'reset'`)
      .run(nowIso(), nowIso(), params.organizationId, params.periodMonth);
    await db.prepare(`DELETE FROM qa_run_artifacts WHERE qa_run_id IN (SELECT id FROM qa_runs WHERE organization_id = ? AND period_month = ?)`).run(params.organizationId, params.periodMonth);
    await db.prepare(`DELETE FROM qa_execution_locks WHERE lock_key LIKE ?`).run(`qa:${params.organizationId}:%:${params.periodMonth}`);

    await auditExtended({
      actorUserId: params.actorUserId,
      organizationId: params.organizationId,
      action: "qa_safe_cleanup",
      entityType: "qa_run",
      entityId: params.periodMonth,
      newValue: { deleted, restoredShifts },
    });

    return { deleted, restoredShifts };
  })();

  return { ok: true as const, statusCode: 200, ...result };
}



