import { describe, expect, it } from "vitest";
import {
  computeShiftAttendanceMetrics,
  getDaysInMonth,
} from "../../services/attendance-timesheet-engine.js";
import {
  calculateEmployeePayrollPaise,
  resolveEffectiveStructure,
  type EmployeeSalaryStructure,
  type PayrollPolicyConfig,
} from "../../services/payroll-engine.js";

const basePolicy: PayrollPolicyConfig = {
  id: "pol_1",
  organization_id: "org_1",
  policy_version: 1,
  calculation_method: "hourly_prorated_monthly",
  standard_monthly_hours: 240,
  overtime_multiplier: null,
  minimum_wage_floor: 0,
  epf_enabled: 1,
  epf_employee_rate: 12,
  epf_employer_rate: 12,
  epf_wage_ceiling: 15000,
  esi_enabled: 1,
  esi_employee_rate: 0.75,
  esi_employer_rate: 3.25,
  esi_wage_ceiling: 21000,
  pt_enabled: 1,
  pt_rules_json: JSON.stringify([{ minGross: 15000, maxGross: null, amount: 200 }]),
  tds_enabled: 0,
  rounding_mode: "nearest_rupee",
  overnight_attribution: "scheduled_duty_date",
  paid_weekly_off_policy: 1,
  paid_holiday_policy: 1,
  maker_checker_required: 1,
  grace_window_minutes: 120,
  is_validated: 1,
};

describe("Phase 2 — Shift-Wise Attendance Calculation Engine", () => {
  it("computes Example A: 7h worked on 8h shift => 420 actual, 60 short, 420 regular payable", () => {
    const res = computeShiftAttendanceMetrics({
      dutyDate: "2026-12-10",
      scheduledStartTime: "08:00",
      scheduledEndTime: "16:00",
      scheduledBreakMinutes: 0,
      checkInIso: "2026-12-10T02:30:00.000Z", // 08:00 IST
      checkOutIso: "2026-12-10T09:30:00.000Z", // 15:00 IST
      checkInVerificationStatus: "validated",
      checkOutVerificationStatus: "validated",
      now: new Date("2026-12-12T00:00:00.000Z"),
    });
    expect(res.scheduledPayableMinutes).toBe(480);
    expect(res.actualWorkingMinutes).toBe(420);
    expect(res.regularPayableMinutes).toBe(420);
    expect(res.shortMinutes).toBe(60);
    expect(res.earlyDepartureMinutes).toBe(60);
    expect(res.potentialOvertimeMinutes).toBe(0);
    expect(res.attendanceStatus).toBe("early_departure");
    expect(res.payrollEligible).toBe(true);
  });

  it("computes Example B: 9h worked on 8h shift => 480 regular payable, 60 potential OT, capped by approved OT", () => {
    const pendingOt = computeShiftAttendanceMetrics({
      dutyDate: "2026-12-10",
      scheduledStartTime: "08:00",
      scheduledEndTime: "16:00",
      scheduledBreakMinutes: 0,
      checkInIso: "2026-12-10T02:30:00.000Z", // 08:00 IST
      checkOutIso: "2026-12-10T11:30:00.000Z", // 17:00 IST
      checkInVerificationStatus: "validated",
      checkOutVerificationStatus: "validated",
      hasPendingOvertimeRequest: true,
      approvedOvertimeMinutes: 0,
      now: new Date("2026-12-12T00:00:00.000Z"),
    });
    expect(pendingOt.actualWorkingMinutes).toBe(540);
    expect(pendingOt.regularPayableMinutes).toBe(480);
    expect(pendingOt.potentialOvertimeMinutes).toBe(60);
    expect(pendingOt.approvedOvertimeMinutes).toBe(0);
    expect(pendingOt.attendanceStatus).toBe("pending_overtime");
    expect(pendingOt.payrollEligible).toBe(true);

    const approvedOt = computeShiftAttendanceMetrics({
      dutyDate: "2026-12-10",
      scheduledStartTime: "08:00",
      scheduledEndTime: "16:00",
      scheduledBreakMinutes: 0,
      checkInIso: "2026-12-10T02:30:00.000Z",
      checkOutIso: "2026-12-10T11:30:00.000Z",
      checkInVerificationStatus: "validated",
      checkOutVerificationStatus: "validated",
      approvedOvertimeMinutes: 60,
      now: new Date("2026-12-12T00:00:00.000Z"),
    });
    expect(approvedOt.approvedOvertimeMinutes).toBe(60);
    expect(approvedOt.attendanceStatus).toBe("present");
  });

  it("computes Example C & month-boundary overnight shift attributed strictly to scheduled duty date", () => {
    // 2026-12-31 22:00 IST (16:30 UTC) -> 2027-01-01 06:00 IST (00:30 UTC)
    const overnight = computeShiftAttendanceMetrics({
      dutyDate: "2026-12-31",
      scheduledStartTime: "22:00",
      scheduledEndTime: "06:00",
      scheduledBreakMinutes: 0,
      checkInIso: "2026-12-31T16:30:00.000Z",
      checkOutIso: "2027-01-01T00:30:00.000Z",
      checkInVerificationStatus: "validated",
      checkOutVerificationStatus: "validated",
      now: new Date("2027-01-02T00:00:00.000Z"),
    });
    expect(overnight.dutyDate).toBe("2026-12-31");
    expect(overnight.scheduledDurationMinutes).toBe(480);
    expect(overnight.actualWorkingMinutes).toBe(480);
    expect(overnight.shortMinutes).toBe(0);
    expect(overnight.attendanceStatus).toBe("present");
  });

  it("applies unpaid break once and covers leave, holiday, weekly off, missing punches, duplicate, grace window", () => {
    const withBreak = computeShiftAttendanceMetrics({
      dutyDate: "2026-12-05",
      scheduledStartTime: "08:00",
      scheduledEndTime: "16:30",
      scheduledBreakMinutes: 30,
      checkInIso: "2026-12-05T02:30:00.000Z",
      checkOutIso: "2026-12-05T11:00:00.000Z",
      checkInVerificationStatus: "validated",
      checkOutVerificationStatus: "validated",
    });
    expect(withBreak.scheduledDurationMinutes).toBe(510);
    expect(withBreak.scheduledPayableMinutes).toBe(480);
    expect(withBreak.actualElapsedMinutes).toBe(510);
    expect(withBreak.applicableBreakMinutes).toBe(30);
    expect(withBreak.actualWorkingMinutes).toBe(480);

    // Grace window: shift 08:00-16:00 IST ends 10:30 UTC; at 11:30 UTC (inside 120m grace) NOT absent yet
    const insideGrace = computeShiftAttendanceMetrics({
      dutyDate: "2026-12-10",
      scheduledStartTime: "08:00",
      scheduledEndTime: "16:00",
      scheduledBreakMinutes: 0,
      graceWindowMinutes: 120,
      now: new Date("2026-12-10T11:30:00.000Z"),
    });
    expect(insideGrace.attendanceStatus).toBe("scheduled");

    const pastGrace = computeShiftAttendanceMetrics({
      dutyDate: "2026-12-10",
      scheduledStartTime: "08:00",
      scheduledEndTime: "16:00",
      scheduledBreakMinutes: 0,
      graceWindowMinutes: 120,
      now: new Date("2026-12-10T13:00:00.000Z"),
    });
    expect(pastGrace.attendanceStatus).toBe("absent");

    expect(
      computeShiftAttendanceMetrics({
        dutyDate: "2026-12-10",
        scheduledStartTime: "08:00",
        scheduledEndTime: "16:00",
        scheduledBreakMinutes: 0,
        leaveStatus: "approved_paid",
      }).paidLeaveMinutes,
    ).toBe(480);

    expect(
      computeShiftAttendanceMetrics({
        dutyDate: "2026-12-10",
        scheduledStartTime: "08:00",
        scheduledEndTime: "16:00",
        scheduledBreakMinutes: 0,
        holidayType: "paid",
      }).attendanceStatus,
    ).toBe("paid_holiday");

    expect(
      computeShiftAttendanceMetrics({
        dutyDate: "2026-12-10",
        scheduledStartTime: "08:00",
        scheduledEndTime: "16:00",
        scheduledBreakMinutes: 0,
        isWeeklyOff: true,
      }).attendanceStatus,
    ).toBe("weekly_off");

    expect(
      computeShiftAttendanceMetrics({
        dutyDate: "2026-12-10",
        scheduledStartTime: "08:00",
        scheduledEndTime: "16:00",
        scheduledBreakMinutes: 0,
        checkInIso: "2026-12-10T02:30:00.000Z",
      }).attendanceStatus,
    ).toBe("missing_check_out");

    expect(
      computeShiftAttendanceMetrics({
        dutyDate: "2026-12-10",
        scheduledStartTime: "08:00",
        scheduledEndTime: "16:00",
        scheduledBreakMinutes: 0,
        checkOutIso: "2026-12-10T10:30:00.000Z",
      }).attendanceStatus,
    ).toBe("missing_check_in");

    expect(
      computeShiftAttendanceMetrics({
        dutyDate: "2026-12-10",
        scheduledStartTime: "08:00",
        scheduledEndTime: "16:00",
        scheduledBreakMinutes: 0,
        checkInIso: "2026-12-10T02:30:00.000Z",
        checkOutIso: "2026-12-10T10:30:00.000Z",
        checkInVerificationStatus: "validated",
        checkOutVerificationStatus: "validated",
        duplicateCheckIns: 2,
      }).payrollEligible,
    ).toBe(false);
  });
});

describe("Phase 2 — Financial Accuracy & Statutory Payroll Calculations", () => {
  it("matches independently computed ₹24,000 / 240h * 210h + 5h OT*₹150, EPF ceiling, ESI & PT", () => {
    // Independent hand calculation:
    // Package: Basic 14,000 + HRA 6,000 + Conv 2,000 + Special 2,000 = ₹24,000 / month
    // Standard hours = 240h => Hourly rate = 24000 / 240 = ₹100/hr
    // Regular hours verified = 210h (12600m) => Regular earned = 210 * 100 = ₹21,000
    // Approved OT = 5h (300m) * ₹150/hr = ₹750
    // Gross = 21,000 + 750 = ₹21,750
    // EPF = 12% of min(21,000, 15,000 wage ceiling) = 12% * 15,000 = ₹1,800
    // ESI = Gross ₹21,750 > ₹21,000 ceiling => ₹0
    // PT = ₹200 (>= ₹15,000 slab)
    // Total Deductions = 1800 + 0 + 200 = ₹2,000
    // Net = 21,750 - 2,000 = ₹19,750
    const struct: EmployeeSalaryStructure = {
      id: "sal_guard",
      name: "Guard Grade A",
      designation: "Security Guard",
      basic_salary: 14000,
      hra: 6000,
      conveyance: 2000,
      special_allowance: 2000,
      epf_rate: 12,
      esi_rate: 0.75,
      overtime_hourly_rate: 150,
      effective_from: "2026-01-01",
    };

    const res = calculateEmployeePayrollPaise({
      employee: { id: "emp_1", hire_date: "2026-01-01" },
      periodMonth: "2026-12",
      summary: {
        scheduled_payable_minutes: 14400,
        verified_regular_payable_minutes: 12600,
        actual_working_minutes: 12900,
        short_minutes: 1800,
        approved_overtime_minutes: 300,
        paid_non_working_minutes: 0,
        verified_present_days: 26,
        paid_leave_days: 0,
        holiday_days: 0,
        weekly_off_days: 4,
      },
      structure: struct,
      policy: basePolicy,
      approvedAdjustments: [],
    });

    expect(res.hourlyRatePaise).toBe(10000);
    expect(res.regularEarnedPaise).toBe(2100000);
    expect(res.overtimeEarningsPaise).toBe(75000);
    expect(res.gross).toBe(21750);
    expect(res.epf).toBe(1800);
    expect(res.esi).toBe(0);
    expect(res.pt).toBe(200);
    expect(res.deductions).toBe(2000);
    expect(res.net).toBe(19750);
  });

  it("handles leap-year February (29 days), 28/30/31-day months, mid-month joining proration, ESI <= 21k & adjustments", () => {
    expect(getDaysInMonth("2024-02")).toBe(29);
    expect(getDaysInMonth("2025-02")).toBe(28);
    expect(getDaysInMonth("2026-04")).toBe(30);
    expect(getDaysInMonth("2026-12")).toBe(31);

    // Mid-month joining on 2024-02-15 (15 eligible days out of 29 days in leap Feb 2024)
    // Package ₹29,000 / 240h std -> hourly rate ₹120.83/hr; worked 120h (50% of 240h) => ₹14,500
    // (capped at tenure ceiling 29,000 * 15 / 29 = ₹15,000; NO double proration!)
    // + ₹500 bonus adjustment = ₹15,000 gross
    // EPF = 12% of ₹14,500 = ₹1,740; ESI = 0.75% of ₹15,000 = ₹113 (nearest_rupee); PT = ₹200 (>= ₹15,000 slab); Deduction adj = ₹100
    // Deductions = 1,740 + 113 + 200 + 100 = ₹2,153; Net = 15,000 - 2,153 = ₹12,847
    const struct: EmployeeSalaryStructure = {
      id: "sal_2",
      name: "Standard Guard",
      designation: "Security Guard",
      basic_salary: 29000,
      hra: 0,
      conveyance: 0,
      special_allowance: 0,
      epf_rate: 12,
      esi_rate: 0.75,
      overtime_hourly_rate: 0,
      effective_from: "2024-01-01",
    };

    const res = calculateEmployeePayrollPaise({
      employee: { id: "emp_feb", hire_date: "2024-02-15" },
      periodMonth: "2024-02",
      summary: {
        scheduled_payable_minutes: 7200,
        verified_regular_payable_minutes: 7200,
        actual_working_minutes: 7200,
        short_minutes: 0,
        approved_overtime_minutes: 0,
        paid_non_working_minutes: 0,
        verified_present_days: 15,
        paid_leave_days: 0,
        holiday_days: 0,
        weekly_off_days: 0,
      },
      structure: struct,
      policy: basePolicy,
      approvedAdjustments: [
        { id: "adj_1", adjustment_type: "bonus", amount: 500 },
        { id: "adj_2", adjustment_type: "deduction", amount: 100 },
      ],
    });

    expect(res.eligibleDays).toBe(15);
    expect(res.totalCalendarDays).toBe(29);
    expect(res.regularEarnedPaise).toBe(1450000);
    expect(res.gross).toBe(15000);
    expect(res.epf).toBe(1740);
    expect(res.esi).toBe(113);
    expect(res.pt).toBe(200);
    expect(res.deductions).toBe(2153);
    expect(res.net).toBe(12847);
  });

  it("prioritizes effective-dated employee salary override and refuses unconfigured overtime rate", () => {
    const structures: EmployeeSalaryStructure[] = [
      {
        id: "sal_desig",
        name: "Desig Default",
        designation: "Security Guard",
        basic_salary: 18000,
        hra: 0,
        conveyance: 0,
        special_allowance: 0,
        epf_rate: 12,
        esi_rate: 0.75,
        overtime_hourly_rate: 0,
        effective_from: "2026-01-01",
      },
      {
        id: "sal_override",
        name: "Senior Post Override",
        designation: "Security Guard",
        employee_id: "emp_99",
        basic_salary: 24000,
        hra: 0,
        conveyance: 0,
        special_allowance: 0,
        epf_rate: 12,
        esi_rate: 0.75,
        overtime_hourly_rate: 0,
        effective_from: "2026-12-01",
      },
    ];
    const resolved = resolveEffectiveStructure({ id: "emp_99", designation: "Security Guard" }, structures, "2026-12-01", "2026-12-31");
    expect(resolved?.id).toBe("sal_override");

    expect(() =>
      calculateEmployeePayrollPaise({
        employee: { id: "emp_99", hire_date: "2026-01-01" },
        periodMonth: "2026-12",
        summary: {
          scheduled_payable_minutes: 14400,
          verified_regular_payable_minutes: 14400,
          actual_working_minutes: 14520,
          short_minutes: 0,
          approved_overtime_minutes: 120,
          paid_non_working_minutes: 0,
          verified_present_days: 30,
          paid_leave_days: 0,
          holiday_days: 0,
          weekly_off_days: 0,
        },
        structure: resolved!,
        policy: basePolicy, // overtime_multiplier is null and overtime_hourly_rate is 0
        approvedAdjustments: [],
      }),
    ).toThrow(/overtime rate/i);
  });
});
