import { db, id, nowIso } from "../db/index.js";
import {
  aggregateMonthlyAttendance,
  getDaysInMonth,
  processDirtyTimesheetQueue,
  syncDailyTimesheetsForScope,
  type MonthlyReadinessReport,
} from "./attendance-timesheet-engine.js";
import { auditExtended } from "./audit.js";
import { acquireDistributedCronLock, releaseDistributedCronLock } from "./cron-automation.js";
import type { DataScope } from "./data-isolation.js";
import { addDaysIso } from "./shift-scheduler.js";

export const PAYROLL_CALCULATION_VERSION = "2.0.0";

export type RoundingMode = "nearest_rupee" | "paise_half_up";

export function toPaise(rupees: number): number {
  return Math.round(Number(rupees || 0) * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundMoneyPaise(paise: number, mode: RoundingMode = "nearest_rupee"): number {
  const safe = Math.round(paise);
  if (mode === "nearest_rupee") {
    return Math.round(safe / 100) * 100;
  }
  return safe;
}

export type PayrollPolicyConfig = {
  id: string;
  organization_id: string;
  policy_version: number;
  calculation_method: "hourly_prorated_monthly" | "hourly" | "daily_wage";
  standard_monthly_hours: number | null;
  overtime_multiplier: number | null;
  minimum_wage_floor: number;
  epf_enabled: number;
  epf_employee_rate: number;
  epf_employer_rate: number;
  epf_wage_ceiling: number;
  esi_enabled: number;
  esi_employee_rate: number;
  esi_employer_rate: number;
  esi_wage_ceiling: number;
  pt_enabled: number;
  pt_rules_json: string;
  tds_enabled: number;
  rounding_mode: RoundingMode;
  overnight_attribution: "scheduled_duty_date" | "checkout_date";
  paid_weekly_off_policy: number;
  paid_holiday_policy: number;
  maker_checker_required: number;
  grace_window_minutes: number;
  is_validated: number;
};

export type EmployeeSalaryStructure = {
  id: string;
  name: string;
  designation: string;
  employee_id?: string | null;
  basic_salary: number;
  hra: number;
  conveyance: number;
  special_allowance: number;
  other_earnings?: number;
  epf_rate: number;
  esi_rate: number;
  overtime_hourly_rate: number;
  overtime_eligible?: number;
  calculation_method?: "hourly_prorated_monthly" | "hourly" | "daily_wage";
  wage_floor?: number;
  pt_amount?: number;
  tds_rate?: number;
  effective_from: string;
  effective_to?: string | null;
  policy_version?: number;
};

export type EmployeePayrollBreakdown = {
  employeeId: string;
  salaryStructureId: string;
  salaryStructureName: string;
  calculationMethod: string;
  roundingMode: RoundingMode;
  totalCalendarDays: number;
  eligibleDays: number;
  scheduledPayableMinutes: number;
  verifiedRegularPayableMinutes: number;
  paidNonWorkingMinutes: number;
  approvedOvertimeMinutes: number;
  shortMinutes: number;
  hourlyRatePaise: number;
  regularEarnedPaise: number;
  paidNonWorkingPaise: number;
  overtimeEarningsPaise: number;
  wageFloorTopUpPaise: number;
  additionsPaise: number;
  manualDeductionsPaise: number;
  epfPaise: number;
  esiPaise: number;
  ptPaise: number;
  tdsPaise: number;
  grossPaise: number;
  totalDeductionsPaise: number;
  netPaise: number;
  gross: number;
  deductions: number;
  net: number;
  epf: number;
  esi: number;
  pt: number;
  tds: number;
  appliedAdjustmentIds: string[];
};

export function resolveEffectiveStructure(
  employee: { id: string; designation?: string | null },
  structures: EmployeeSalaryStructure[],
  periodStart: string,
  periodEnd: string,
): EmployeeSalaryStructure | null {
  const activeInPeriod = structures.filter((st) => {
    const from = String(st.effective_from || "").slice(0, 10);
    const to = st.effective_to ? String(st.effective_to).slice(0, 10) : null;
    return from <= periodEnd && (!to || to >= periodStart);
  });

  // Employee-specific override takes priority over designation template (latest effective_from wins)
  const sortDesc = (a: EmployeeSalaryStructure, b: EmployeeSalaryStructure) =>
    String(b.effective_from).localeCompare(String(a.effective_from));

  const specific = activeInPeriod.filter((st) => st.employee_id === employee.id).sort(sortDesc);
  if (specific.length > 0) return specific[0];

  if (!employee.designation) return null;
  const targetDesig = String(employee.designation).toLowerCase();
  const byDesig = activeInPeriod
    .filter((st) => !st.employee_id && String(st.designation || "").toLowerCase() === targetDesig)
    .sort(sortDesc);
  return byDesig[0] || null;
}

/**
 * Pure integer-paise salary calculation engine for a single employee & period.
 * Rejects missing salary structure or unconfigured overtime/standard rates cleanly.
 */
export function calculateEmployeePayrollPaise(params: {
  employee: {
    id: string;
    hire_date?: string | null;
    exit_date?: string | null;
    wage_eligibility_json?: string | null;
  };
  periodMonth: string;
  summary: {
    scheduled_payable_minutes: number;
    verified_regular_payable_minutes: number;
    actual_working_minutes: number;
    short_minutes: number;
    approved_overtime_minutes: number;
    paid_non_working_minutes: number;
    verified_present_days: number;
    paid_leave_days: number;
    holiday_days: number;
    weekly_off_days: number;
  };
  structure: EmployeeSalaryStructure;
  policy: PayrollPolicyConfig;
  approvedAdjustments: Array<{
    id: string;
    adjustment_type: string;
    amount: number;
  }>;
}): EmployeePayrollBreakdown {
  const { employee, periodMonth, summary, structure, policy, approvedAdjustments } = params;
  const mode: RoundingMode = policy.rounding_mode || "nearest_rupee";
  const totalCalendarDays = getDaysInMonth(periodMonth);
  const monthStart = `${periodMonth}-01`;
  const monthEnd = `${periodMonth}-${String(totalCalendarDays).padStart(2, "0")}`;

  const hireDate = employee.hire_date ? String(employee.hire_date).slice(0, 10) : monthStart;
  const exitDate = employee.exit_date ? String(employee.exit_date).slice(0, 10) : monthEnd;
  const effStart = hireDate > monthStart ? hireDate : monthStart;
  const effEnd = exitDate < monthEnd ? exitDate : monthEnd;
  const eligibleDays =
    effEnd >= effStart
      ? Math.max(0, Math.round((Date.parse(`${effEnd}T00:00:00Z`) - Date.parse(`${effStart}T00:00:00Z`)) / 86400_000) + 1)
      : 0;

  const monthlyPackagePaise =
    toPaise(structure.basic_salary) +
    toPaise(structure.hra || 0) +
    toPaise(structure.conveyance || 0) +
    toPaise(structure.special_allowance || 0) +
    toPaise(structure.other_earnings || 0);

  const method = structure.calculation_method || policy.calculation_method || "hourly_prorated_monthly";
  const scheduledPayableMinutes = Math.max(0, Math.round(Number(summary.scheduled_payable_minutes || 0)));
  const verifiedRegularMinutes = Math.max(0, Math.round(Number(summary.verified_regular_payable_minutes || 0)));
  const paidNonWorkingMinutes = Math.max(0, Math.round(Number(summary.paid_non_working_minutes || 0)));
  const approvedOtMinutes = Math.max(0, Math.round(Number(summary.approved_overtime_minutes || 0)));

  let hourlyRatePaise = 0;
  let regularEarnedPaise = 0;
  let paidNonWorkingPaise = 0;

  if (method === "hourly") {
    // Structure basic_salary holds hourly rate when method === 'hourly'
    hourlyRatePaise = toPaise(structure.basic_salary);
    regularEarnedPaise = Math.round((hourlyRatePaise * verifiedRegularMinutes) / 60);
    paidNonWorkingPaise = Math.round((hourlyRatePaise * paidNonWorkingMinutes) / 60);
  } else if (method === "daily_wage") {
    const dailyRatePaise = toPaise(structure.basic_salary);
    regularEarnedPaise = dailyRatePaise * Math.max(0, Number(summary.verified_present_days || 0));
    const paidNonWorkDays =
      (policy.paid_holiday_policy ? Number(summary.holiday_days || 0) : 0) +
      Number(summary.paid_leave_days || 0);
    paidNonWorkingPaise = dailyRatePaise * paidNonWorkDays;
    hourlyRatePaise = Math.round(dailyRatePaise / 8);
  } else {
    // hourly_prorated_monthly
    // Determine monthly denominator minutes strictly from policy standard_monthly_hours OR actual scheduled cycle minutes
    let standardMonthlyMinutes = 0;
    if (policy.standard_monthly_hours && Number(policy.standard_monthly_hours) > 0) {
      standardMonthlyMinutes = Math.round(Number(policy.standard_monthly_hours) * 60);
    } else if (scheduledPayableMinutes > 0) {
      standardMonthlyMinutes = scheduledPayableMinutes;
    } else if (eligibleDays > 0) {
      // Mid-month / zero scheduled shifts without standard_monthly_hours cannot produce phantom regular earnings
      standardMonthlyMinutes = 0;
    }

    const proratedPackagePaise =
      eligibleDays < totalCalendarDays && totalCalendarDays > 0
        ? Math.round((monthlyPackagePaise * eligibleDays) / totalCalendarDays)
        : monthlyPackagePaise;

    if (standardMonthlyMinutes > 0 && eligibleDays > 0) {
      hourlyRatePaise = Math.round((monthlyPackagePaise * 60) / standardMonthlyMinutes);
      // Avoid double-proration: compute verified-hour earnings against full monthly package/standard hours,
      // then bound regular + paid non-working pay by the calendar-prorated tenure ceiling.
      const rawRegular = Math.round((monthlyPackagePaise * verifiedRegularMinutes) / standardMonthlyMinutes);
      const rawPaidNonWork = Math.round((monthlyPackagePaise * paidNonWorkingMinutes) / standardMonthlyMinutes);
      regularEarnedPaise = Math.min(proratedPackagePaise, rawRegular);
      paidNonWorkingPaise = Math.min(Math.max(0, proratedPackagePaise - regularEarnedPaise), rawPaidNonWork);
    }
  }

  let overtimeEarningsPaise = 0;
  if (approvedOtMinutes > 0 && Number(structure.overtime_eligible ?? 1) === 1) {
    let otHourlyPaise = 0;
    if (structure.overtime_hourly_rate && Number(structure.overtime_hourly_rate) > 0) {
      otHourlyPaise = toPaise(structure.overtime_hourly_rate);
    } else if (policy.overtime_multiplier && Number(policy.overtime_multiplier) > 0 && hourlyRatePaise > 0) {
      otHourlyPaise = Math.round(hourlyRatePaise * Number(policy.overtime_multiplier));
    } else {
      throw new Error(
        `Approved overtime exists (${approvedOtMinutes} min) for employee ${employee.id}, but no overtime rate or multiplier is configured`,
      );
    }
    overtimeEarningsPaise = Math.round((otHourlyPaise * approvedOtMinutes) / 60);
  }

  // Optional configured minimum wage floor enforcement
  const wageFloorMonthlyPaise = Math.max(
    toPaise(structure.wage_floor || 0),
    toPaise(policy.minimum_wage_floor || 0),
  );
  let wageFloorTopUpPaise = 0;
  if (wageFloorMonthlyPaise > 0 && eligibleDays > 0 && verifiedRegularMinutes > 0 && scheduledPayableMinutes > 0) {
    const proratedFloorPaise = Math.round((wageFloorMonthlyPaise * verifiedRegularMinutes) / Math.max(scheduledPayableMinutes, 1));
    if (regularEarnedPaise < proratedFloorPaise) {
      wageFloorTopUpPaise = proratedFloorPaise - regularEarnedPaise;
    }
  }

  let additionsPaise = 0;
  let manualDeductionsPaise = 0;
  const appliedAdjustmentIds: string[] = [];
  for (const adj of approvedAdjustments) {
    const amt = Math.max(0, toPaise(adj.amount));
    if (["bonus", "arrears", "reimbursement", "addition"].includes(adj.adjustment_type)) {
      additionsPaise += amt;
    } else if (adj.adjustment_type === "deduction") {
      manualDeductionsPaise += amt;
    }
    appliedAdjustmentIds.push(adj.id);
  }

  const rawGrossPaise =
    regularEarnedPaise + paidNonWorkingPaise + overtimeEarningsPaise + wageFloorTopUpPaise + additionsPaise;
  const grossPaise = roundMoneyPaise(rawGrossPaise, mode);

  let eligibility: { epfApplicable?: boolean; esiApplicable?: boolean; ptApplicable?: boolean; tdsApplicable?: boolean } = {};
  try {
    eligibility = JSON.parse(String(employee.wage_eligibility_json || "{}"));
  } catch {
    eligibility = {};
  }

  const epfApplicable = Number(policy.epf_enabled ?? 1) === 1 && eligibility.epfApplicable !== false;
  const esiApplicable = Number(policy.esi_enabled ?? 1) === 1 && eligibility.esiApplicable !== false;
  const ptApplicable = Number(policy.pt_enabled ?? 0) === 1 && eligibility.ptApplicable !== false;
  const tdsApplicable = Number(policy.tds_enabled ?? 0) === 1 && eligibility.tdsApplicable !== false;

  const epfRatePct = Number(structure.epf_rate ?? policy.epf_employee_rate ?? 0);
  const epfCeilingPaise = toPaise(policy.epf_wage_ceiling || 0);
  const epfBasePaise = epfCeilingPaise > 0 ? Math.min(regularEarnedPaise + paidNonWorkingPaise, epfCeilingPaise) : regularEarnedPaise + paidNonWorkingPaise;
  const epfPaise =
    epfApplicable && epfRatePct > 0 && grossPaise > 0
      ? roundMoneyPaise(Math.round((epfBasePaise * epfRatePct) / 100), mode)
      : 0;

  const esiRatePct = Number(structure.esi_rate ?? policy.esi_employee_rate ?? 0);
  const esiCeilingPaise = toPaise(policy.esi_wage_ceiling || 0);
  const esiEligibleByCeiling = esiCeilingPaise <= 0 || grossPaise <= esiCeilingPaise;
  const esiPaise =
    esiApplicable && esiEligibleByCeiling && esiRatePct > 0 && grossPaise > 0
      ? roundMoneyPaise(Math.round((grossPaise * esiRatePct) / 100), mode)
      : 0;

  let ptPaise = 0;
  if (ptApplicable && grossPaise > 0) {
    if (structure.pt_amount && Number(structure.pt_amount) > 0) {
      ptPaise = toPaise(structure.pt_amount);
    } else {
      try {
        const slabs = JSON.parse(String(policy.pt_rules_json || "[]")) as Array<{
          minGross?: number;
          maxGross?: number | null;
          amount: number;
        }>;
        const grossRupees = fromPaise(grossPaise);
        const match = slabs.find(
          (s) => grossRupees >= Number(s.minGross ?? 0) && (s.maxGross == null || grossRupees <= Number(s.maxGross)),
        );
        if (match) ptPaise = toPaise(match.amount);
      } catch {
        ptPaise = 0;
      }
    }
  }

  const tdsRatePct = Number(structure.tds_rate ?? 0);
  const tdsPaise =
    tdsApplicable && tdsRatePct > 0 && grossPaise > 0
      ? roundMoneyPaise(Math.round((grossPaise * tdsRatePct) / 100), mode)
      : 0;

  const totalDeductionsPaise = roundMoneyPaise(epfPaise + esiPaise + ptPaise + tdsPaise + manualDeductionsPaise, mode);
  const netPaise = Math.max(0, grossPaise - totalDeductionsPaise);

  return {
    employeeId: employee.id,
    salaryStructureId: structure.id,
    salaryStructureName: structure.name,
    calculationMethod: method,
    roundingMode: mode,
    totalCalendarDays,
    eligibleDays,
    scheduledPayableMinutes,
    verifiedRegularPayableMinutes: verifiedRegularMinutes,
    paidNonWorkingMinutes,
    approvedOvertimeMinutes: approvedOtMinutes,
    shortMinutes: Number(summary.short_minutes || 0),
    hourlyRatePaise,
    regularEarnedPaise,
    paidNonWorkingPaise,
    overtimeEarningsPaise,
    wageFloorTopUpPaise,
    additionsPaise,
    manualDeductionsPaise,
    epfPaise,
    esiPaise,
    ptPaise,
    tdsPaise,
    grossPaise,
    totalDeductionsPaise,
    netPaise,
    gross: fromPaise(grossPaise),
    deductions: fromPaise(totalDeductionsPaise),
    net: fromPaise(netPaise),
    epf: fromPaise(epfPaise),
    esi: fromPaise(esiPaise),
    pt: fromPaise(ptPaise),
    tds: fromPaise(tdsPaise),
    appliedAdjustmentIds,
  };
}

export async function finalizeAttendancePeriodForScope(params: {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  periodMonth: string;
  actorUserId: string;
  cronRunId?: string | null;
  graceWindowMinutes?: number;
  alreadyLocked?: boolean;
  now?: Date;
}): Promise<
  | { ok: true; attendancePeriodId: string; readiness: MonthlyReadinessReport }
  | { ok: false; statusCode: number; error: string; readiness?: MonthlyReadinessReport }
> {
  const now = params.now || new Date();
  const totalDays = getDaysInMonth(params.periodMonth);
  const monthStart = `${params.periodMonth}-01`;
  const monthEnd = `${params.periodMonth}-${String(totalDays).padStart(2, "0")}`;

  // Period must have completely ended in Asia/Kolkata
  const dayAfterEnd = addDaysIso(monthEnd, 1);
  const currentLocalDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  if (currentLocalDate < dayAfterEnd) {
    return {
      ok: false,
      statusCode: 409,
      error: `Cannot finalize ${params.periodMonth} before the payroll period ends (${monthEnd})`,
    };
  }

  const lockKey = `scope:${params.organizationId}:${params.branchId ?? ""}:${params.dataScope}`;
  let lockToken: string | null = null;
  if (!params.alreadyLocked) {
    const acquired = await acquireDistributedCronLock(lockKey, `fin:${params.actorUserId}`, 45, now, params.periodMonth);
    if (!acquired.acquired || !acquired.lockToken) {
      return {
        ok: false,
        statusCode: 409,
        error: "Another cron or payroll operation is currently locking this payroll scope",
      };
    }
    lockToken = acquired.lockToken;
  }

  try {
    // Drain any pending calculation queue events for this period before finalization
    await processDirtyTimesheetQueue({
      organizationId: params.organizationId,
      branchId: params.branchId ?? null,
      dataScope: params.dataScope,
      graceWindowMinutes: params.graceWindowMinutes,
      maxItems: 500,
      now,
    });

    return await db.transaction(async () => {
    const existing = (await db
      .prepare(
        `SELECT id, status FROM attendance_periods
         WHERE organization_id = ?
           AND COALESCE(branch_id, '') = ?
           AND data_scope = ?
           AND period_month = ?
         FOR UPDATE`,
      )
      .get(params.organizationId, params.branchId ?? "", params.dataScope, params.periodMonth)) as
      | { id: string; status: string }
      | undefined;

    if (existing?.status === "finalized") {
      return {
        ok: true as const,
        attendancePeriodId: existing.id,
        readiness: await aggregateMonthlyAttendance({
          organizationId: params.organizationId,
          branchId: params.branchId ?? null,
          dataScope: params.dataScope,
          periodMonth: params.periodMonth,
          graceWindowMinutes: params.graceWindowMinutes,
          now,
        }),
      };
    }

    await syncDailyTimesheetsForScope({
      organizationId: params.organizationId,
      branchId: params.branchId ?? null,
      dataScope: params.dataScope,
      fromDate: monthStart,
      toDate: monthEnd,
      graceWindowMinutes: params.graceWindowMinutes,
      now,
    });

    const readiness = await aggregateMonthlyAttendance({
      organizationId: params.organizationId,
      branchId: params.branchId ?? null,
      dataScope: params.dataScope,
      periodMonth: params.periodMonth,
      graceWindowMinutes: params.graceWindowMinutes,
      now,
    });

    if (!readiness.isReadyForFinalization) {
      return {
        ok: false as const,
        statusCode: 409,
        error: `Finalization blocked: ${readiness.blockers.map((b) => b.message).join("; ")}`,
        readiness,
      };
    }

    const finAt = nowIso();
    const periodId = existing?.id || id("ap_");
    const snapshotJson = JSON.stringify({
      readiness,
      finalizedAt: finAt,
      calculationVersion: PAYROLL_CALCULATION_VERSION,
    });

    if (existing) {
      await db
        .prepare(
          `UPDATE attendance_periods
           SET status = 'finalized',
               finalized_by = ?,
               finalized_at = ?,
               locked_by_cron_run_id = ?,
               readiness_snapshot_json = ?,
               finalized_snapshot_json = ?
           WHERE id = ?`,
        )
        .run(params.actorUserId, finAt, params.cronRunId ?? null, snapshotJson, snapshotJson, existing.id);
    } else {
      await db
        .prepare(
          `INSERT INTO attendance_periods (
             id, organization_id, branch_id, data_scope, period_month, status,
             finalized_by, finalized_at, locked_by_cron_run_id,
             readiness_snapshot_json, finalized_snapshot_json
           ) VALUES (?, ?, ?, ?, ?, 'finalized', ?, ?, ?, ?, ?)`,
        )
        .run(
          periodId,
          params.organizationId,
          params.branchId ?? null,
          params.dataScope,
          params.periodMonth,
          params.actorUserId,
          finAt,
          params.cronRunId ?? null,
          snapshotJson,
          snapshotJson,
        );
    }

    const branchFilterClause = params.branchId ? "AND branch_id = ?" : "";
    const branchParams = params.branchId ? [params.branchId] : [];

    await db
      .prepare(
        `UPDATE daily_timesheets
         SET is_finalized = 1, updated_at = ?
         WHERE organization_id = ? AND data_scope = ? ${branchFilterClause}
           AND duty_date >= ? AND duty_date <= ?`,
      )
      .run(finAt, params.organizationId, params.dataScope, ...branchParams, monthStart, monthEnd);

    await db
      .prepare(
        `UPDATE monthly_attendance_summaries
         SET is_finalized = 1, updated_at = ?
         WHERE organization_id = ? AND data_scope = ? ${branchFilterClause} AND period_month = ?`,
      )
      .run(finAt, params.organizationId, params.dataScope, ...branchParams, params.periodMonth);

    await auditExtended({
      actorUserId: params.actorUserId,
      organizationId: params.organizationId,
      action: "attendance_period_finalized",
      entityType: "attendance_period",
      entityId: periodId,
      newValue: {
        periodMonth: params.periodMonth,
        branchId: params.branchId ?? null,
        dataScope: params.dataScope,
        readyEmployees: readiness.readyEmployees,
      },
    });

    return { ok: true as const, attendancePeriodId: periodId, readiness };
  })();
  } finally {
    if (lockToken) {
      await releaseDistributedCronLock(lockKey, `fin:${params.actorUserId}`, lockToken).catch(() => {});
    }
  }
}

/**
 * Generates one canonical draft payroll run strictly from a finalized `attendance_periods` scope.
 * Guarantees idempotency, test/production isolation, paise-safe math, and immutable snapshot persistence.
 */
export async function generateDraftPayrollRunForScope(params: {
  organizationId: string;
  branchId?: string | null;
  dataScope: DataScope;
  periodMonth: string;
  actorUserId?: string | null;
  generationSource: "manual" | "cron" | "retry";
  cronRunId?: string | null;
}): Promise<
  | {
      ok: true;
      alreadyExisted: boolean;
      runId: string;
      employeeCount: number;
      gross: number;
      deductions: number;
      net: number;
    }
  | { ok: false; statusCode: number; error: string }
> {
  return await db.transaction(async () => {
    const period = (await db
      .prepare(
        `SELECT id, status, finalized_snapshot_json FROM attendance_periods
         WHERE organization_id = ?
           AND COALESCE(branch_id, '') = ?
           AND data_scope = ?
           AND period_month = ?
         FOR UPDATE`,
      )
      .get(params.organizationId, params.branchId ?? "", params.dataScope, params.periodMonth)) as
      | { id: string; status: string; finalized_snapshot_json: string | null }
      | undefined;

    if (!period || period.status !== "finalized") {
      return {
        ok: false as const,
        statusCode: 409,
        error: `Attendance period ${params.periodMonth} (${params.dataScope}) must be finalized before generating payroll`,
      };
    }

    const existingRun = (await db
      .prepare(
        `SELECT id, status, employee_count, gross_amount, deductions_amount, net_amount, total_amount
         FROM payroll_runs
         WHERE organization_id = ?
           AND COALESCE(branch_id, '') = ?
           AND data_scope = ?
           AND period_month = ?
           AND status != 'rejected'
         FOR UPDATE`,
      )
      .get(params.organizationId, params.branchId ?? "", params.dataScope, params.periodMonth)) as any;

    if (existingRun) {
      return {
        ok: true as const,
        alreadyExisted: true,
        runId: existingRun.id,
        employeeCount: Number(existingRun.employee_count || 0),
        gross: Number(existingRun.gross_amount || 0),
        deductions: Number(existingRun.deductions_amount || 0),
        net: Number(existingRun.net_amount ?? existingRun.total_amount ?? 0),
      };
    }

    const policy = (await db
      .prepare(
        `SELECT * FROM payroll_policies WHERE organization_id = ? AND status = 'active' ORDER BY policy_version DESC LIMIT 1`,
      )
      .get(params.organizationId)) as PayrollPolicyConfig | undefined;

    if (!policy) {
      return { ok: false as const, statusCode: 400, error: "No active organization payroll policy configured" };
    }
    if (params.dataScope === "production" && Number(policy.is_validated || 0) !== 1) {
      return {
        ok: false as const,
        statusCode: 400,
        error: "Active payroll policy must be validated by HR/Finance before generating production payroll",
      };
    }

    const totalDays = getDaysInMonth(params.periodMonth);
    const monthStart = `${params.periodMonth}-01`;
    const monthEnd = `${params.periodMonth}-${String(totalDays).padStart(2, "0")}`;

    const branchFilter = params.branchId ? " AND e.branch_id = ?" : "";
    const branchArgs = params.branchId ? [params.branchId] : [];

    const employees = (await db
      .prepare(
        `SELECT e.id, e.designation, e.hire_date, e.exit_date, e.wage_eligibility_json,
                mas.scheduled_payable_minutes, mas.verified_regular_payable_minutes,
                mas.actual_working_minutes, mas.short_minutes, mas.approved_overtime_minutes,
                mas.paid_non_working_minutes, mas.verified_present_days, mas.paid_leave_days,
                mas.holiday_days, mas.weekly_off_days, mas.scheduled_shifts
         FROM employees e
         JOIN monthly_attendance_summaries mas
           ON mas.employee_id = e.id
          AND mas.organization_id = e.organization_id
          AND mas.data_scope = e.data_scope
          AND mas.period_month = ?
         WHERE e.organization_id = ?
           AND e.data_scope = ?
           AND mas.is_finalized = 1${branchFilter}
         ORDER BY e.id ASC`,
      )
      .all(params.periodMonth, params.organizationId, params.dataScope, ...branchArgs)) as Array<any>;

    const structures = (await db
      .prepare(
        `SELECT * FROM salary_structures
         WHERE status = 'active' AND (organization_id IS NULL OR organization_id = ?)`,
      )
      .all(params.organizationId)) as EmployeeSalaryStructure[];

    const approvedAdjustments = (await db
      .prepare(
        `SELECT sa.id, sa.employee_id, sa.adjustment_type, sa.amount
         FROM salary_adjustments sa
         JOIN employees e ON e.id = sa.employee_id
         WHERE e.organization_id = ?
           AND e.data_scope = ?
           AND sa.period_month = ?
           AND sa.status = 'approved'
           AND sa.payroll_run_id IS NULL`,
      )
      .all(params.organizationId, params.dataScope, params.periodMonth)) as Array<{
      id: string;
      employee_id: string;
      adjustment_type: string;
      amount: number;
    }>;

    const adjByEmp = new Map<string, typeof approvedAdjustments>();
    for (const a of approvedAdjustments) {
      const arr = adjByEmp.get(a.employee_id) || [];
      arr.push(a);
      adjByEmp.set(a.employee_id, arr);
    }

    const runId = id("pay_");
    const createdAt = nowIso();
    const breakdowns: EmployeePayrollBreakdown[] = [];

    for (const emp of employees) {
      const hasWorkOrDays =
        Number(emp.verified_regular_payable_minutes || 0) > 0 ||
        Number(emp.paid_non_working_minutes || 0) > 0 ||
        Number(emp.scheduled_shifts || 0) > 0;
      const empAdjs = adjByEmp.get(emp.id) || [];
      if (!hasWorkOrDays && empAdjs.length === 0) continue;

      const structure = resolveEffectiveStructure(emp, structures, monthStart, monthEnd);
      if (!structure) {
        return {
          ok: false as const,
          statusCode: 400,
          error: `Missing active effective-dated salary structure for employee ${emp.id}`,
        };
      }

      try {
        breakdowns.push(
          calculateEmployeePayrollPaise({
            employee: emp,
            periodMonth: params.periodMonth,
            summary: emp,
            structure,
            policy,
            approvedAdjustments: empAdjs,
          }),
        );
      } catch (err) {
        return {
          ok: false as const,
          statusCode: 400,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    let totalGrossPaise = 0;
    let totalDedPaise = 0;
    let totalNetPaise = 0;
    for (const b of breakdowns) {
      totalGrossPaise += b.grossPaise;
      totalDedPaise += b.totalDeductionsPaise;
      totalNetPaise += b.netPaise;
    }

    const totalGross = fromPaise(totalGrossPaise);
    const totalDeductions = fromPaise(totalDedPaise);
    const totalNet = fromPaise(totalNetPaise);

    await db
      .prepare(
        `INSERT INTO payroll_runs (
           id, organization_id, branch_id, data_scope, period_month, status,
           total_amount, attendance_period_id, attendance_snapshot_json,
           calculation_version, salary_policy_version, employee_count,
           gross_amount, deductions_amount, net_amount, generation_source,
           cron_run_id, created_at
         ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        runId,
        params.organizationId,
        params.branchId ?? null,
        params.dataScope,
        params.periodMonth,
        totalNet,
        period.id,
        period.finalized_snapshot_json ?? "{}",
        PAYROLL_CALCULATION_VERSION,
        policy.policy_version,
        breakdowns.length,
        totalGross,
        totalDeductions,
        totalNet,
        params.generationSource,
        params.cronRunId ?? null,
        createdAt,
      );

    for (const b of breakdowns) {
      await db
        .prepare(
          `INSERT INTO payslips (
             id, payroll_run_id, employee_id, data_scope, calculation_version,
             is_draft, salary_structure_id, gross, deductions, net, epf, esi,
             payment_status, paid_amount, outstanding_amount, details, created_at
           ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 'unpaid', 0, ?, ?, ?)`,
        )
        .run(
          id("ps_"),
          runId,
          b.employeeId,
          params.dataScope,
          PAYROLL_CALCULATION_VERSION,
          b.salaryStructureId,
          b.gross,
          b.deductions,
          b.net,
          b.epf,
          b.esi,
          b.net,
          JSON.stringify(b),
          createdAt,
        );

      for (const adjId of b.appliedAdjustmentIds) {
        await db
          .prepare(`UPDATE salary_adjustments SET payroll_run_id = ?, applied_at = ? WHERE id = ? AND payroll_run_id IS NULL`)
          .run(runId, createdAt, adjId);
      }
    }

    if (params.actorUserId) {
      await auditExtended({
        actorUserId: params.actorUserId,
        organizationId: params.organizationId,
        action: "payroll_draft_generated",
        entityType: "payroll_run",
        entityId: runId,
        newValue: {
          periodMonth: params.periodMonth,
          dataScope: params.dataScope,
          employeeCount: breakdowns.length,
          gross: totalGross,
          net: totalNet,
          generationSource: params.generationSource,
        },
      });
    }

    return {
      ok: true as const,
      alreadyExisted: false,
      runId,
      employeeCount: breakdowns.length,
      gross: totalGross,
      deductions: totalDeductions,
      net: totalNet,
    };
  })();
}
