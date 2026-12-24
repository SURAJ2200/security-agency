import { db, id, nowIso } from "../db/index.js";
import type { DataScope } from "./data-isolation.js";
import { addDaysIso, computeShiftDurationMinutes, isOvernightShift, toMinutes } from "./shift-scheduler.js";

export type AttendanceStatusType =
  | "present"
  | "absent"
  | "partial_attendance"
  | "late_arrival"
  | "early_departure"
  | "weekly_off"
  | "paid_holiday"
  | "approved_paid_leave"
  | "approved_unpaid_leave"
  | "pending_verification"
  | "rejected"
  | "missing_check_in"
  | "missing_check_out"
  | "invalid_pair"
  | "duplicate_attendance"
  | "overlapping_attendance"
  | "cancelled_shift"
  | "unscheduled"
  | "pending_correction"
  | "pending_overtime"
  | "offline_pending_sync"
  | "scheduled";

export type ShiftAttendanceCalcInput = {
  dutyDate: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  scheduledBreakMinutes: number;
  checkInIso?: string | null;
  checkOutIso?: string | null;
  checkInVerificationStatus?: string | null;
  checkOutVerificationStatus?: string | null;
  checkInSource?: string | null;
  shiftStatus?: string | null;
  isWeeklyOff?: boolean;
  holidayType?: "paid" | "unpaid" | null;
  leaveStatus?: "approved_paid" | "approved_unpaid" | null;
  hasPendingCorrection?: boolean;
  approvedOvertimeMinutes?: number;
  hasPendingOvertimeRequest?: boolean;
  duplicateCheckIns?: number;
  hasOverlapConflict?: boolean;
  approvedCorrectionMissingTimestamps?: boolean;
  graceWindowMinutes?: number;
  timezone?: string;
  now?: Date;
};

export type ShiftAttendanceCalcOutput = {
  dutyDate: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  scheduledDurationMinutes: number;
  scheduledBreakMinutes: number;
  scheduledPayableMinutes: number;
  actualElapsedMinutes: number;
  applicableBreakMinutes: number;
  actualWorkingMinutes: number;
  regularPayableMinutes: number;
  shortMinutes: number;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  potentialOvertimeMinutes: number;
  approvedOvertimeMinutes: number;
  paidLeaveMinutes: number;
  unpaidLeaveMinutes: number;
  attendanceStatus: AttendanceStatusType;
  verificationStatus: "verified" | "pending" | "rejected" | "not_required";
  payrollEligible: boolean;
  exceptionCode: string | null;
  exceptionDetails: string | null;
};

const TZ_OFFSET_MAP: Record<string, string> = {
  "Asia/Kolkata": "+05:30",
  UTC: "+00:00",
};

export function toZonedIsoTimestamp(dateStr: string, hhmm: string, timezone = "Asia/Kolkata"): string {
  const offset = TZ_OFFSET_MAP[timezone] ?? "+05:30";
  return new Date(`${dateStr}T${hhmm}:00${offset}`).toISOString();
}

export function getDaysInMonth(periodMonth: string): number {
  const [y, m] = periodMonth.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function listDatesInRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 400) {
    dates.push(cursor);
    cursor = addDaysIso(cursor, 1);
    guard += 1;
  }
  return dates;
}

export function computeApplicableUnpaidBreak(
  elapsedMinutes: number,
  scheduledBreakMinutes: number,
  scheduledDurationMinutes: number,
): number {
  if (scheduledBreakMinutes <= 0 || elapsedMinutes <= 0) return 0;
  // Documented break policy: deduct unpaid break only if employee worked beyond break threshold
  // (half shift or break + 60m) and never exceed elapsed minutes or deduct twice.
  const threshold = Math.min(Math.floor(scheduledDurationMinutes / 2), scheduledBreakMinutes + 60);
  if (elapsedMinutes <= threshold) return 0;
  return Math.min(scheduledBreakMinutes, elapsedMinutes);
}

/**
 * Pure integer-minute shift-wise calculation engine shared by Phase 1 routes,
 * Daily Timesheets, Monthly Aggregation, Payroll Calculation, Cron Jobs & Tests.
 */
export function computeShiftAttendanceMetrics(input: ShiftAttendanceCalcInput): ShiftAttendanceCalcOutput {
  const tz = input.timezone || "Asia/Kolkata";
  const now = input.now || new Date();
  const graceMin = Math.max(0, Number(input.graceWindowMinutes ?? 120));

  const scheduledDurationMinutes = Math.max(0, computeShiftDurationMinutes(input.scheduledStartTime, input.scheduledEndTime));
  const scheduledBreakMinutes = Math.max(0, Math.min(scheduledDurationMinutes, Number(input.scheduledBreakMinutes || 0)));
  const scheduledPayableMinutes = Math.max(0, scheduledDurationMinutes - scheduledBreakMinutes);

  const overnight = isOvernightShift(input.scheduledStartTime, input.scheduledEndTime);
  const endDateStr = overnight ? addDaysIso(input.dutyDate, 1) : input.dutyDate;
  const scheduledStartAt = toZonedIsoTimestamp(input.dutyDate, input.scheduledStartTime, tz);
  const scheduledEndAt = toZonedIsoTimestamp(endDateStr, input.scheduledEndTime, tz);
  const schedStartMs = Date.parse(scheduledStartAt);
  const schedEndMs = Date.parse(scheduledEndAt);

  // Cancelled shift
  if (input.shiftStatus === "cancelled") {
    return {
      dutyDate: input.dutyDate,
      scheduledStartAt,
      scheduledEndAt,
      scheduledDurationMinutes: 0,
      scheduledBreakMinutes: 0,
      scheduledPayableMinutes: 0,
      actualElapsedMinutes: 0,
      applicableBreakMinutes: 0,
      actualWorkingMinutes: 0,
      regularPayableMinutes: 0,
      shortMinutes: 0,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      potentialOvertimeMinutes: 0,
      approvedOvertimeMinutes: 0,
      paidLeaveMinutes: 0,
      unpaidLeaveMinutes: 0,
      attendanceStatus: "cancelled_shift",
      verificationStatus: "not_required",
      payrollEligible: true,
      exceptionCode: null,
      exceptionDetails: null,
    };
  }

  // Approved correction without confirmed timestamps must NEVER fabricate hours or silently pass readiness
  if (input.approvedCorrectionMissingTimestamps && (!input.checkInIso || !input.checkOutIso)) {
    return {
      dutyDate: input.dutyDate,
      scheduledStartAt,
      scheduledEndAt,
      scheduledDurationMinutes,
      scheduledBreakMinutes,
      scheduledPayableMinutes,
      actualElapsedMinutes: 0,
      applicableBreakMinutes: 0,
      actualWorkingMinutes: 0,
      regularPayableMinutes: 0,
      shortMinutes: scheduledPayableMinutes,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      potentialOvertimeMinutes: 0,
      approvedOvertimeMinutes: 0,
      paidLeaveMinutes: 0,
      unpaidLeaveMinutes: 0,
      attendanceStatus: "pending_correction",
      verificationStatus: "pending",
      payrollEligible: false,
      exceptionCode: "CORRECTION_TIMESTAMPS_REQUIRED",
      exceptionDetails: "Approved correction requires explicit confirmed check-in and check-out timestamps",
    };
  }

  // Non-working classifications when no attendance exists
  if (!input.checkInIso && !input.checkOutIso) {
    if (input.leaveStatus === "approved_paid") {
      return {
        dutyDate: input.dutyDate,
        scheduledStartAt,
        scheduledEndAt,
        scheduledDurationMinutes,
        scheduledBreakMinutes,
        scheduledPayableMinutes,
        actualElapsedMinutes: 0,
        applicableBreakMinutes: 0,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        earlyDepartureMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        paidLeaveMinutes: scheduledPayableMinutes,
        unpaidLeaveMinutes: 0,
        attendanceStatus: "approved_paid_leave",
        verificationStatus: "not_required",
        payrollEligible: true,
        exceptionCode: null,
        exceptionDetails: null,
      };
    }
    if (input.leaveStatus === "approved_unpaid") {
      return {
        dutyDate: input.dutyDate,
        scheduledStartAt,
        scheduledEndAt,
        scheduledDurationMinutes,
        scheduledBreakMinutes,
        scheduledPayableMinutes,
        actualElapsedMinutes: 0,
        applicableBreakMinutes: 0,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        earlyDepartureMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        paidLeaveMinutes: 0,
        unpaidLeaveMinutes: scheduledPayableMinutes,
        attendanceStatus: "approved_unpaid_leave",
        verificationStatus: "not_required",
        payrollEligible: true,
        exceptionCode: null,
        exceptionDetails: null,
      };
    }
    if (input.holidayType === "paid") {
      return {
        dutyDate: input.dutyDate,
        scheduledStartAt,
        scheduledEndAt,
        scheduledDurationMinutes,
        scheduledBreakMinutes,
        scheduledPayableMinutes,
        actualElapsedMinutes: 0,
        applicableBreakMinutes: 0,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        earlyDepartureMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        paidLeaveMinutes: scheduledPayableMinutes,
        unpaidLeaveMinutes: 0,
        attendanceStatus: "paid_holiday",
        verificationStatus: "not_required",
        payrollEligible: true,
        exceptionCode: null,
        exceptionDetails: null,
      };
    }
    if (input.isWeeklyOff) {
      return {
        dutyDate: input.dutyDate,
        scheduledStartAt,
        scheduledEndAt,
        scheduledDurationMinutes,
        scheduledBreakMinutes,
        scheduledPayableMinutes,
        actualElapsedMinutes: 0,
        applicableBreakMinutes: 0,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        earlyDepartureMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        paidLeaveMinutes: 0,
        unpaidLeaveMinutes: 0,
        attendanceStatus: "weekly_off",
        verificationStatus: "not_required",
        payrollEligible: true,
        exceptionCode: null,
        exceptionDetails: null,
      };
    }

    // Do NOT mark absent before shift end + configured grace/offline sync window has expired
    const absentCutoffMs = schedEndMs + graceMin * 60_000;
    if (now.getTime() < absentCutoffMs) {
      return {
        dutyDate: input.dutyDate,
        scheduledStartAt,
        scheduledEndAt,
        scheduledDurationMinutes,
        scheduledBreakMinutes,
        scheduledPayableMinutes,
        actualElapsedMinutes: 0,
        applicableBreakMinutes: 0,
        actualWorkingMinutes: 0,
        regularPayableMinutes: 0,
        shortMinutes: 0,
        lateMinutes: 0,
        earlyDepartureMinutes: 0,
        potentialOvertimeMinutes: 0,
        approvedOvertimeMinutes: 0,
        paidLeaveMinutes: 0,
        unpaidLeaveMinutes: 0,
        attendanceStatus: input.hasPendingCorrection ? "pending_correction" : "scheduled",
        verificationStatus: "pending",
        payrollEligible: false,
        exceptionCode: input.hasPendingCorrection ? "PENDING_CORRECTION" : null,
        exceptionDetails: input.hasPendingCorrection ? "Attendance correction awaiting review" : null,
      };
    }

    return {
      dutyDate: input.dutyDate,
      scheduledStartAt,
      scheduledEndAt,
      scheduledDurationMinutes,
      scheduledBreakMinutes,
      scheduledPayableMinutes,
      actualElapsedMinutes: 0,
      applicableBreakMinutes: 0,
      actualWorkingMinutes: 0,
      regularPayableMinutes: 0,
      shortMinutes: scheduledPayableMinutes,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      potentialOvertimeMinutes: 0,
      approvedOvertimeMinutes: 0,
      paidLeaveMinutes: 0,
      unpaidLeaveMinutes: 0,
      attendanceStatus: input.hasPendingCorrection ? "pending_correction" : "absent",
      verificationStatus: "not_required",
      payrollEligible: !input.hasPendingCorrection,
      exceptionCode: input.hasPendingCorrection ? "PENDING_CORRECTION" : "ABSENT_NO_PUNCH",
      exceptionDetails: input.hasPendingCorrection
        ? "Absence contested; pending correction request"
        : "Shift ended past grace window without check-in",
    };
  }

  // Missing check-in (orphan check-out)
  if (!input.checkInIso && input.checkOutIso) {
    return {
      dutyDate: input.dutyDate,
      scheduledStartAt,
      scheduledEndAt,
      scheduledDurationMinutes,
      scheduledBreakMinutes,
      scheduledPayableMinutes,
      actualElapsedMinutes: 0,
      applicableBreakMinutes: 0,
      actualWorkingMinutes: 0,
      regularPayableMinutes: 0,
      shortMinutes: scheduledPayableMinutes,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      potentialOvertimeMinutes: 0,
      approvedOvertimeMinutes: 0,
      paidLeaveMinutes: 0,
      unpaidLeaveMinutes: 0,
      attendanceStatus: "missing_check_in",
      verificationStatus: "pending",
      payrollEligible: false,
      exceptionCode: "MISSING_CHECK_IN",
      exceptionDetails: "Check-out recorded without matching check-in",
    };
  }

  // Missing check-out
  if (input.checkInIso && !input.checkOutIso) {
    const ciMs = Date.parse(input.checkInIso);
    const lateMinutes = Number.isFinite(ciMs) && ciMs > schedStartMs ? Math.round((ciMs - schedStartMs) / 60_000) : 0;
    const isOfflinePending = input.checkInSource === "offline_queue" && input.checkInVerificationStatus !== "validated";
    const shiftEndedPastGrace = now.getTime() >= schedEndMs + graceMin * 60_000;
    return {
      dutyDate: input.dutyDate,
      scheduledStartAt,
      scheduledEndAt,
      scheduledDurationMinutes,
      scheduledBreakMinutes,
      scheduledPayableMinutes,
      actualElapsedMinutes: 0,
      applicableBreakMinutes: 0,
      actualWorkingMinutes: 0,
      regularPayableMinutes: 0,
      shortMinutes: scheduledPayableMinutes,
      lateMinutes,
      earlyDepartureMinutes: 0,
      potentialOvertimeMinutes: 0,
      approvedOvertimeMinutes: 0,
      paidLeaveMinutes: 0,
      unpaidLeaveMinutes: 0,
      attendanceStatus: isOfflinePending ? "offline_pending_sync" : "missing_check_out",
      verificationStatus: "pending",
      payrollEligible: false,
      exceptionCode: shiftEndedPastGrace ? "MISSING_CHECK_OUT" : "SHIFT_IN_PROGRESS",
      exceptionDetails: shiftEndedPastGrace
        ? "Check-in recorded without check-out past grace window"
        : "Duty currently active or awaiting check-out",
    };
  }

  // Paired check-in & check-out
  const checkInMs = Date.parse(input.checkInIso!);
  const checkOutMs = Date.parse(input.checkOutIso!);
  if (!Number.isFinite(checkInMs) || !Number.isFinite(checkOutMs) || checkOutMs <= checkInMs) {
    return {
      dutyDate: input.dutyDate,
      scheduledStartAt,
      scheduledEndAt,
      scheduledDurationMinutes,
      scheduledBreakMinutes,
      scheduledPayableMinutes,
      actualElapsedMinutes: 0,
      applicableBreakMinutes: 0,
      actualWorkingMinutes: 0,
      regularPayableMinutes: 0,
      shortMinutes: scheduledPayableMinutes,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      potentialOvertimeMinutes: 0,
      approvedOvertimeMinutes: 0,
      paidLeaveMinutes: 0,
      unpaidLeaveMinutes: 0,
      attendanceStatus: "invalid_pair",
      verificationStatus: "pending",
      payrollEligible: false,
      exceptionCode: "INVALID_PAIR",
      exceptionDetails: "Check-out timestamp must be strictly after check-in timestamp",
    };
  }

  const actualElapsedMinutes = Math.max(0, Math.round((checkOutMs - checkInMs) / 60_000));
  const applicableBreakMinutes = computeApplicableUnpaidBreak(
    actualElapsedMinutes,
    scheduledBreakMinutes,
    scheduledDurationMinutes,
  );
  const actualWorkingMinutes = Math.max(0, actualElapsedMinutes - applicableBreakMinutes);
  const regularPayableMinutes =
    scheduledPayableMinutes > 0 ? Math.min(actualWorkingMinutes, scheduledPayableMinutes) : actualWorkingMinutes;
  const shortMinutes = Math.max(0, scheduledPayableMinutes - regularPayableMinutes);
  const potentialOvertimeMinutes =
    scheduledPayableMinutes > 0 ? Math.max(0, actualWorkingMinutes - scheduledPayableMinutes) : 0;
  const lateMinutes = checkInMs > schedStartMs ? Math.round((checkInMs - schedStartMs) / 60_000) : 0;
  const earlyDepartureMinutes = checkOutMs < schedEndMs ? Math.round((schedEndMs - checkOutMs) / 60_000) : 0;

  const approvedOvertimeMinutes = Math.min(
    potentialOvertimeMinutes,
    Math.max(0, Math.round(Number(input.approvedOvertimeMinutes || 0))),
  );

  // Determine verification status across pair — BOTH punches must be explicitly validated
  const checkInVerified = input.checkInVerificationStatus === "validated";
  const checkOutVerified = input.checkOutVerificationStatus === "validated";
  let verificationStatus: "verified" | "pending" | "rejected" = "pending";
  if (input.checkInVerificationStatus === "rejected" || input.checkOutVerificationStatus === "rejected") {
    verificationStatus = "rejected";
  } else if (checkInVerified && checkOutVerified) {
    verificationStatus = "verified";
  }

  let attendanceStatus: AttendanceStatusType = "present";
  let exceptionCode: string | null = null;
  let exceptionDetails: string | null = null;

  if (input.duplicateCheckIns && input.duplicateCheckIns > 1) {
    attendanceStatus = "duplicate_attendance";
    exceptionCode = "DUPLICATE_ATTENDANCE";
    exceptionDetails = "Multiple check-ins detected for the same shift";
  } else if (input.hasOverlapConflict) {
    attendanceStatus = "overlapping_attendance";
    exceptionCode = "OVERLAPPING_ATTENDANCE";
    exceptionDetails = "Actual attendance overlaps another shift interval";
  } else if (verificationStatus === "rejected") {
    attendanceStatus = "rejected";
    exceptionCode = "REJECTED_ATTENDANCE";
    exceptionDetails = "Attendance rejected during verification";
  } else if (input.hasPendingCorrection) {
    attendanceStatus = "pending_correction";
    exceptionCode = "PENDING_CORRECTION";
    exceptionDetails = "Correction request awaiting approval";
  } else if (verificationStatus === "pending") {
    attendanceStatus =
      input.checkInSource === "offline_queue" ? "offline_pending_sync" : "pending_verification";
    exceptionCode = "PENDING_VERIFICATION";
    exceptionDetails = "Attendance completed and awaiting Supervisor or Admin approval";
  } else if (input.hasPendingOvertimeRequest) {
    attendanceStatus = "pending_overtime";
    exceptionCode = "PENDING_OVERTIME";
    exceptionDetails = "Overtime request awaiting review";
  } else if (shortMinutes > 0 && earlyDepartureMinutes > 0 && lateMinutes > 0) {
    attendanceStatus = "partial_attendance";
  } else if (earlyDepartureMinutes > 0) {
    attendanceStatus = "early_departure";
  } else if (lateMinutes > 0) {
    attendanceStatus = "late_arrival";
  } else if (shortMinutes > 0) {
    attendanceStatus = "partial_attendance";
  }

  const payrollEligible =
    verificationStatus === "verified" &&
    !input.hasPendingCorrection &&
    !(input.duplicateCheckIns && input.duplicateCheckIns > 1) &&
    !input.hasOverlapConflict;

  return {
    dutyDate: input.dutyDate,
    scheduledStartAt,
    scheduledEndAt,
    scheduledDurationMinutes,
    scheduledBreakMinutes,
    scheduledPayableMinutes,
    actualElapsedMinutes,
    applicableBreakMinutes,
    actualWorkingMinutes,
    regularPayableMinutes: verificationStatus === "verified" ? regularPayableMinutes : 0,
    shortMinutes,
    lateMinutes,
    earlyDepartureMinutes,
    potentialOvertimeMinutes,
    approvedOvertimeMinutes: verificationStatus === "verified" ? approvedOvertimeMinutes : 0,
    paidLeaveMinutes: 0,
    unpaidLeaveMinutes: 0,
    attendanceStatus,
    verificationStatus,
    payrollEligible,
    exceptionCode,
    exceptionDetails,
  };
}

export type TimesheetSyncSummary = {
  processed: number;
  createdOrUpdated: number;
  skippedFinalized: number;
  dates: string[];
};

export type RecalcQueueInput = {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  employeeId?: string | null;
  shiftId?: string | null;
  dutyDate: string;
  sourceEvent: string;
  sourceEntityId?: string | null;
};

/**
 * Canonical scoped attendance-period lock lookup.
 * Uses explicit branch precedence over org-wide periods and isolates data scopes (`production` vs `test`).
 */
export async function isAttendancePeriodFinalizedForScope(params: {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  periodMonth: string;
}): Promise<{ finalized: boolean; periodId: string | null; status: string | null; scopeLevel: "branch" | "org" | null }> {
  const rows = (await db
    .prepare(
      `SELECT id, branch_id, status
       FROM attendance_periods
       WHERE organization_id = ?
         AND data_scope = ?
         AND period_month = ?
         AND (branch_id IS NULL OR branch_id = ?)`,
    )
    .all(params.organizationId, params.dataScope, params.periodMonth, params.branchId ?? "")) as Array<{
    id: string;
    branch_id: string | null;
    status: string;
  }>;

  if (rows.length === 0) {
    return { finalized: false, periodId: null, status: null, scopeLevel: null };
  }

  const branchRow = params.branchId ? rows.find((r) => r.branch_id === params.branchId) : undefined;
  const effective = branchRow || rows.find((r) => !r.branch_id) || rows[0];
  return {
    finalized: effective.status === "finalized",
    periodId: effective.id,
    status: effective.status,
    scopeLevel: branchRow ? "branch" : "org",
  };
}

/**
 * Enqueues a dirty duty-date recalculation inside the caller's transaction so commits
 * and recalculation queue creation remain atomic across late approvals, corrections, OT & leave.
 */
export async function enqueueTimesheetRecalculation(input: RecalcQueueInput): Promise<void> {
  const dutyDate = String(input.dutyDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dutyDate)) return;
  const periodMonth = dutyDate.slice(0, 7);
  const empKey = input.employeeId || "ALL";
  const dedupeKey = `${input.organizationId}:${input.dataScope}:${dutyDate}:${empKey}`;
  const ts = nowIso();

  await db
    .prepare(
      `INSERT INTO timesheet_recalc_queue (
         id, dedupe_key, organization_id, branch_id, data_scope, employee_id, shift_id,
         duty_date, period_month, source_event, source_entity_id, status, attempts,
         next_retry_at, last_error, enqueued_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, NULL, ?)
       ON CONFLICT (dedupe_key) DO UPDATE SET
         shift_id = COALESCE(excluded.shift_id, timesheet_recalc_queue.shift_id),
         source_event = excluded.source_event,
         source_entity_id = COALESCE(excluded.source_entity_id, timesheet_recalc_queue.source_entity_id),
         status = 'pending',
         next_retry_at = NULL,
         last_error = NULL,
         enqueued_at = excluded.enqueued_at`,
    )
    .run(
      id("trq_"),
      dedupeKey,
      input.organizationId,
      input.branchId ?? null,
      input.dataScope,
      input.employeeId ?? null,
      input.shiftId ?? null,
      dutyDate,
      periodMonth,
      input.sourceEvent,
      input.sourceEntityId ?? null,
      ts,
    );
}

type ComputedShiftRow = {
  sh: any;
  dutyDate: string;
  bizKey: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  metrics: ShiftAttendanceCalcOutput;
};

async function computeTimesheetRowsFromSources(params: {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  fromDate: string;
  toDate: string;
  employeeIds?: string[];
  dutyDates?: string[];
  graceWindowMinutes?: number;
  timezone?: string;
  now?: Date;
}): Promise<ComputedShiftRow[]> {
  const now = params.now || new Date();
  const tz = params.timezone || "Asia/Kolkata";
  const graceWindowMinutes = Math.max(0, Number(params.graceWindowMinutes ?? 120));
  const branchClause = params.branchId ? " AND e.branch_id = ?" : "";
  const branchParam = params.branchId ? [params.branchId] : [];
  const empFilterClause =
    params.employeeIds && params.employeeIds.length > 0
      ? ` AND sh.employee_id IN (${params.employeeIds.map(() => "?").join(",")})`
      : "";
  const empFilterParams = params.employeeIds && params.employeeIds.length > 0 ? params.employeeIds : [];
  const dateFilterClause =
    params.dutyDates && params.dutyDates.length > 0
      ? ` AND sh.shift_date IN (${params.dutyDates.map(() => "?").join(",")})`
      : ` AND sh.shift_date >= ? AND sh.shift_date <= ?`;
  const dateFilterParams =
    params.dutyDates && params.dutyDates.length > 0 ? params.dutyDates : [params.fromDate, params.toDate];

  const shifts = (await db
    .prepare(
      `SELECT sh.*, e.branch_id, e.data_scope as emp_scope, s.client_id,
              COALESCE(sh.deployment_id, (
                SELECT d2.id FROM deployments d2
                WHERE d2.employee_id = sh.employee_id
                  AND d2.site_id = sh.site_id
                  AND d2.start_date <= sh.shift_date
                  AND (d2.end_date IS NULL OR d2.end_date >= sh.shift_date)
                ORDER BY CASE WHEN d2.status = 'active' THEN 0 ELSE 1 END, d2.created_at DESC
                LIMIT 1
              )) as deployment_id,
              CASE WHEN sh.management_mode IN ('admin_managed', 'not_assigned') THEN NULL ELSE COALESCE(sh.supervisor_id, (
                SELECT d2.supervisor_id FROM deployments d2
                WHERE d2.employee_id = sh.employee_id
                  AND d2.site_id = sh.site_id
                  AND d2.start_date <= sh.shift_date
                  AND (d2.end_date IS NULL OR d2.end_date >= sh.shift_date)
                ORDER BY CASE WHEN d2.status = 'active' THEN 0 ELSE 1 END, d2.created_at DESC
                LIMIT 1
              )) END as resolved_sup_id
       FROM shifts sh
       JOIN employees e ON e.id = sh.employee_id
       JOIN client_sites s ON s.id = sh.site_id
       WHERE e.organization_id = ?
         AND e.data_scope = ?
         ${dateFilterClause}${branchClause}${empFilterClause}
       ORDER BY sh.shift_date ASC, sh.start_time ASC`,
    )
    .all(params.organizationId, params.dataScope, ...dateFilterParams, ...branchParam, ...empFilterParams)) as Array<any>;

  if (shifts.length === 0) return [];

  const minShiftDate = String(shifts[0].shift_date).slice(0, 10);
  const maxShiftDate = String(shifts[shifts.length - 1].shift_date).slice(0, 10);
  const paddedEnd = addDaysIso(maxShiftDate, 1);

  const attRows = (await db
    .prepare(
      `SELECT a.*, e.branch_id
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       WHERE e.organization_id = ?
         AND e.data_scope = ?
         AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) >= ?
         AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) <= ?${branchClause}
       ORDER BY a.recorded_at ASC`,
    )
    .all(params.organizationId, params.dataScope, minShiftDate, paddedEnd, ...branchParam)) as Array<any>;

  const holidays = (await db
    .prepare(
      `SELECT holiday_date, holiday_type, branch_id FROM holidays
       WHERE organization_id = ? AND status = 'active'
         AND holiday_date >= ? AND holiday_date <= ?`,
    )
    .all(params.organizationId, minShiftDate, maxShiftDate)) as Array<{
    holiday_date: string;
    holiday_type: string;
    branch_id: string | null;
  }>;

  const leaveRows = (await db
    .prepare(
      `SELECT lr.employee_id, lr.start_date, lr.end_date, lr.status, lt.code as leave_code, lt.name as leave_name
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       LEFT JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE e.organization_id = ? AND e.data_scope = ?
         AND lr.status = 'approved'
         AND lr.start_date <= ? AND lr.end_date >= ?`,
    )
    .all(params.organizationId, params.dataScope, maxShiftDate, minShiftDate)) as Array<any>;

  const corrections = (await db
    .prepare(
      `SELECT ac.id, ac.employee_id, ac.shift_date, ac.shift_id, ac.attendance_id, ac.status,
              ac.proposed_status, ac.proposed_check_in_at, ac.proposed_check_out_at,
              ac.reviewed_at, ac.created_at
       FROM attendance_corrections ac
       JOIN employees e ON e.id = ac.employee_id
       WHERE e.organization_id = ? AND e.data_scope = ? AND ac.status IN ('pending', 'approved')
       ORDER BY COALESCE(ac.reviewed_at, ac.created_at) DESC, ac.id DESC`,
    )
    .all(params.organizationId, params.dataScope)) as Array<any>;

  const otRequests = (await db
    .prepare(
      `SELECT o.id, o.employee_id, o.shift_date, o.shift_id, o.status, o.approved_hours
       FROM overtime_requests o
       JOIN employees e ON e.id = o.employee_id
       WHERE e.organization_id = ? AND e.data_scope = ?
         AND o.shift_date >= ? AND o.shift_date <= ?
       ORDER BY o.created_at ASC, o.id ASC`,
    )
    .all(params.organizationId, params.dataScope, minShiftDate, maxShiftDate)) as Array<any>;

  const usedOvertimeIds = new Set<string>();

  const checkOutsByCheckInId = new Map<string, any>();
  const orphanCheckOutsByShiftId = new Map<string, any[]>();
  const orphanCheckOutsByEmpDateSite = new Map<string, any[]>();
  const checkInsByShiftId = new Map<string, any[]>();
  const checkInsByEmpDateSite = new Map<string, any[]>();
  const usedCheckInIds = new Set<string>();

  for (const row of attRows) {
    if (row.type === "check_out" && row.check_in_id) {
      checkOutsByCheckInId.set(row.check_in_id, row);
    } else if (row.type === "check_out" && !row.check_in_id) {
      if (row.shift_id) {
        const list = orphanCheckOutsByShiftId.get(row.shift_id) || [];
        list.push(row);
        orphanCheckOutsByShiftId.set(row.shift_id, list);
      }
      const d = String(row.duty_date || String(row.recorded_at).slice(0, 10)).slice(0, 10);
      const key = `${row.employee_id}:${d}:${row.site_id}`;
      const list = orphanCheckOutsByEmpDateSite.get(key) || [];
      list.push(row);
      orphanCheckOutsByEmpDateSite.set(key, list);
    } else if (row.type === "check_in") {
      if (row.shift_id) {
        const list = checkInsByShiftId.get(row.shift_id) || [];
        list.push(row);
        checkInsByShiftId.set(row.shift_id, list);
      }
      const d = String(row.duty_date || String(row.recorded_at).slice(0, 10)).slice(0, 10);
      const key = `${row.employee_id}:${d}:${row.site_id}`;
      const list = checkInsByEmpDateSite.get(key) || [];
      list.push(row);
      checkInsByEmpDateSite.set(key, list);
    }
  }

  const results: ComputedShiftRow[] = [];
  for (const sh of shifts) {
    const dutyDate = String(sh.shift_date).slice(0, 10);
    const bizKey = `shift:${sh.id}`;

    // Strict check-in resolution: match ONLY this shift OR unlinked check-ins of exact dutyDate
    const directCheckIns = (checkInsByShiftId.get(sh.id) || []).filter((ci) => !usedCheckInIds.has(ci.id));
    const fallbackKey = `${sh.employee_id}:${dutyDate}:${sh.site_id}`;
    const fallbackCheckIns = directCheckIns.length
      ? directCheckIns
      : (checkInsByEmpDateSite.get(fallbackKey) || []).filter((ci) => !ci.shift_id && !usedCheckInIds.has(ci.id));

    const checkIn = fallbackCheckIns[0] || null;
    if (checkIn) usedCheckInIds.add(checkIn.id);
    const orphanCheckOut = !checkIn
      ? (orphanCheckOutsByShiftId.get(sh.id) || [])[0] ||
        (orphanCheckOutsByEmpDateSite.get(fallbackKey) || []).find((co) => !co.shift_id) ||
        null
      : null;
    const checkOut = checkIn ? checkOutsByCheckInId.get(checkIn.id) || null : orphanCheckOut;

    const matchingHoliday = holidays.find(
      (h) => h.holiday_date === dutyDate && (!h.branch_id || h.branch_id === sh.branch_id),
    );
    const matchingLeave = leaveRows.find(
      (l) => l.employee_id === sh.employee_id && l.start_date <= dutyDate && l.end_date >= dutyDate,
    );
    const leaveCode = String(matchingLeave?.leave_code || "").toUpperCase();
    const leaveStatus = matchingLeave
      ? leaveCode === "LWP" || leaveCode === "UNPAID"
        ? "approved_unpaid"
        : "approved_paid"
      : null;

    const empCorrections = corrections.filter(
      (c) =>
        c.employee_id === sh.employee_id &&
        ((c.shift_id && c.shift_id === sh.id) ||
          (!c.shift_id && c.shift_date === dutyDate) ||
          (checkIn && c.attendance_id === checkIn.id)),
    );
    const pendingCorr = empCorrections.some((c) => c.status === "pending");
    const approvedCorr = empCorrections.find((c) => c.status === "approved");

    // NEVER substitute scheduled shift start/end times silently — require explicit confirmed timestamps.
    const finalCheckInAt =
      (approvedCorr?.proposed_check_in_at as string | undefined) || checkIn?.recorded_at || null;
    const effectiveCheckOutAt =
      (approvedCorr?.proposed_check_out_at as string | undefined) || checkOut?.recorded_at || null;

    let effectiveCiStatus = checkIn?.validation_status || null;
    let effectiveCoStatus = checkOut?.validation_status || null;
    if (approvedCorr) {
      if (approvedCorr.proposed_check_in_at) effectiveCiStatus = "validated";
      if (approvedCorr.proposed_check_out_at) effectiveCoStatus = "validated";
    }

    // Prevent allocating one overtime request to multiple shifts on the same day
    const empDayOt = otRequests.filter((o) => {
      if (o.employee_id !== sh.employee_id || o.shift_date !== dutyDate) return false;
      if (o.shift_id) return o.shift_id === sh.id;
      return !usedOvertimeIds.has(o.id);
    });
    for (const o of empDayOt) {
      if (!o.shift_id && o.status === "approved") usedOvertimeIds.add(o.id);
    }
    const approvedOvertimeMinutes = Math.round(
      empDayOt
        .filter((o) => o.status === "approved")
        .reduce((acc, o) => acc + Number(o.approved_hours || 0) * 60, 0),
    );
    const hasPendingOvertimeRequest = empDayOt.some((o) => o.status === "pending");

    const workingDays = (() => {
      try {
        const parsed = JSON.parse(String(sh.working_days || "[1,2,3,4,5,6,0]"));
        return Array.isArray(parsed) ? parsed.map(Number) : [1, 2, 3, 4, 5, 6, 0];
      } catch {
        return [1, 2, 3, 4, 5, 6, 0];
      }
    })();
    const dayOfWeek = new Date(`${dutyDate}T00:00:00Z`).getUTCDay();
    const isWeeklyOff = !workingDays.includes(dayOfWeek);

    const metrics = computeShiftAttendanceMetrics({
      dutyDate,
      scheduledStartTime: sh.start_time,
      scheduledEndTime: sh.end_time,
      scheduledBreakMinutes: Number(sh.break_minutes || 0),
      checkInIso: finalCheckInAt,
      checkOutIso: effectiveCheckOutAt,
      checkInVerificationStatus: effectiveCiStatus,
      checkOutVerificationStatus: effectiveCoStatus,
      checkInSource: checkIn?.source || null,
      shiftStatus: sh.status,
      isWeeklyOff,
      holidayType: matchingHoliday ? (matchingHoliday.holiday_type === "unpaid" ? "unpaid" : "paid") : null,
      leaveStatus,
      hasPendingCorrection: pendingCorr,
      approvedOvertimeMinutes,
      hasPendingOvertimeRequest,
      duplicateCheckIns: fallbackCheckIns.length,
      approvedCorrectionMissingTimestamps: Boolean(
        approvedCorr && approvedCorr.proposed_status === "present" && (!finalCheckInAt || !effectiveCheckOutAt),
      ),
      graceWindowMinutes,
      timezone: tz,
      now,
    });

    results.push({
      sh,
      dutyDate,
      bizKey,
      checkInAt: finalCheckInAt,
      checkOutAt: effectiveCheckOutAt,
      metrics,
    });
  }
  return results;
}

/**
 * Idempotently builds/recalculates shift-wise `daily_timesheets` rows for a scope & date range or specific dates/employees.
 * Preserves finalized rows (`is_finalized = 1`), avoids N+1 loops via upfront range queries.
 */
export async function syncDailyTimesheetsForScope(params: {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  fromDate: string;
  toDate: string;
  employeeIds?: string[];
  dutyDates?: string[];
  graceWindowMinutes?: number;
  timezone?: string;
  now?: Date;
}): Promise<TimesheetSyncSummary> {
  const computedRows = await computeTimesheetRowsFromSources(params);
  const queryStart =
    params.dutyDates && params.dutyDates.length > 0 ? [...params.dutyDates].sort()[0] : params.fromDate;
  const queryEnd =
    params.dutyDates && params.dutyDates.length > 0 ? [...params.dutyDates].sort().slice(-1)[0] : params.toDate;

  const existingSheets = (await db
    .prepare(
      `SELECT unique_business_key, is_finalized FROM daily_timesheets
       WHERE organization_id = ? AND data_scope = ?
         AND duty_date >= ? AND duty_date <= ?`,
    )
    .all(params.organizationId, params.dataScope, queryStart, queryEnd)) as Array<{
    unique_business_key: string;
    is_finalized: number;
  }>;

  const finalizedKeys = new Set(existingSheets.filter((s) => s.is_finalized === 1).map((s) => s.unique_business_key));

  let processed = 0;
  let createdOrUpdated = 0;
  let skippedFinalized = 0;
  const tsNow = nowIso();
  const touchedDates = new Set<string>();

  for (const item of computedRows) {
    processed += 1;
    touchedDates.add(item.dutyDate);
    if (finalizedKeys.has(item.bizKey)) {
      skippedFinalized += 1;
      continue;
    }

    const { sh, dutyDate, bizKey, checkInAt, checkOutAt, metrics } = item;
    await db
      .prepare(
        `INSERT INTO daily_timesheets (
           id, unique_business_key, organization_id, branch_id, employee_id, client_id, site_id,
           deployment_id, supervisor_id, shift_id, duty_date, scheduled_start_at, scheduled_end_at,
           scheduled_duration_minutes, scheduled_break_minutes, scheduled_payable_minutes,
           actual_check_in_at, actual_check_out_at, actual_elapsed_minutes, applicable_break_minutes,
           actual_working_minutes, regular_payable_minutes, short_minutes, late_minutes,
           early_departure_minutes, potential_overtime_minutes, approved_overtime_minutes,
           paid_leave_minutes, unpaid_leave_minutes, attendance_status, verification_status,
           payroll_eligible, exception_code, exception_details, data_scope, is_finalized,
           calculation_version, source_version, last_calculated_at, updated_at
         ) VALUES (
           ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 2, 1, ?, ?
         )
         ON CONFLICT (unique_business_key) DO UPDATE SET
           client_id = excluded.client_id,
           site_id = excluded.site_id,
           deployment_id = excluded.deployment_id,
           supervisor_id = excluded.supervisor_id,
           scheduled_start_at = excluded.scheduled_start_at,
           scheduled_end_at = excluded.scheduled_end_at,
           scheduled_duration_minutes = excluded.scheduled_duration_minutes,
           scheduled_break_minutes = excluded.scheduled_break_minutes,
           scheduled_payable_minutes = excluded.scheduled_payable_minutes,
           actual_check_in_at = excluded.actual_check_in_at,
           actual_check_out_at = excluded.actual_check_out_at,
           actual_elapsed_minutes = excluded.actual_elapsed_minutes,
           applicable_break_minutes = excluded.applicable_break_minutes,
           actual_working_minutes = excluded.actual_working_minutes,
           regular_payable_minutes = excluded.regular_payable_minutes,
           short_minutes = excluded.short_minutes,
           late_minutes = excluded.late_minutes,
           early_departure_minutes = excluded.early_departure_minutes,
           potential_overtime_minutes = excluded.potential_overtime_minutes,
           approved_overtime_minutes = excluded.approved_overtime_minutes,
           paid_leave_minutes = excluded.paid_leave_minutes,
           unpaid_leave_minutes = excluded.unpaid_leave_minutes,
           attendance_status = excluded.attendance_status,
           verification_status = excluded.verification_status,
           payroll_eligible = excluded.payroll_eligible,
           exception_code = excluded.exception_code,
           exception_details = excluded.exception_details,
           calculation_version = 2,
           source_version = COALESCE(daily_timesheets.source_version, 1) + 1,
           last_calculated_at = excluded.last_calculated_at,
           updated_at = excluded.updated_at
         WHERE daily_timesheets.is_finalized = 0`,
      )
      .run(
        id("dts_"),
        bizKey,
        params.organizationId,
        sh.branch_id ?? null,
        sh.employee_id,
        sh.client_id ?? null,
        sh.site_id,
        sh.deployment_id ?? null,
        sh.resolved_sup_id ?? null,
        sh.id,
        dutyDate,
        metrics.scheduledStartAt,
        metrics.scheduledEndAt,
        metrics.scheduledDurationMinutes,
        metrics.scheduledBreakMinutes,
        metrics.scheduledPayableMinutes,
        checkInAt,
        checkOutAt,
        metrics.actualElapsedMinutes,
        metrics.applicableBreakMinutes,
        metrics.actualWorkingMinutes,
        metrics.regularPayableMinutes,
        metrics.shortMinutes,
        metrics.lateMinutes,
        metrics.earlyDepartureMinutes,
        metrics.potentialOvertimeMinutes,
        metrics.approvedOvertimeMinutes,
        metrics.paidLeaveMinutes,
        metrics.unpaidLeaveMinutes,
        metrics.attendanceStatus,
        metrics.verificationStatus,
        metrics.payrollEligible ? 1 : 0,
        metrics.exceptionCode,
        metrics.exceptionDetails,
        params.dataScope,
        tsNow,
        tsNow,
      );
    createdOrUpdated += 1;
  }

  return {
    processed,
    createdOrUpdated,
    skippedFinalized,
    dates: Array.from(touchedDates).sort(),
  };
}

/**
 * Processes durable dirty recalculation queue across ALL historical dates/months
 * (not limited to 7 days) within bounded execution batches and time budgets.
 */
export async function processDirtyTimesheetQueue(params: {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  graceWindowMinutes?: number;
  timezone?: string;
  maxItems?: number;
  timeBudgetMs?: number;
  now?: Date;
}): Promise<{
  processedItems: number;
  failedItems: number;
  remainingPending: number;
  affectedMonths: string[];
}> {
  const now = params.now || new Date();
  const limit = Math.max(1, Number(params.maxItems ?? 200));
  const budgetMs = Math.max(500, Number(params.timeBudgetMs ?? 12_000));
  const startMs = Date.now();
  const nowStr = now.toISOString();

  const branchClause = params.branchId ? " AND COALESCE(branch_id, '') = ?" : "";
  const branchParam = params.branchId ? [params.branchId] : [];
  const staleCutoffIso = new Date(now.getTime() - 5 * 60_000).toISOString();

  // Recover stale 'processing' items left behind by crashed/timed-out workers
  await db
    .prepare(
      `UPDATE timesheet_recalc_queue
       SET status = 'pending'
       WHERE organization_id = ?
         AND data_scope = ?${branchClause}
         AND status = 'processing'
         AND enqueued_at <= ?`,
    )
    .run(params.organizationId, params.dataScope, ...branchParam, staleCutoffIso);

  const candidateItems = (await db
    .prepare(
      `SELECT * FROM timesheet_recalc_queue
       WHERE organization_id = ?
         AND data_scope = ?${branchClause}
         AND status IN ('pending', 'failed')
         AND (next_retry_at IS NULL OR next_retry_at <= ?)
       ORDER BY duty_date ASC, enqueued_at ASC
       LIMIT ?`,
    )
    .all(params.organizationId, params.dataScope, ...branchParam, nowStr, limit)) as Array<any>;

  if (candidateItems.length === 0) {
    return { processedItems: 0, failedItems: 0, remainingPending: 0, affectedMonths: [] };
  }

  // Atomically claim items while recording exact `enqueued_at` version so mid-flight events are never lost
  const items: Array<any> = [];
  for (const cand of candidateItems) {
    const claimed = await db
      .prepare(
        `UPDATE timesheet_recalc_queue
         SET status = 'processing'
         WHERE id = ? AND status IN ('pending', 'failed') AND enqueued_at = ?`,
      )
      .run(cand.id, cand.enqueued_at);
    if (claimed.changes === 1) {
      items.push(cand);
    }
  }

  if (items.length === 0) {
    return { processedItems: 0, failedItems: 0, remainingPending: 0, affectedMonths: [] };
  }

  const affectedMonths = new Set<string>();
  let processedItems = 0;
  let failedItems = 0;

  // Group claimed entries by period_month for efficient batch query without N+1 per shift
  const byMonth = new Map<string, any[]>();
  for (const item of items) {
    const arr = byMonth.get(item.period_month) || [];
    arr.push(item);
    byMonth.set(item.period_month, arr);
  }

  for (const [periodMonth, monthItems] of byMonth.entries()) {
    if (Date.now() - startMs >= budgetMs) {
      for (const qi of monthItems) {
        await db
          .prepare(
            `UPDATE timesheet_recalc_queue
             SET status = 'pending'
             WHERE id = ? AND status = 'processing' AND enqueued_at = ?`,
          )
          .run(qi.id, qi.enqueued_at);
      }
      break;
    }

    const periodLock = await isAttendancePeriodFinalizedForScope({
      organizationId: params.organizationId,
      branchId: params.branchId ?? null,
      dataScope: params.dataScope,
      periodMonth,
    });

    if (periodLock.finalized) {
      // Do NOT silently modify finalized periods or silently discard: mark visible as deferred_finalized for supplementary adjustment
      const ts = nowIso();
      for (const qi of monthItems) {
        await db
          .prepare(
            `UPDATE timesheet_recalc_queue
             SET status = 'deferred_finalized',
                 processed_at = ?,
                 last_error = 'Historical period finalized — requires authorized supplementary adjustment workflow'
             WHERE id = ? AND status = 'processing' AND enqueued_at = ?`,
          )
          .run(ts, qi.id, qi.enqueued_at);
        processedItems += 1;
      }
      continue;
    }

    try {
      const dutyDates = Array.from(new Set(monthItems.map((m) => String(m.duty_date).slice(0, 10))));
      const empIds = monthItems.every((m) => Boolean(m.employee_id))
        ? Array.from(new Set(monthItems.map((m) => String(m.employee_id))))
        : undefined;

      await syncDailyTimesheetsForScope({
        organizationId: params.organizationId,
        branchId: params.branchId ?? null,
        dataScope: params.dataScope,
        fromDate: dutyDates.sort()[0],
        toDate: dutyDates.sort().slice(-1)[0],
        dutyDates,
        employeeIds: empIds,
        graceWindowMinutes: params.graceWindowMinutes,
        timezone: params.timezone,
        now,
      });

      const ts = nowIso();
      for (const qi of monthItems) {
        await db
          .prepare(
            `UPDATE timesheet_recalc_queue
             SET status = 'completed', processed_at = ?, last_error = NULL
             WHERE id = ? AND status = 'processing' AND enqueued_at = ?`,
          )
          .run(ts, qi.id, qi.enqueued_at);
        processedItems += 1;
      }
      affectedMonths.add(periodMonth);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const retryAt = new Date(now.getTime() + 60_000).toISOString();
      for (const qi of monthItems) {
        await db
          .prepare(
            `UPDATE timesheet_recalc_queue
             SET status = 'failed', attempts = attempts + 1, next_retry_at = ?, last_error = ?
             WHERE id = ? AND status = 'processing' AND enqueued_at = ?`,
          )
          .run(retryAt, errMsg.slice(0, 300), qi.id, qi.enqueued_at);
        failedItems += 1;
      }
    }
  }

  const remRow = (await db
    .prepare(
      `SELECT COUNT(*) as c FROM timesheet_recalc_queue
       WHERE organization_id = ? AND data_scope = ?${branchClause} AND status IN ('pending', 'failed', 'processing')`,
    )
    .get(params.organizationId, params.dataScope, ...branchParam)) as { c: number } | undefined;

  return {
    processedItems,
    failedItems,
    remainingPending: Number(remRow?.c || 0),
    affectedMonths: Array.from(affectedMonths).sort(),
  };
}

export type MonthlyReadinessReport = {
  periodMonth: string;
  organizationId: string;
  branchId: string | null;
  dataScope: DataScope;
  totalCalendarDays: number;
  employeesEvaluated: number;
  readyEmployees: number;
  blockedEmployees: number;
  pendingVerifications: number;
  unresolvedExceptions: number;
  pendingCorrections: number;
  pendingOvertimeApprovals: number;
  activeOrInGraceShifts: number;
  missingSalaryStructures: number;
  policyMissingOrUnvalidated: boolean;
  readinessPercentage: number;
  isReadyForFinalization: boolean;
  blockers: Array<{ code: string; count: number; message: string }>;
};

/**
 * Aggregates shift-wise `daily_timesheets` into `monthly_attendance_summaries` for a month & scope,
 * distinct-counting duty dates across multi-shift days and computing finalization blockers.
 */
export async function aggregateMonthlyAttendance(params: {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  periodMonth: string;
  graceWindowMinutes?: number;
  timezone?: string;
  dryRun?: boolean;
  now?: Date;
}): Promise<MonthlyReadinessReport> {
  const now = params.now || new Date();
  const totalCalendarDays = getDaysInMonth(params.periodMonth);
  const monthStart = `${params.periodMonth}-01`;
  const monthEnd = `${params.periodMonth}-${String(totalCalendarDays).padStart(2, "0")}`;
  const graceWindowMinutes = Math.max(0, Number(params.graceWindowMinutes ?? 120));

  const branchClause = params.branchId ? " AND e.branch_id = ?" : "";
  const branchParam = params.branchId ? [params.branchId] : [];

  const employees = (await db
    .prepare(
      `SELECT e.id, e.branch_id, e.designation, e.status, e.hire_date, e.exit_date
       FROM employees e
       WHERE e.organization_id = ?
         AND e.data_scope = ?
         AND e.status IN ('active', 'terminated', 'resigned', 'notice')${branchClause}
       ORDER BY e.full_name ASC`,
    )
    .all(params.organizationId, params.dataScope, ...branchParam)) as Array<any>;

  // In dry-run mode calculate directly from live source records (never persist or read stale summaries)
  let timesheets: Array<any>;
  if (params.dryRun) {
    const liveRows = await computeTimesheetRowsFromSources({
      organizationId: params.organizationId,
      branchId: params.branchId ?? null,
      dataScope: params.dataScope,
      fromDate: monthStart,
      toDate: monthEnd,
      graceWindowMinutes,
      timezone: params.timezone || "Asia/Kolkata",
      now,
    });
    timesheets = liveRows.map((item) => ({
      employee_id: item.sh.employee_id,
      duty_date: item.dutyDate,
      scheduled_payable_minutes: item.metrics.scheduledPayableMinutes,
      actual_working_minutes: item.metrics.actualWorkingMinutes,
      regular_payable_minutes: item.metrics.regularPayableMinutes,
      short_minutes: item.metrics.shortMinutes,
      approved_overtime_minutes: item.metrics.approvedOvertimeMinutes,
      paid_leave_minutes: item.metrics.paidLeaveMinutes,
      actual_check_in_at: item.checkInAt,
      actual_check_out_at: item.checkOutAt,
      scheduled_end_at: item.metrics.scheduledEndAt,
      attendance_status: item.metrics.attendanceStatus,
      verification_status: item.metrics.verificationStatus,
      payroll_eligible: item.metrics.payrollEligible ? 1 : 0,
      exception_code: item.metrics.exceptionCode,
    }));
  } else {
    timesheets = (await db
      .prepare(
        `SELECT * FROM daily_timesheets
         WHERE organization_id = ? AND data_scope = ?
           AND duty_date >= ? AND duty_date <= ?`,
      )
      .all(params.organizationId, params.dataScope, monthStart, monthEnd)) as Array<any>;
  }

  const branchQueueFilter = params.branchId ? " AND COALESCE(branch_id, '') = ?" : "";
  const pendingQueueRow = (await db
    .prepare(
      `SELECT COUNT(*) as c FROM timesheet_recalc_queue
       WHERE organization_id = ? AND data_scope = ? AND period_month = ?${branchQueueFilter} AND status IN ('pending', 'failed', 'processing')`,
    )
    .get(params.organizationId, params.dataScope, params.periodMonth, ...branchParam)) as { c: number } | undefined;
  const pendingRecalcQueueCount = Number(pendingQueueRow?.c || 0);

  const pendingManualRow = (await db
    .prepare(
      `SELECT COUNT(*) as c FROM attendance_manual_requests amr
       JOIN employees e ON e.id = amr.employee_id
       WHERE e.organization_id = ?
         AND e.data_scope = ?${branchClause}
         AND amr.status = 'pending'
         AND COALESCE(amr.duty_date, substr(amr.reported_at, 1, 10)) >= ?
         AND COALESCE(amr.duty_date, substr(amr.reported_at, 1, 10)) <= ?`,
    )
    .get(params.organizationId, params.dataScope, ...branchParam, monthStart, monthEnd)) as { c: number } | undefined;
  const pendingManualRequestCount = Number(pendingManualRow?.c || 0);

  const structures = (await db
    .prepare(
      `SELECT id, organization_id, employee_id, designation, effective_from, effective_to, status
       FROM salary_structures
       WHERE status = 'active' AND (organization_id IS NULL OR organization_id = ?)`,
    )
    .all(params.organizationId)) as Array<any>;

  const activePolicy = (await db
    .prepare(
      `SELECT * FROM payroll_policies WHERE organization_id = ? AND status = 'active' ORDER BY policy_version DESC LIMIT 1`,
    )
    .get(params.organizationId)) as Record<string, any> | undefined;

  const holidays = (await db
    .prepare(
      `SELECT holiday_date, holiday_type, branch_id FROM holidays
       WHERE organization_id = ? AND status = 'active'
         AND holiday_date >= ? AND holiday_date <= ?`,
    )
    .all(params.organizationId, monthStart, monthEnd)) as Array<any>;

  const leaves = (await db
    .prepare(
      `SELECT lr.employee_id, lr.start_date, lr.end_date, lt.code as leave_code
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       LEFT JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE e.organization_id = ? AND e.data_scope = ?
         AND lr.status = 'approved'
         AND lr.start_date <= ? AND lr.end_date >= ?`,
    )
    .all(params.organizationId, params.dataScope, monthEnd, monthStart)) as Array<any>;

  const tsByEmp = new Map<string, any[]>();
  for (const row of timesheets) {
    const arr = tsByEmp.get(row.employee_id) || [];
    arr.push(row);
    tsByEmp.set(row.employee_id, arr);
  }

  let readyEmployees = 0;
  let blockedEmployees = 0;
  let totalPendingVerifications = 0;
  let totalUnresolvedExceptions = 0;
  let totalPendingCorrections = 0;
  let totalPendingOvertime = 0;
  let activeOrInGraceShifts = 0;
  let missingSalaryStructures = 0;

  const tsNow = nowIso();

  for (const emp of employees) {
    const hireDate = emp.hire_date ? String(emp.hire_date).slice(0, 10) : monthStart;
    const exitDate = emp.exit_date ? String(emp.exit_date).slice(0, 10) : monthEnd;
    if (hireDate > monthEnd || exitDate < monthStart) continue;

    const rows = tsByEmp.get(emp.id) || [];
    const scheduledDates = new Set<string>();
    const verifiedPresentDates = new Set<string>();
    const partialDates = new Set<string>();
    const absentDates = new Set<string>();
    const weeklyOffDates = new Set<string>();
    const holidayDates = new Set<string>();
    const paidLeaveDates = new Set<string>();
    const unpaidLeaveDates = new Set<string>();

    let scheduledShifts = 0;
    let completedShifts = 0;
    let scheduledPayableMinutes = 0;
    let actualWorkingMinutes = 0;
    let verifiedRegularPayableMinutes = 0;
    let shortMinutes = 0;
    let approvedOvertimeMinutes = 0;
    let paidNonWorkingMinutes = 0;
    let empUnresolved = 0;
    let empPendingVer = 0;
    let empPendingCorr = 0;
    let empPendingOt = 0;
    let empInProgress = 0;

    for (const r of rows) {
      if (r.attendance_status === "cancelled_shift") continue;
      scheduledShifts += 1;
      scheduledDates.add(r.duty_date);
      scheduledPayableMinutes += Number(r.scheduled_payable_minutes || 0);
      actualWorkingMinutes += Number(r.actual_working_minutes || 0);
      verifiedRegularPayableMinutes += Number(r.regular_payable_minutes || 0);
      shortMinutes += Number(r.short_minutes || 0);
      approvedOvertimeMinutes += Number(r.approved_overtime_minutes || 0);

      if (r.actual_check_in_at && r.actual_check_out_at) {
        completedShifts += 1;
      }

      if (r.verification_status === "pending" && (r.actual_check_in_at || r.attendance_status === "pending_verification")) {
        empPendingVer += 1;
      }
      if (r.attendance_status === "pending_correction") empPendingCorr += 1;
      if (r.attendance_status === "pending_overtime") empPendingOt += 1;
      if (r.attendance_status === "scheduled" && r.scheduled_end_at) {
        const endPlusGrace = Date.parse(r.scheduled_end_at) + graceWindowMinutes * 60_000;
        if (now.getTime() < endPlusGrace) empInProgress += 1;
      }

      if (r.payroll_eligible === 1 && r.verification_status === "verified") {
        if (r.attendance_status === "partial_attendance" || Number(r.short_minutes || 0) > 0) {
          partialDates.add(r.duty_date);
        }
        verifiedPresentDates.add(r.duty_date);
      } else if (r.attendance_status === "absent") {
        absentDates.add(r.duty_date);
      } else if (r.attendance_status === "weekly_off") {
        weeklyOffDates.add(r.duty_date);
      } else if (r.attendance_status === "paid_holiday") {
        holidayDates.add(r.duty_date);
        paidNonWorkingMinutes += Number(r.paid_leave_minutes || 0);
      } else if (r.attendance_status === "approved_paid_leave") {
        paidLeaveDates.add(r.duty_date);
        paidNonWorkingMinutes += Number(r.paid_leave_minutes || 0);
      } else if (r.attendance_status === "approved_unpaid_leave") {
        unpaidLeaveDates.add(r.duty_date);
      }

      if (
        r.exception_code &&
        !["ABSENT_NO_PUNCH"].includes(r.exception_code) &&
        !(r.payroll_eligible === 1 && r.verification_status === "verified")
      ) {
        empUnresolved += 1;
      }
    }

    // Count non-overlapping holidays / leaves on dates not already present on a shift
    for (const h of holidays) {
      if (h.holiday_date >= hireDate && h.holiday_date <= exitDate && (!h.branch_id || h.branch_id === emp.branch_id)) {
        if (!verifiedPresentDates.has(h.holiday_date)) {
          holidayDates.add(h.holiday_date);
        }
      }
    }
    for (const lv of leaves) {
      if (lv.employee_id !== emp.id) continue;
      const start = lv.start_date > monthStart ? lv.start_date : monthStart;
      const end = lv.end_date < monthEnd ? lv.end_date : monthEnd;
      for (const d of listDatesInRange(start, end)) {
        if (!verifiedPresentDates.has(d)) {
          const code = String(lv.leave_code || "").toUpperCase();
          if (code === "LWP" || code === "UNPAID") unpaidLeaveDates.add(d);
          else paidLeaveDates.add(d);
        }
      }
    }

    const hasStructure = structures.some(
      (st) =>
        (st.employee_id === emp.id ||
          (!st.employee_id && emp.designation && String(st.designation).toLowerCase() === String(emp.designation).toLowerCase())) &&
        String(st.effective_from).slice(0, 10) <= monthEnd &&
        (!st.effective_to || String(st.effective_to).slice(0, 10) >= monthStart),
    );
    if (!hasStructure && scheduledShifts > 0) {
      missingSalaryStructures += 1;
    }

    const empBlocked =
      empPendingVer > 0 ||
      empPendingCorr > 0 ||
      empUnresolved > 0 ||
      empInProgress > 0 ||
      (scheduledShifts > 0 && !hasStructure);

    if (empBlocked) blockedEmployees += 1;
    else readyEmployees += 1;

    totalPendingVerifications += empPendingVer;
    totalUnresolvedExceptions += empUnresolved;
    totalPendingCorrections += empPendingCorr;
    totalPendingOvertime += empPendingOt;
    activeOrInGraceShifts += empInProgress;

    const readinessStatus = empBlocked ? "blocked" : "ready";
    const provisionalJson = JSON.stringify({
      hasSalaryStructure: hasStructure,
      provisionalRegularHours: Number((verifiedRegularPayableMinutes / 60).toFixed(2)),
      provisionalActualHours: Number((actualWorkingMinutes / 60).toFixed(2)),
      eligibleFrom: hireDate > monthStart ? hireDate : monthStart,
      eligibleTo: exitDate < monthEnd ? exitDate : monthEnd,
    });

    if (!params.dryRun) {
      await db
        .prepare(
          `INSERT INTO monthly_attendance_summaries (
             id, organization_id, branch_id, employee_id, period_month, data_scope,
             total_calendar_days, scheduled_working_days, scheduled_shifts, completed_shifts,
             verified_present_days, absent_days, partial_attendance_days, weekly_off_days,
             holiday_days, paid_leave_days, unpaid_leave_days, scheduled_payable_minutes,
             actual_working_minutes, verified_regular_payable_minutes, short_minutes,
             approved_overtime_minutes, paid_non_working_minutes, unresolved_exceptions,
             pending_verifications, pending_corrections, pending_overtime_approvals,
             readiness_status, provisional_json, is_finalized, calculation_version,
             last_calculated_at, updated_at
           ) VALUES (
             ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 2, ?, ?
           )
           ON CONFLICT (organization_id, employee_id, period_month, data_scope) DO UPDATE SET
             branch_id = excluded.branch_id,
             total_calendar_days = excluded.total_calendar_days,
             scheduled_working_days = excluded.scheduled_working_days,
             scheduled_shifts = excluded.scheduled_shifts,
             completed_shifts = excluded.completed_shifts,
             verified_present_days = excluded.verified_present_days,
             absent_days = excluded.absent_days,
             partial_attendance_days = excluded.partial_attendance_days,
             weekly_off_days = excluded.weekly_off_days,
             holiday_days = excluded.holiday_days,
             paid_leave_days = excluded.paid_leave_days,
             unpaid_leave_days = excluded.unpaid_leave_days,
             scheduled_payable_minutes = excluded.scheduled_payable_minutes,
             actual_working_minutes = excluded.actual_working_minutes,
             verified_regular_payable_minutes = excluded.verified_regular_payable_minutes,
             short_minutes = excluded.short_minutes,
             approved_overtime_minutes = excluded.approved_overtime_minutes,
             paid_non_working_minutes = excluded.paid_non_working_minutes,
             unresolved_exceptions = excluded.unresolved_exceptions,
             pending_verifications = excluded.pending_verifications,
             pending_corrections = excluded.pending_corrections,
             pending_overtime_approvals = excluded.pending_overtime_approvals,
             readiness_status = excluded.readiness_status,
             provisional_json = excluded.provisional_json,
             calculation_version = 2,
             last_calculated_at = excluded.last_calculated_at,
             updated_at = excluded.updated_at
           WHERE monthly_attendance_summaries.is_finalized = 0`,
        )
        .run(
          id("mas_"),
          params.organizationId,
          emp.branch_id ?? null,
          emp.id,
          params.periodMonth,
          params.dataScope,
          totalCalendarDays,
          scheduledDates.size,
          scheduledShifts,
          completedShifts,
          verifiedPresentDates.size,
          absentDates.size,
          partialDates.size,
          weeklyOffDates.size,
          holidayDates.size,
          paidLeaveDates.size,
          unpaidLeaveDates.size,
          scheduledPayableMinutes,
          actualWorkingMinutes,
          verifiedRegularPayableMinutes,
          shortMinutes,
          approvedOvertimeMinutes,
          paidNonWorkingMinutes,
          empUnresolved,
          empPendingVer,
          empPendingCorr,
          empPendingOt,
          readinessStatus,
          provisionalJson,
          tsNow,
          tsNow,
        );
    }
  }

  const policyMissingOrUnvalidated =
    !activePolicy || (params.dataScope === "production" && Number(activePolicy.is_validated || 0) !== 1);

  const blockers: Array<{ code: string; count: number; message: string }> = [];
  if (pendingRecalcQueueCount > 0) {
    blockers.push({
      code: "PENDING_RECALCULATION_QUEUE",
      count: pendingRecalcQueueCount,
      message: `${pendingRecalcQueueCount} pending timesheet recalculation event(s) must complete before finalization`,
    });
  }
  if (pendingManualRequestCount > 0) {
    blockers.push({
      code: "PENDING_MANUAL_REQUESTS",
      count: pendingManualRequestCount,
      message: `${pendingManualRequestCount} pending manual attendance request(s) must be approved or rejected before finalization`,
    });
  }
  if (totalPendingVerifications > 0) {
    blockers.push({
      code: "PENDING_VERIFICATION",
      count: totalPendingVerifications,
      message: `${totalPendingVerifications} attendance record(s) awaiting Supervisor/Admin verification`,
    });
  }
  if (totalPendingCorrections > 0) {
    blockers.push({
      code: "PENDING_CORRECTIONS",
      count: totalPendingCorrections,
      message: `${totalPendingCorrections} attendance correction(s) pending review`,
    });
  }
  if (totalUnresolvedExceptions > 0) {
    blockers.push({
      code: "UNRESOLVED_EXCEPTIONS",
      count: totalUnresolvedExceptions,
      message: `${totalUnresolvedExceptions} material attendance exception(s) (missing check-out / duplicate / invalid) must be resolved`,
    });
  }
  if (activeOrInGraceShifts > 0) {
    blockers.push({
      code: "ACTIVE_OR_OVERNIGHT_SHIFTS",
      count: activeOrInGraceShifts,
      message: `${activeOrInGraceShifts} shift(s) still running or inside offline sync grace window`,
    });
  }
  if (missingSalaryStructures > 0) {
    blockers.push({
      code: "MISSING_SALARY_STRUCTURE",
      count: missingSalaryStructures,
      message: `${missingSalaryStructures} employee(s) with scheduled shifts have no active effective-dated salary structure`,
    });
  }
  if (policyMissingOrUnvalidated) {
    blockers.push({
      code: "POLICY_UNVALIDATED",
      count: 1,
      message: !activePolicy
        ? "No active organization payroll policy configured"
        : "Active payroll policy requires HR/Finance validation before automated production payroll",
    });
  }

  const totalCount = readyEmployees + blockedEmployees;
  const readinessPercentage =
    totalCount > 0 ? Math.round((readyEmployees / totalCount) * 100) : policyMissingOrUnvalidated ? 0 : 100;

  return {
    periodMonth: params.periodMonth,
    organizationId: params.organizationId,
    branchId: params.branchId ?? null,
    dataScope: params.dataScope,
    totalCalendarDays,
    employeesEvaluated: totalCount,
    readyEmployees,
    blockedEmployees,
    pendingVerifications: totalPendingVerifications,
    unresolvedExceptions: totalUnresolvedExceptions,
    pendingCorrections: totalPendingCorrections,
    pendingOvertimeApprovals: totalPendingOvertime,
    activeOrInGraceShifts,
    missingSalaryStructures,
    policyMissingOrUnvalidated,
    readinessPercentage,
    isReadyForFinalization: blockers.length === 0,
    blockers,
  };
}
