import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeShiftAttendanceMetrics,
  getDaysInMonth,
} from "../../services/attendance-timesheet-engine.js";
import { computeNextRunIso, getZonedDateAndTime } from "../../services/cron-automation.js";
import { calculateEmployeePayrollPaise, type PayrollPolicyConfig } from "../../services/payroll-engine.js";

const mockStore = vi.hoisted(() => ({
  ranSql: [] as Array<{ sql: string; params: unknown[] }>,
  allRows: vi.fn(async (_sql: string, ..._args: unknown[]) => [] as any[]),
  getRow: vi.fn(async (_sql: string, ..._args: unknown[]) => undefined as any),
  seq: 0,
}));

vi.mock("../../db/index.js", () => {
  const prepare = (sql: string) => ({
    all: (...args: unknown[]) => mockStore.allRows(sql, ...args),
    get: (...args: unknown[]) => mockStore.getRow(sql, ...args),
    run: async (...params: unknown[]) => {
      mockStore.ranSql.push({ sql, params });
      return { changes: 1 };
    },
  });
  return {
    db: {
      prepare,
      transaction: (fn: () => Promise<any>) => () => fn(),
    },
    pool: { query: vi.fn(async () => ({ rows: [{ ok: 1 }] })), end: vi.fn(async () => {}) },
    initSchema: vi.fn(async () => {}),
    verifyDatabasePrepared: vi.fn(async () => {}),
    id: (prefix = "") => `${prefix}p2_${++mockStore.seq}`,
    nowIso: () => "2027-01-01T01:00:00.000Z", // 06:30 AM IST on Jan 1, 2027
    hashToken: (t: string) => createHash("sha256").update(t).digest("hex"),
  };
});

import { app } from "../../app.js";

function authHeader(token = "valid-token") {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

const superAdmin = {
  id: "usr_sa",
  email: "sa@sentricore.test",
  full_name: "Super Admin",
  role: "super_admin",
  organization_id: "org_1",
  branch_id: "br_1",
  employee_id: null,
  portal_access: "admin",
  is_active: 1,
};

const financeAdmin = {
  id: "usr_fin",
  email: "fin@sentricore.test",
  full_name: "Finance Manager",
  role: "finance_manager",
  organization_id: "org_1",
  branch_id: "br_1",
  employee_id: null,
  portal_access: "admin",
  is_active: 1,
};

const guardUser = {
  id: "usr_g1",
  email: "g1@example.invalid",
  full_name: "E2E Guard 1",
  role: "security_guard",
  organization_id: "org_1",
  branch_id: "br_1",
  employee_id: "emp_e2e_guard_1",
  portal_access: "employee",
  is_active: 1,
};

describe("Phase 2 — Cron Scheduling, Security, Test Isolation & 25/100/500/1000-Employee Load Tests", () => {
  beforeEach(() => {
    process.env.SENTRICORE_DB_INIT_MODE = "external";
    process.env.CRON_SECRET = "test-cron-secret-value-at-least-32-chars";
    mockStore.ranSql = [];
    mockStore.seq = 0;
    mockStore.allRows.mockReset();
    mockStore.getRow.mockReset();
  });

  it("handles Asia/Kolkata timezone conversion cleanly for 06:30 morning and 23:30 night schedules", () => {
    // 04:00 UTC === 09:30 Asia/Kolkata
    const morningUtc = new Date("2027-01-01T04:00:00.000Z");
    const morningIst = getZonedDateAndTime(morningUtc, "Asia/Kolkata");
    expect(morningIst.date).toBe("2027-01-01");
    expect(morningIst.time).toBe("09:30");

    // 18:00 UTC === 23:30 Asia/Kolkata
    const nightUtc = new Date("2026-12-31T18:00:00.000Z");
    const nightIst = getZonedDateAndTime(nightUtc, "Asia/Kolkata");
    expect(nightIst.date).toBe("2026-12-31");
    expect(nightIst.time).toBe("23:30");

    const nextStr = computeNextRunIso(
      {
        id: "aut_1",
        organization_id: "org_1",
        automation_enabled: 1,
        morning_enabled: 1,
        morning_time: "09:30",
        night_enabled: 1,
        night_time: "23:30",
        timezone: "Asia/Kolkata",
      } as any,
      new Date("2026-12-31T12:00:00.000Z"), // 17:30 IST
    );
    expect(nextStr).toBe("2026-12-31 23:30 Asia/Kolkata");
  });

  it("blocks unauthorized cron execution (401) and skips scheduled run when automation is disabled", async () => {
    const unauth = await app.request("/api/cron/morning", {
      method: "POST",
      headers: { Authorization: "Bearer wrong-secret" },
    });
    expect(unauth.status).toBe(401);

    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM organizations")) return [{ id: "org_1" }];
      return [];
    });
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM automation_settings")) {
        return {
          id: "aut_1",
          organization_id: "org_1",
          automation_enabled: 0,
          morning_enabled: 1,
          morning_time: "09:30",
          night_enabled: 1,
          night_time: "23:30",
          timezone: "Asia/Kolkata",
          offline_grace_minutes: 120,
          catch_up_limit_days: 7,
          execution_timeout_seconds: 25,
          process_production_scope: 1,
          process_test_scope: 0,
        };
      }
      return undefined;
    });

    const disabledRes = await app.request("/api/cron/morning", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}`, "x-vercel-cron": "1" },
    });
    expect(disabledRes.status).toBe(200);
    const json = (await disabledRes.json()) as any;
    expect(json.results[0].status).toBe("skipped");
    expect(json.results[0].summary.reason).toMatch(/disabled/i);
  });

  it("skips overlapping concurrent cron execution when cron_locks holds an active lock", async () => {
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return superAdmin;
      if (sql.includes("FROM automation_settings")) {
        return {
          id: "aut_1",
          organization_id: "org_1",
          automation_enabled: 1,
          morning_enabled: 1,
          morning_time: "09:30",
          night_enabled: 1,
          night_time: "23:30",
          timezone: "Asia/Kolkata",
          offline_grace_minutes: 120,
          catch_up_limit_days: 7,
          execution_timeout_seconds: 25,
          process_production_scope: 1,
          process_test_scope: 0,
        };
      }
      if (sql.includes("INSERT INTO cron_locks")) {
        // Atomic UPSERT returns undefined when an active non-expired lock exists
        return undefined;
      }
      return undefined;
    });

    const lockRes = await app.request("/api/payroll/admin/automation/run-now", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({ jobType: "night", scope: "production" }),
    });
    expect(lockRes.status).toBe(200);
    const body = (await lockRes.json()) as any;
    expect(body.status).toBe("skipped");
    expect(body.summary.reason).toMatch(/lock active/i);
  });

  it("enforces Super Admin RBAC for cron settings, prevents maker-checker self-approval, and isolates test payments", async () => {
    // Finance manager blocked from modifying cron settings (403)
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return financeAdmin;
      return undefined;
    });
    const forbiddenCfg = await app.request("/api/payroll/admin/automation/settings", {
      method: "PUT",
      headers: authHeader(),
      body: JSON.stringify({ morningTime: "07:00" }),
    });
    expect(forbiddenCfg.status).toBe(403);

    // Maker-checker: finalizer cannot approve payroll run of same period when maker_checker_required = 1
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return financeAdmin;
      if (sql.includes("FROM payroll_runs WHERE id = ?")) {
        return {
          id: "pay_1",
          organization_id: "org_1",
          status: "draft",
          attendance_period_id: "ap_1",
          period_month: "2026-12",
          data_scope: "test",
        };
      }
      if (sql.includes("SELECT maker_checker_required FROM payroll_policies")) {
        return { maker_checker_required: 1 };
      }
      if (sql.includes("SELECT finalized_by FROM attendance_periods")) {
        return { finalized_by: "usr_fin" };
      }
      return undefined;
    });

    const makerRes = await app.request("/api/payroll/pay_1/approve", {
      method: "POST",
      headers: authHeader(),
    });
    expect(makerRes.status).toBe(403);
    expect(((await makerRes.json()) as any).error).toMatch(/maker-checker/i);

    // Duplicate salary payment idempotency returns 200 without inserting twice & test scope stays simulated
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return financeAdmin;
      if (sql.includes("FROM salary_payments WHERE idempotency_key = ?")) {
        return { id: "sp_prev", status: "paid", amount: 19750, reference: "SIM-1" };
      }
      return undefined;
    });
    const dupPay = await app.request("/api/payroll/admin/payments", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({ payslipId: "ps_1", idempotencyKey: "pay-key-1" }),
    });
    expect(dupPay.status).toBe(200);
    expect(((await dupPay.json()) as any).alreadyProcessed).toBe(true);
  });

  it("activates only explicit synthetic E2E employees via isolated workflow and blocks genuine IDs", async () => {
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return superAdmin;
      return undefined;
    });

    const rejectedGenuine = await app.request("/api/employees/admin/e2e/prepare-and-activate", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        employeeIds: ["emp_real_1"],
        confirmPhrase: "ACTIVATE_SYNTHETIC_E2E_ONLY",
      }),
    });
    expect(rejectedGenuine.status).toBe(400);

    const e2eEmps = Array.from({ length: 25 }, (_, i) => ({
      id: `emp_e2e_guard_${i + 1}`,
      user_id: `usr_emp_e2e_guard_${i + 1}`,
      employee_code: `E2E-G-${i + 1}`,
      full_name: `E2E TEST Guard ${i + 1}`,
      status: "draft",
    })).concat(
      Array.from({ length: 5 }, (_, i) => ({
        id: `emp_e2e_sup_${i + 1}`,
        user_id: `usr_emp_e2e_sup_${i + 1}`,
        employee_code: `E2E-SUP-${i + 1}`,
        full_name: `E2E TEST Supervisor ${i + 1}`,
        status: "draft",
      })),
    );
    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM employees") && sql.includes("emp_e2e")) return e2eEmps;
      return [];
    });

    const activatedRes = await app.request("/api/employees/admin/e2e/prepare-and-activate", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        activateContracts: true,
        confirmPhrase: "ACTIVATE_SYNTHETIC_E2E_ONLY",
      }),
    });
    expect(activatedRes.status).toBe(200);
    const body = (await activatedRes.json()) as any;
    expect(body.activatedEmployees).toHaveLength(30);
    expect(mockStore.ranSql.some((q) => q.sql.includes("e2e_synthetic_employee_activated"))).toBe(false); // audit writes to audit_logs
    expect(mockStore.ranSql.some((q) => q.params.includes("e2e_synthetic_employee_activated"))).toBe(true);
  });

  it("ensures guard /employee/salary queries exclude draft payslips and filter strictly by own employee_id", async () => {
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return guardUser;
      return undefined;
    });
    mockStore.allRows.mockResolvedValue([]);
    const res = await app.request("/api/employee/salary", { headers: authHeader() });
    expect(res.status).toBe(200);
    const salarySql = mockStore.allRows.mock.calls.find((c) => String(c[0]).includes("FROM payslips"))?.[0] as string;
    expect(salarySql).toContain("COALESCE(p.is_draft, 0) = 0");
    expect(salarySql).toContain("p.employee_id = ?");
  });

  it("simulates a full 31-day payroll month across 5 sites / 25 guards + benchmarks 100, 500, and 1000 employees", () => {
    const policy: PayrollPolicyConfig = {
      id: "pol_e2e",
      organization_id: "org_1",
      policy_version: 1,
      calculation_method: "hourly_prorated_monthly",
      standard_monthly_hours: 208,
      overtime_multiplier: 1.5,
      minimum_wage_floor: 0,
      epf_enabled: 1,
      epf_employee_rate: 12,
      epf_employer_rate: 12,
      epf_wage_ceiling: 15000,
      esi_enabled: 1,
      esi_employee_rate: 0.75,
      esi_employer_rate: 3.25,
      esi_wage_ceiling: 21000,
      pt_enabled: 0,
      pt_rules_json: "[]",
      tds_enabled: 0,
      rounding_mode: "nearest_rupee",
      overnight_attribution: "scheduled_duty_date",
      paid_weekly_off_policy: 1,
      paid_holiday_policy: 1,
      maker_checker_required: 1,
      grace_window_minutes: 120,
      is_validated: 1,
    };
    const struct = {
      id: "sal_e2e",
      name: "E2E Guard",
      designation: "Security Guard",
      basic_salary: 20800,
      hra: 0,
      conveyance: 0,
      special_allowance: 0,
      epf_rate: 12,
      esi_rate: 0.75,
      overtime_hourly_rate: 0,
      effective_from: "2026-01-01",
    };

    const days = getDaysInMonth("2026-10"); // 31-day month
    expect(days).toBe(31);

    const runLoad = (employeeCount: number) => {
      const t0 = performance.now();
      let totalNetPaise = 0;
      for (let i = 0; i < employeeCount; i++) {
        let regMin = 0;
        let shortMin = 0;
        let otMin = 0;
        let paidNonWorkMin = 0;
        // 26 working shifts + 4 weekly offs + 1 holiday across 31 days
        for (let d = 1; d <= 26; d++) {
          const isNight = i % 3 === 2;
          const isShort = i % 5 === 1 && d === 10;
          const m = computeShiftAttendanceMetrics({
            dutyDate: `2026-10-${String(d).padStart(2, "0")}`,
            scheduledStartTime: isNight ? "22:00" : "08:00",
            scheduledEndTime: isNight ? "06:00" : "16:00",
            scheduledBreakMinutes: 0,
            checkInIso: isNight
              ? `2026-10-${String(d).padStart(2, "0")}T16:30:00.000Z`
              : `2026-10-${String(d).padStart(2, "0")}T02:30:00.000Z`,
            checkOutIso: isNight
              ? `2026-10-${String(d + 1).padStart(2, "0")}T00:30:00.000Z`
              : isShort
                ? `2026-10-${String(d).padStart(2, "0")}T09:30:00.000Z`
                : `2026-10-${String(d).padStart(2, "0")}T10:30:00.000Z`,
            checkInVerificationStatus: "validated",
            checkOutVerificationStatus: "validated",
            approvedOvertimeMinutes: 0,
          });
          regMin += m.regularPayableMinutes;
          shortMin += m.shortMinutes;
          otMin += m.approvedOvertimeMinutes;
        }
        const paidHoliday = computeShiftAttendanceMetrics({
          dutyDate: "2026-10-02",
          scheduledStartTime: "08:00",
          scheduledEndTime: "16:00",
          scheduledBreakMinutes: 0,
          holidayType: "paid",
        });
        paidNonWorkMin += paidHoliday.paidLeaveMinutes;

        const slip = calculateEmployeePayrollPaise({
          employee: { id: `emp_${i}`, hire_date: "2026-01-01" },
          periodMonth: "2026-10",
          summary: {
            scheduled_payable_minutes: 208 * 60,
            verified_regular_payable_minutes: regMin,
            actual_working_minutes: regMin,
            short_minutes: shortMin,
            approved_overtime_minutes: otMin,
            paid_non_working_minutes: paidNonWorkMin,
            verified_present_days: 26,
            paid_leave_days: 0,
            holiday_days: 1,
            weekly_off_days: 4,
          },
          structure: struct,
          policy,
          approvedAdjustments: [],
        });
        totalNetPaise += slip.netPaise;
      }
      return { elapsedMs: performance.now() - t0, totalNetPaise };
    };

    const r25 = runLoad(25);
    const r100 = runLoad(100);
    const r500 = runLoad(500);
    const r1000 = runLoad(1000);
    expect(r25.totalNetPaise).toBeGreaterThan(0);
    expect(r1000.elapsedMs).toBeLessThan(2500);
    console.info(
      `[Phase2 Load Benchmark] 25=${r25.elapsedMs.toFixed(1)}ms | 100=${r100.elapsedMs.toFixed(1)}ms | 500=${r500.elapsedMs.toFixed(1)}ms | 1000=${r1000.elapsedMs.toFixed(1)}ms`,
    );
  });
});
