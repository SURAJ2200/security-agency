import { db, id, nowIso } from "../db/index.js";
import {
  computeApplicableUnpaidBreak,
  enqueueTimesheetRecalculation,
  isAttendancePeriodFinalizedForScope,
} from "./attendance-timesheet-engine.js";
import { auditExtended } from "./audit.js";
import { resolveDataScope, type DataScope } from "./data-isolation.js";
import { addDaysIso, computeShiftDurationMinutes, isOvernightShift } from "./shift-scheduler.js";

export { isAttendancePeriodFinalizedForScope };

export type ManualAttendanceValidationOptions = {
  shiftId?: string | null;
  dutyDate?: string | null;
  checkInId?: string | null;
  checkOutAt?: string | null;
  branchId?: string | null;
  allowEditExisting?: boolean;
};

export type ManualAttendanceValidationResult = {
  error?: string;
  statusCode?: 400 | 403 | 404 | 409;
  checkInId?: string | null;
  checkInRecordedAt?: string | null;
  dutyDate?: string;
  dataScope?: DataScope;
  branchId?: string | null;
  clientId?: string;
  deploymentId?: string;
  supervisorId?: string | null;
  shift?: Record<string, any> | null;
};

function istDateOf(isoOrDate: Date): string {
  return isoOrDate.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/**
 * Validates historical and same-day manual attendance against the specific original shift,
 * original duty date, historical deployment, scoped attendance period, and overlap constraints.
 * NEVER rejects valid historical entries merely because newer attendance exists for the employee.
 */
export async function validateManualAttendance(
  employeeId: string,
  siteId: string,
  type: string,
  recordedAt: string,
  organizationId: string | null,
  options?: ManualAttendanceValidationOptions,
): Promise<ManualAttendanceValidationResult> {
  if (!organizationId || !["check_in", "check_out", "both"].includes(type)) {
    return { error: "Invalid attendance request", statusCode: 400 };
  }

  const nowMs = Date.parse(nowIso()) || Date.now();
  const timestamp = new Date(recordedAt);
  if (!Number.isFinite(timestamp.getTime()) || timestamp.getTime() > nowMs) {
    return { error: "Invalid or future attendance timestamp", statusCode: 400 };
  }

  if (type === "both") {
    if (!options?.checkOutAt) {
      return { error: "Confirmed checkOutAt is required when recording both punches", statusCode: 400 };
    }
    const outTs = new Date(options.checkOutAt);
    if (!Number.isFinite(outTs.getTime()) || outTs.getTime() > nowMs) {
      return { error: "Invalid or future check-out timestamp", statusCode: 400 };
    }
    if (outTs.getTime() <= timestamp.getTime()) {
      return { error: "Check-out timestamp must be strictly after check-in timestamp", statusCode: 400 };
    }
    if (outTs.getTime() - timestamp.getTime() > 86_400_000) {
      return { error: "Duty duration exceeds 24 hours; verify timestamps", statusCode: 400 };
    }
  }

  const employee = (await db
    .prepare(
      `SELECT id, organization_id, branch_id, data_scope, status, hire_date, exit_date
       FROM employees
       WHERE id = ? AND organization_id = ?
       FOR UPDATE`,
    )
    .get(employeeId, organizationId)) as Record<string, any> | undefined;

  if (!employee) {
    return { error: "Employee outside authorized organization", statusCode: 403 };
  }
  if (options?.branchId && employee.branch_id && options.branchId !== employee.branch_id) {
    return { error: "Employee outside authorized branch", statusCode: 403 };
  }

  const dataScope = resolveDataScope(employee.data_scope);
  const punchIstDate = istDateOf(timestamp);
  const prevIstDate = addDaysIso(punchIstDate, -1);

  // Resolve target shift strictly by shiftId OR (employeeId, siteId, dutyDate / overnight previous day)
  let targetShift: Record<string, any> | null = null;
  if (options?.shiftId) {
    const sh = (await db
      .prepare(`SELECT * FROM shifts WHERE id = ? AND employee_id = ? AND site_id = ? AND status != 'cancelled'`)
      .get(options.shiftId, employeeId, siteId)) as Record<string, any> | undefined;
    if (!sh) {
      return { error: "Referenced shift does not belong to this employee and site", statusCode: 404 };
    }
    targetShift = sh;
  } else {
    const preferredDate = options?.dutyDate || punchIstDate;
    const candidates = (await db
      .prepare(
        `SELECT * FROM shifts
         WHERE employee_id = ? AND site_id = ? AND shift_date IN (?, ?) AND status != 'cancelled'
         ORDER BY shift_date DESC, start_time ASC`,
      )
      .all(employeeId, siteId, preferredDate, prevIstDate)) as Array<Record<string, any>>;

    const sameDay = candidates.filter((s) => String(s.shift_date).slice(0, 10) === preferredDate);
    if (sameDay.length === 1) {
      targetShift = sameDay[0];
    } else if (sameDay.length > 1) {
      // Disambiguate multi-shift date by open check-in or nearest start_time
      if (type === "check_out" && options?.checkInId) {
        const ciShiftRow = (await db
          .prepare(`SELECT shift_id FROM attendance WHERE id = ? AND employee_id = ?`)
          .get(options.checkInId, employeeId)) as { shift_id?: string | null } | undefined;
        targetShift = sameDay.find((s) => s.id === ciShiftRow?.shift_id) || sameDay[0];
      } else {
        targetShift = sameDay[0];
      }
    } else if (type === "check_out") {
      // For early-morning check-out without explicit dutyDate/shiftId, resolve yesterday's overnight shift
      targetShift =
        candidates.find(
          (s) =>
            String(s.shift_date).slice(0, 10) === prevIstDate &&
            isOvernightShift(String(s.start_time), String(s.end_time)),
        ) || null;
    }
  }

  let matchedCheckIn: Record<string, any> | null = null;
  if (type === "check_out") {
    if (options?.checkInId) {
      matchedCheckIn = (await db
        .prepare(
          `SELECT * FROM attendance
           WHERE id = ? AND employee_id = ? AND site_id = ? AND type = 'check_in' AND validation_status != 'rejected'`,
        )
        .get(options.checkInId, employeeId, siteId)) as Record<string, any> | undefined ?? null;
    } else if (targetShift) {
      matchedCheckIn = (await db
        .prepare(
          `SELECT * FROM attendance
           WHERE employee_id = ? AND site_id = ? AND shift_id = ? AND type = 'check_in'
             AND check_out_id IS NULL AND validation_status != 'rejected'
           ORDER BY NULLIF(recorded_at, '')::timestamptz DESC NULLS LAST
           LIMIT 1`,
        )
        .get(employeeId, siteId, targetShift.id)) as Record<string, any> | undefined ?? null;
    }

    const searchDate = targetShift ? String(targetShift.shift_date).slice(0, 10) : options?.dutyDate || punchIstDate;
    if (!matchedCheckIn) {
      matchedCheckIn = (await db
        .prepare(
          `SELECT * FROM attendance
           WHERE employee_id = ? AND site_id = ? AND type = 'check_in' AND check_out_id IS NULL
             AND validation_status != 'rejected'
             AND COALESCE(duty_date, to_char(NULLIF(recorded_at, '')::timestamptz AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')) IN (?, ?)
           ORDER BY NULLIF(recorded_at, '')::timestamptz DESC NULLS LAST
           LIMIT 1`,
        )
        .get(employeeId, siteId, searchDate, prevIstDate)) as Record<string, any> | undefined ?? null;
    }

    if (!matchedCheckIn) {
      return {
        error: "No matching open check-in found for the specified shift and duty date (submit check-in or 'both')",
        statusCode: 400,
      };
    }

    if (matchedCheckIn.check_out_id) {
      return { error: "Matched check-in already has a paired check-out", statusCode: 409 };
    }

    const ciMs = Date.parse(matchedCheckIn.recorded_at);
    if (!Number.isFinite(ciMs) || timestamp.getTime() <= ciMs) {
      return { error: "Check-out timestamp must be strictly after matching check-in timestamp", statusCode: 400 };
    }
    if (timestamp.getTime() - ciMs > 86_400_000) {
      return { error: "Duty exceeds 24 hours relative to matching check-in; verify timestamps", statusCode: 409 };
    }

    if (!targetShift && matchedCheckIn.shift_id) {
      targetShift =
        ((await db.prepare(`SELECT * FROM shifts WHERE id = ?`).get(matchedCheckIn.shift_id)) as
          | Record<string, any>
          | undefined) ?? null;
    }
  }

  const effectiveDutyDate = String(
    options?.dutyDate ||
      targetShift?.shift_date ||
      matchedCheckIn?.duty_date ||
      punchIstDate,
  ).slice(0, 10);

  if (employee.hire_date && String(employee.hire_date).slice(0, 10) > effectiveDutyDate) {
    return { error: "Attendance date precedes employee hire date", statusCode: 400 };
  }
  if (employee.exit_date && String(employee.exit_date).slice(0, 10) < effectiveDutyDate) {
    return { error: "Attendance date is after employee exit date", statusCode: 400 };
  }

  const periodLock = await isAttendancePeriodFinalizedForScope({
    organizationId,
    branchId: employee.branch_id ?? null,
    dataScope,
    periodMonth: effectiveDutyDate.slice(0, 7),
  });
  if (periodLock.finalized) {
    return {
      error: `Attendance period ${effectiveDutyDate.slice(0, 7)} (${dataScope}) is finalized and locked`,
      statusCode: 409,
    };
  }

  // Validate historical deployment & approved contract active on effectiveDutyDate
  const assignment = (await db
    .prepare(
      `SELECT d.id as deployment_id, d.client_id, d.supervisor_id
       FROM deployments d
       JOIN contracts ct ON ct.id = d.contract_id
       JOIN client_sites s ON s.id = d.site_id
       JOIN clients cl ON cl.id = s.client_id
       WHERE d.employee_id = ?
         AND d.site_id = ?
         AND cl.organization_id = ?
         AND ct.client_id = s.client_id
         AND ct.status IN ('active', 'approved', 'expired', 'completed')
         AND ct.approval_status = 'approved'
         AND COALESCE(d.data_scope, 'production') = ?
         AND d.start_date <= ?
         AND (d.end_date IS NULL OR d.end_date >= ?)
         AND ct.start_date <= ?
         AND ct.end_date >= ?
       ORDER BY CASE WHEN d.status = 'active' THEN 0 ELSE 1 END, d.created_at DESC
       LIMIT 1`,
    )
    .get(
      employeeId,
      siteId,
      organizationId,
      dataScope,
      effectiveDutyDate,
      effectiveDutyDate,
      effectiveDutyDate,
      effectiveDutyDate,
    )) as { deployment_id: string; client_id: string; supervisor_id: string | null } | undefined;

  if (!assignment) {
    return { error: "No eligible historical assignment or approved contract for this duty date", statusCode: 400 };
  }

  if (type === "check_in" || type === "both") {
    const dupCheckIn = targetShift
      ? await db
          .prepare(
            `SELECT id FROM attendance
             WHERE employee_id = ? AND site_id = ? AND shift_id = ? AND type = 'check_in' AND validation_status != 'rejected'
             LIMIT 1`,
          )
          .get(employeeId, siteId, targetShift.id)
      : await db
          .prepare(
            `SELECT id FROM attendance
             WHERE employee_id = ? AND site_id = ?
               AND COALESCE(duty_date, to_char(NULLIF(recorded_at, '')::timestamptz AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')) = ?
               AND type = 'check_in' AND validation_status != 'rejected'
             LIMIT 1`,
          )
          .get(employeeId, siteId, effectiveDutyDate);

    if (dupCheckIn && !options?.allowEditExisting) {
      return { error: "Check-in already exists for this shift and duty date", statusCode: 409 };
    }

    // Reject only genuinely overlapping attendance intervals on adjacent dates (never chronological later shifts)
    const rangePairs = (await db
      .prepare(
        `SELECT ci.recorded_at as ci_at, co.recorded_at as co_at, ci.shift_id
         FROM attendance ci
         LEFT JOIN attendance co ON co.id = ci.check_out_id
         WHERE ci.employee_id = ?
           AND ci.type = 'check_in'
           AND ci.validation_status != 'rejected'
           AND COALESCE(ci.duty_date, substr(ci.recorded_at, 1, 10)) BETWEEN ? AND ?`,
      )
      .all(employeeId, addDaysIso(effectiveDutyDate, -1), addDaysIso(effectiveDutyDate, 1))) as Array<{
      ci_at: string;
      co_at: string | null;
      shift_id: string | null;
    }>;

    const newStartMs = timestamp.getTime();
    const newEndMs = type === "both" && options?.checkOutAt ? Date.parse(options.checkOutAt) : newStartMs + 60_000;
    for (const pair of rangePairs) {
      if (targetShift && pair.shift_id === targetShift.id) continue;
      const pStart = Date.parse(pair.ci_at);
      const pEnd = pair.co_at ? Date.parse(pair.co_at) : pStart + 60_000;
      if (Number.isFinite(pStart) && Number.isFinite(pEnd) && newStartMs < pEnd && newEndMs > pStart) {
        return { error: "Attendance timestamps overlap another recorded duty session", statusCode: 409 };
      }
    }
  }

  return {
    checkInId: matchedCheckIn?.id ?? null,
    checkInRecordedAt: matchedCheckIn?.recorded_at ?? null,
    dutyDate: effectiveDutyDate,
    dataScope,
    branchId: employee.branch_id ?? null,
    clientId: assignment.client_id,
    deploymentId: targetShift?.deployment_id || assignment.deployment_id,
    supervisorId: targetShift?.supervisor_id ?? assignment.supervisor_id ?? null,
    shift: targetShift,
  };
}

/**
 * Atomically records validated manual attendance (`check_in`, `check_out`, or `both`)
 * with complete shift/deployment/working-minute metadata and enqueues daily/monthly recalculation.
 * Caller MUST invoke inside an active DB transaction.
 */
export async function applyManualAttendanceEntry(params: {
  organizationId: string;
  actorUserId: string;
  requestedByUserId?: string | null;
  employeeId: string;
  siteId: string;
  type: "check_in" | "check_out" | "both";
  recordedAt: string;
  checkOutAt?: string | null;
  shiftId?: string | null;
  dutyDate?: string | null;
  checkInId?: string | null;
  branchId?: string | null;
  source: "admin_manual" | "supervisor_manual_approved";
  reason: string;
  notes?: string | null;
}): Promise<
  | {
      ok: true;
      attendanceId: string;
      checkInId: string | null;
      checkOutId: string | null;
      dutyDate: string;
      dataScope: DataScope;
      actualWorkMinutes: number | null;
      shortMinutes: number | null;
      potentialOvertimeMinutes: number | null;
    }
  | { ok: false; statusCode: 400 | 403 | 404 | 409; error: string }
> {
  const val = await validateManualAttendance(params.employeeId, params.siteId, params.type, params.recordedAt, params.organizationId, {
    shiftId: params.shiftId ?? null,
    dutyDate: params.dutyDate ?? null,
    checkInId: params.checkInId ?? null,
    checkOutAt: params.checkOutAt ?? null,
    branchId: params.branchId ?? null,
  });

  if (val.error || !val.dutyDate || !val.dataScope || !val.deploymentId || !val.clientId) {
    return { ok: false, statusCode: val.statusCode || 409, error: val.error || "Invalid manual attendance entry" };
  }

  const tsNow = nowIso();
  const shift = val.shift;
  const breakMin = Number(shift?.break_minutes ?? 0);
  const rawShiftDur = shift ? computeShiftDurationMinutes(shift.start_time, shift.end_time) : 0;
  const scheduledWorkMin = shift ? Math.max(1, rawShiftDur - breakMin) : null;
  const schedStart = shift?.start_time ?? null;
  const schedEnd = shift?.end_time ?? null;

  let checkInAttId: string | null = val.checkInId ?? null;
  let checkOutAttId: string | null = null;
  let primaryAttId = "";
  let actualWorkMinutes: number | null = null;
  let shortMinutes: number | null = null;
  let potentialOvertimeMinutes: number | null = null;

  if (params.type === "check_in" || params.type === "both") {
    checkInAttId = id("att_");
    primaryAttId = checkInAttId;
    await db
      .prepare(
        `INSERT INTO attendance (
           id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id,
           type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes,
           server_validated, validation_status, qr_verified, source, manual_reason, entered_by,
           verified_by, verified_at, notes, data_scope, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'check_in', ?, ?, ?, ?, ?, 1, 'validated', 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        checkInAttId,
        params.employeeId,
        params.siteId,
        shift?.id ?? params.shiftId ?? null,
        val.deploymentId,
        val.clientId,
        val.supervisorId ?? null,
        new Date(params.recordedAt).toISOString(),
        val.dutyDate,
        schedStart,
        schedEnd,
        scheduledWorkMin,
        params.source,
        params.reason,
        params.requestedByUserId || params.actorUserId,
        params.actorUserId,
        tsNow,
        params.notes ?? null,
        val.dataScope,
        tsNow,
      );
  }

  if (params.type === "check_out" || params.type === "both") {
    const checkInTimeIso =
      params.type === "both" ? new Date(params.recordedAt).toISOString() : val.checkInRecordedAt!;
    const checkOutTimeIso =
      params.type === "both" ? new Date(params.checkOutAt!).toISOString() : new Date(params.recordedAt).toISOString();

    const ciMs = Date.parse(checkInTimeIso);
    const coMs = Date.parse(checkOutTimeIso);
    const elapsedMin = Math.max(0, Math.round((coMs - ciMs) / 60_000));
    const effBreak = computeApplicableUnpaidBreak(elapsedMin, breakMin, rawShiftDur);
    actualWorkMinutes = Math.max(0, elapsedMin - effBreak);
    const targetMin = scheduledWorkMin ?? actualWorkMinutes;
    shortMinutes = scheduledWorkMin != null ? Math.max(0, targetMin - actualWorkMinutes) : 0;
    potentialOvertimeMinutes = scheduledWorkMin != null ? Math.max(0, actualWorkMinutes - targetMin) : 0;

    checkOutAttId = id("att_");
    primaryAttId = checkOutAttId;

    await db
      .prepare(
        `INSERT INTO attendance (
           id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id,
           type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes,
           actual_work_minutes, short_minutes, potential_overtime_minutes, overtime_minutes,
           server_validated, validation_status, qr_verified, source, manual_reason, entered_by,
           verified_by, verified_at, notes, check_in_id, data_scope, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'check_out', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'validated', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        checkOutAttId,
        params.employeeId,
        params.siteId,
        shift?.id ?? params.shiftId ?? null,
        val.deploymentId,
        val.clientId,
        val.supervisorId ?? null,
        checkOutTimeIso,
        val.dutyDate,
        schedStart,
        schedEnd,
        scheduledWorkMin,
        actualWorkMinutes,
        shortMinutes,
        potentialOvertimeMinutes,
        potentialOvertimeMinutes,
        params.source,
        params.reason,
        params.requestedByUserId || params.actorUserId,
        params.actorUserId,
        tsNow,
        params.notes ?? null,
        checkInAttId,
        val.dataScope,
        tsNow,
      );

    if (checkInAttId) {
      await db
        .prepare(
          `UPDATE attendance
           SET check_out_id = ?,
               actual_work_minutes = ?,
               short_minutes = ?,
               potential_overtime_minutes = ?,
               overtime_minutes = ?,
               validation_status = 'validated',
               server_validated = 1,
               verified_by = COALESCE(verified_by, ?),
               verified_at = COALESCE(verified_at, ?),
               updated_at = ?
           WHERE id = ?`,
        )
        .run(
          checkOutAttId,
          actualWorkMinutes,
          shortMinutes,
          potentialOvertimeMinutes,
          potentialOvertimeMinutes,
          params.actorUserId,
          tsNow,
          tsNow,
          checkInAttId,
        );
    }

    if (shift?.id) {
      await db.prepare(`UPDATE shifts SET status = 'completed', updated_at = ? WHERE id = ?`).run(tsNow, shift.id);
    }
  }

  await enqueueTimesheetRecalculation({
    organizationId: params.organizationId,
    branchId: val.branchId ?? null,
    dataScope: val.dataScope,
    employeeId: params.employeeId,
    shiftId: shift?.id ?? params.shiftId ?? null,
    dutyDate: val.dutyDate,
    sourceEvent: params.source,
    sourceEntityId: primaryAttId,
  });

  await auditExtended({
    actorUserId: params.actorUserId,
    organizationId: params.organizationId,
    action: `manual_attendance_${params.source}`,
    entityType: "attendance",
    entityId: primaryAttId,
    reason: params.reason,
    newValue: {
      employeeId: params.employeeId,
      siteId: params.siteId,
      shiftId: shift?.id ?? params.shiftId ?? null,
      dutyDate: val.dutyDate,
      dataScope: val.dataScope,
      type: params.type,
      checkInId: checkInAttId,
      checkOutId: checkOutAttId,
      actualWorkMinutes,
      shortMinutes,
      potentialOvertimeMinutes,
    },
  });

  return {
    ok: true,
    attendanceId: primaryAttId,
    checkInId: checkInAttId,
    checkOutId: checkOutAttId,
    dutyDate: val.dutyDate,
    dataScope: val.dataScope,
    actualWorkMinutes,
    shortMinutes,
    potentialOvertimeMinutes,
  };
}

export function evaluateAttendanceFlaggedException(
  att: Record<string, any> | null | undefined,
  pairedAtt?: Record<string, any> | null,
): { flagged: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (const row of [att, pairedAtt]) {
    if (!row) continue;
    if (Number(row.flagged) === 1 || row.flagged === true) {
      reasons.push(String(row.flag_reason || "Flagged attendance exception"));
    }
    if (row.flag_reason && Number(row.flagged) !== 1) {
      reasons.push(String(row.flag_reason));
    }
    if (row.validation_status === "needs_review") {
      reasons.push("Marked for exception review");
    }
    if (["offline_sync", "offline_queue", "manual", "supervisor_manual"].includes(String(row.source || ""))) {
      reasons.push(`Manual/offline source (${row.source})`);
    }
    if (row.accuracy_meters != null && Number(row.accuracy_meters) > 120) {
      reasons.push(`Weak GPS accuracy (${Math.round(Number(row.accuracy_meters))}m)`);
    }
  }
  const unique = Array.from(new Set(reasons.filter(Boolean)));
  return { flagged: unique.length > 0, reasons: unique };
}
