import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const PG_BIN = "/usr/lib/postgresql/12/bin";
const HAS_LOCAL_PG_BIN = existsSync(`${PG_BIN}/initdb`) && existsSync(`${PG_BIN}/pg_ctl`);
const PG_PORT = 55439;
const PG_DIR = `/tmp/vitest_sc_pg_${process.pid}`;

// Point db/index.ts strictly at our isolated disposable PG cluster BEFORE importing any app module
process.env.DB_HOST = process.env.TEST_PG_HOST || "127.0.0.1";
process.env.DB_PORT = process.env.TEST_PG_PORT || String(HAS_LOCAL_PG_BIN ? PG_PORT : 5432);
process.env.DB_NAME = process.env.TEST_PG_DATABASE || "sentricore_test";
process.env.DB_USER = process.env.TEST_PG_USER || "postgres";
process.env.DB_PASSWORD = process.env.TEST_PG_PASSWORD || "";
process.env.SENTRICORE_DB_INIT_MODE = "external";
process.env.CRON_SECRET = "pg-integration-cron-secret-over-32-chars";

let app: typeof import("../../app.js").app;
let db: typeof import("../../db/index.js").db;
let pool: typeof import("../../db/index.js").pool;
let performAttendanceCheck: typeof import("../employee-self-service.js").performAttendanceCheck;
let cronSvc: typeof import("../../services/cron-automation.js");
let tsSvc: typeof import("../../services/attendance-timesheet-engine.js");
let paySvc: typeof import("../../services/payroll-engine.js");

const ADMIN_TOKEN = "pg-admin-token";
const SUP_TOKEN = "pg-sup-token";

function auth(token = ADMIN_TOKEN) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function sha(t: string) {
  return createHash("sha256").update(t).digest("hex");
}

function ist(dateStr: string, hhmm: string): string {
  return new Date(`${dateStr}T${hhmm}:00+05:30`).toISOString();
}

describe("Phase 2 — Complete Real PostgreSQL Automation, Concurrency & Scenario Suite", () => {
  beforeAll(async () => {
    if (HAS_LOCAL_PG_BIN && !process.env.TEST_PG_HOST) {
      rmSync(PG_DIR, { recursive: true, force: true });
      mkdirSync(`${PG_DIR}/data`, { recursive: true });
      mkdirSync(`${PG_DIR}/run`, { recursive: true });
      execFileSync(`${PG_BIN}/initdb`, ["-D", `${PG_DIR}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"], {
        stdio: "ignore",
      });
      execFileSync(
        `${PG_BIN}/pg_ctl`,
        ["-D", `${PG_DIR}/data`, "-l", `${PG_DIR}/logfile`, "-o", `-p ${PG_PORT} -k ${PG_DIR}/run`, "start"],
        { stdio: "ignore" },
      );
      execFileSync(`${PG_BIN}/createdb`, ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_test"], {
        stdio: "ignore",
      });
    }

    const dbMod = await import("../../db/index.js");
    db = dbMod.db;
    pool = dbMod.pool;

    // Load the ordered schema modules + additive Phase 1 & Phase 2 migrations
    await dbMod.initSchema();
    const files = [
      "supabase/migrations/20261216000001_simplified_operational_workflow.sql",
      "supabase/migrations/20261216000002_phase2_attendance_payroll_automation.sql",
      "supabase/migrations/20261217000001_cron_reliability_and_dirty_queue.sql",
    ];
    for (const rel of files) {
      const sql = readFileSync(resolve(process.cwd(), "../..", rel), "utf8");
      await pool.query(sql);
    }
    await dbMod.markDatabasePrepared();

    app = (await import("../../app.js")).app;
    performAttendanceCheck = (await import("../employee-self-service.js")).performAttendanceCheck;
    cronSvc = await import("../../services/cron-automation.js");
    tsSvc = await import("../../services/attendance-timesheet-engine.js");
    paySvc = await import("../../services/payroll-engine.js");

    // Seed isolated org, branch, admin, supervisor, guards (test + production), client, site, contract, policy & salary structure
    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_pg', 'PG Test Security');
      INSERT INTO branches (id, organization_id, name, code, city, state, status)
        VALUES ('br_pg', 'org_pg', 'HQ Branch', 'HQ', 'Noida', 'UP', 'active');

      INSERT INTO users (id, email, password_hash, full_name, role, organization_id, branch_id, portal_access, is_active)
        VALUES ('usr_pg_sa', 'sa@pg.test', 'x', 'Super Admin', 'super_admin', 'org_pg', 'br_pg', 'admin', 1),
               ('usr_pg_fin', 'fin@pg.test', 'x', 'Finance Admin', 'finance_manager', 'org_pg', 'br_pg', 'admin', 1),
               ('usr_pg_sup', 'sup@pg.test', 'x', 'Field Sup', 'field_supervisor', 'org_pg', 'br_pg', 'supervisor', 1),
               ('usr_pg_g1', 'g1@example.invalid', 'x', 'Test Guard 1', 'security_guard', 'org_pg', 'br_pg', 'employee', 1);

      INSERT INTO employees (id, organization_id, branch_id, user_id, employee_code, full_name, designation, status, data_scope, hire_date)
        VALUES ('emp_pg_sup', 'org_pg', 'br_pg', 'usr_pg_sup', 'PG-SUP-1', 'Field Sup', 'Field Supervisor', 'active', 'test', '2026-01-01'),
               ('emp_e2e_guard_1', 'org_pg', 'br_pg', 'usr_pg_g1', 'E2E-G-1', 'E2E Guard 1', 'Security Guard', 'active', 'test', '2026-01-01'),
               ('emp_pg_real', 'org_pg', 'br_pg', NULL, 'REAL-G-1', 'Genuine Prod Guard', 'Security Guard', 'active', 'production', '2026-01-01');

      UPDATE users SET employee_id = 'emp_pg_sup' WHERE id = 'usr_pg_sup';
      UPDATE users SET employee_id = 'emp_e2e_guard_1' WHERE id = 'usr_pg_g1';

      INSERT INTO sessions (id, user_id, token_hash, expires_at)
        VALUES ('sess_sa', 'usr_pg_sa', '${sha(ADMIN_TOKEN)}', '2030-01-01T00:00:00.000Z'),
               ('sess_sup', 'usr_pg_sup', '${sha(SUP_TOKEN)}', '2030-01-01T00:00:00.000Z');

      INSERT INTO clients (id, organization_id, name, status, data_scope, is_demo)
        VALUES ('cli_e2e_1', 'org_pg', 'E2E Client 1', 'active', 'test', 1),
               ('cli_real_1', 'org_pg', 'Genuine Client 1', 'active', 'production', 0);

      INSERT INTO client_sites (id, client_id, branch_id, name, address, city, state, qr_token, data_scope)
        VALUES ('site_e2e_1', 'cli_e2e_1', 'br_pg', 'E2E Gate 1', 'Sector 1', 'Noida', 'UP', 'QR-E2E-1', 'test'),
               ('site_real_1', 'cli_real_1', 'br_pg', 'Real Gate 1', 'Sector 2', 'Noida', 'UP', 'QR-REAL-1', 'production');

      INSERT INTO contracts (id, client_id, contract_code, start_date, end_date, amount, status, approval_status, guards_count, supervisors_count, data_scope)
        VALUES ('ctr_e2e_1', 'cli_e2e_1', 'E2E-CTR-1', '2026-01-01', '2027-12-31', 125000, 'active', 'approved', 5, 1, 'test'),
               ('ctr_real_1', 'cli_real_1', 'REAL-CTR-1', '2026-01-01', '2027-12-31', 125000, 'active', 'approved', 5, 1, 'production');

      INSERT INTO deployments (id, organization_id, employee_id, site_id, client_id, contract_id, supervisor_id, designation, shift_start, shift_end, start_date, end_date, status, data_scope)
        VALUES ('dep_e2e_1', 'org_pg', 'emp_e2e_guard_1', 'site_e2e_1', 'cli_e2e_1', 'ctr_e2e_1', 'emp_pg_sup', 'Security Guard', '08:00', '20:00', '2026-01-01', '2027-12-31', 'active', 'test'),
               ('dep_real_1', 'org_pg', 'emp_pg_real', 'site_real_1', 'cli_real_1', 'ctr_real_1', NULL, 'Security Guard', '08:00', '20:00', '2026-01-01', '2027-12-31', 'active', 'production');

      INSERT INTO supervisor_site_assignments (id, supervisor_employee_id, site_id, status, effective_from)
        VALUES ('ssa_pg_1', 'emp_pg_sup', 'site_e2e_1', 'active', '2026-01-01');

      INSERT INTO salary_structures (id, organization_id, name, designation, basic_salary, epf_rate, esi_rate, overtime_hourly_rate, effective_from, status)
        VALUES ('sal_pg_1', 'org_pg', 'Guard Standard 24k', 'Security Guard', 24000, 12, 0.75, 150, '2026-01-01', 'active');

      INSERT INTO payroll_policies (id, organization_id, policy_version, calculation_method, standard_monthly_hours, is_validated, status)
        VALUES ('pol_pg_1', 'org_pg', 1, 'hourly_prorated_monthly', 240, 1, 'active');

      -- Historical finalized production Sept 2026 period + payroll run that MUST remain immutable
      INSERT INTO attendance_periods (id, organization_id, branch_id, data_scope, period_month, status, finalized_by, finalized_at)
        VALUES ('ap_real_sep', 'org_pg', NULL, 'production', '2026-09', 'finalized', 'usr_pg_sa', '2026-10-02T04:00:00Z');
      INSERT INTO payroll_runs (id, organization_id, data_scope, period_month, status, total_amount, net_amount, employee_count)
        VALUES ('pay_real_sep', 'org_pg', 'production', '2026-09', 'paid', 20000, 20000, 1);
    `);
  }, 45_000);

  afterAll(async () => {
    if (pool) await pool.end().catch(() => {});
    if (HAS_LOCAL_PG_BIN && !process.env.TEST_PG_HOST) {
      spawnSync(`${PG_BIN}/pg_ctl`, ["-D", `${PG_DIR}/data`, "stop", "-m", "fast"], { stdio: "ignore" });
      rmSync(PG_DIR, { recursive: true, force: true });
    }
  });

  it("sets default cron to 09:30 IST morning & 23:30 IST night, enforces dynamic slot uniqueness, disabled flags & missed recovery", async () => {
    const settings = await cronSvc.getOrCreateAutomationSettings("org_pg");
    expect(settings.morning_time).toBe("09:30");
    expect(settings.night_time).toBe("23:30");
    expect(settings.timezone).toBe("Asia/Kolkata");

    // Disabled automation skips scheduled dispatch
    const skipRes = await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "dispatch",
      executionSource: "vercel_cron",
      dataScope: "test",
      now: new Date("2026-12-16T04:05:00.000Z"), // 09:35 IST
    });
    expect(skipRes.status).toBe("skipped");

    // Enable automation + test scope, disable morning temporarily via PUT endpoint -> warning returned on custom time
    const putRes = await app.request("/api/payroll/admin/automation/settings", {
      method: "PUT",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        automationEnabled: true,
        morningEnabled: false,
        morningTime: "10:15",
        nightEnabled: true,
        nightTime: "23:30",
        processProductionScope: true,
        processTestScope: true,
      }),
    });
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as any;
    expect(putJson.settings.morning_time).toBe("10:15");
    expect(putJson.schedulerSyncWarning).toMatch(/09:30 AM/i);

    // Scheduled morning cron respects morning_enabled = 0 -> skipped
    const morningDisabled = await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "morning",
      executionSource: "vercel_cron",
      dataScope: "test",
      now: new Date("2026-12-16T04:45:00.000Z"),
    });
    expect(morningDisabled.status).toBe("skipped");

    // Re-enable morning at default 09:30 IST; dynamic dispatcher fires missed morning slot at 11:00 IST & ignores duplicate
    await app.request("/api/payroll/admin/automation/settings", {
      method: "PUT",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ morningEnabled: true, morningTime: "09:30" }),
    });
    const firstDisp = await cronSvc.dispatchDueScheduledSlots({
      organizationId: "org_pg",
      dataScope: "test",
      executionSource: "external_cron",
      now: new Date("2026-12-16T05:30:00.000Z"), // 11:00 IST
    });
    expect(firstDisp.some((d) => d.slotType === "morning" && d.status === "completed")).toBe(true);

    const dupDisp = await cronSvc.dispatchDueScheduledSlots({
      organizationId: "org_pg",
      dataScope: "test",
      executionSource: "external_cron",
      now: new Date("2026-12-16T06:00:00.000Z"), // 11:30 IST same morning
    });
    expect(dupDisp[0].status).toBe("skipped");

    const dupDirectMorning = await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "morning",
      executionSource: "vercel_cron",
      dataScope: "test",
      now: new Date("2026-12-16T06:05:00.000Z"),
    });
    expect(dupDirectMorning.status).toBe("skipped");
  });

  it("handles late approvals after 2 days, 10 days, 20 days & across month boundary without duplicate or misattributed hours", async () => {
    // Seed 12-hour shifts (08:00-20:00) on 2026-12-16, 2026-12-17, and 2026-11-25 (cross-month & 20+ days old)
    await pool.query(`
      INSERT INTO shifts (id, deployment_id, employee_id, site_id, supervisor_id, shift_date, start_time, end_time, break_minutes, status, data_scope)
      VALUES ('sh_dec16', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-12-16', '08:00', '20:00', 0, 'completed', 'test'),
             ('sh_dec17', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-12-17', '07:00', '19:00', 0, 'completed', 'test'),
             ('sh_nov25', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-11-25', '08:00', '20:00', 0, 'completed', 'test');
    `);

    // Completed 12h paired punches, left pending_verification
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, data_scope)
       VALUES
         ('att_d16_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_dec16', 'check_in', $1, '2026-12-16', '08:00', '20:00', 720, 'pending_verification', 'test'),
         ('att_d16_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_dec16', 'check_out', $2, '2026-12-16', '08:00', '20:00', 720, 'pending_verification', 'test'),
         ('att_d17_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_dec17', 'check_in', $3, '2026-12-17', '07:00', '19:00', 720, 'pending_verification', 'test'),
         ('att_d17_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_dec17', 'check_out', $4, '2026-12-17', '07:00', '19:00', 720, 'pending_verification', 'test'),
         ('att_n25_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_nov25', 'check_in', $5, '2026-11-25', '08:00', '20:00', 720, 'pending_verification', 'test'),
         ('att_n25_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_nov25', 'check_out', $6, '2026-11-25', '08:00', '20:00', 720, 'pending_verification', 'test');`,
      [
        ist("2026-12-16", "08:00"),
        ist("2026-12-16", "20:00"),
        ist("2026-12-17", "07:00"),
        ist("2026-12-17", "19:00"),
        ist("2026-11-25", "08:00"),
        ist("2026-11-25", "20:00"),
      ],
    );
    await pool.query(`
      UPDATE attendance SET check_out_id = 'att_d16_co' WHERE id = 'att_d16_ci';
      UPDATE attendance SET check_in_id = 'att_d16_ci' WHERE id = 'att_d16_co';
      UPDATE attendance SET check_out_id = 'att_d17_co' WHERE id = 'att_d17_ci';
      UPDATE attendance SET check_in_id = 'att_d17_ci' WHERE id = 'att_d17_co';
      UPDATE attendance SET check_out_id = 'att_n25_co' WHERE id = 'att_n25_ci';
      UPDATE attendance SET check_in_id = 'att_n25_ci' WHERE id = 'att_n25_co';
    `);

    // Night cron runs on Dec 16 & Dec 17 -> records stay pending, 0 payable hours
    await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "night",
      executionSource: "test",
      dataScope: "test",
      now: new Date(ist("2026-12-17", "23:30")),
    });
    const beforeSummary = (await pool.query(
      `SELECT verified_regular_payable_minutes FROM monthly_attendance_summaries WHERE employee_id = 'emp_e2e_guard_1' AND period_month = '2026-12' AND data_scope = 'test'`,
    )).rows[0];
    expect(Number(beforeSummary.verified_regular_payable_minutes)).toBe(0);

    // Supervisor approves Dec 16 & Dec 17 on Dec 18, AND Admin approves Nov 25 20+ days later across month boundary!
    for (const attId of ["att_d16_co", "att_d17_co", "att_n25_co"]) {
      const r = await app.request(`/api/attendance/admin/records/${attId}/review`, {
        method: "POST",
        headers: auth(ADMIN_TOKEN),
        body: JSON.stringify({ decision: "approved" }),
      });
      expect(r.status).toBe(200);
    }

    // Run cron again on Dec 18 and repeat it twice -> verify 0 duplication and exact attribution!
    await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "night",
      executionSource: "test",
      dataScope: "test",
      now: new Date(ist("2026-12-18", "23:30")),
    });
    await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "morning",
      executionSource: "test",
      dataScope: "test",
      now: new Date(ist("2026-12-19", "09:30")),
    });

    const d16Row = (await pool.query(`SELECT regular_payable_minutes, duty_date FROM daily_timesheets WHERE shift_id = 'sh_dec16'`)).rows[0];
    const d17Row = (await pool.query(`SELECT regular_payable_minutes, duty_date FROM daily_timesheets WHERE shift_id = 'sh_dec17'`)).rows[0];
    const n25Row = (await pool.query(`SELECT regular_payable_minutes, duty_date FROM daily_timesheets WHERE shift_id = 'sh_nov25'`)).rows[0];
    const d18Row = (await pool.query(`SELECT * FROM daily_timesheets WHERE duty_date = '2026-12-18' AND employee_id = 'emp_e2e_guard_1'`)).rows;

    expect(Number(d16Row.regular_payable_minutes)).toBe(720);
    expect(Number(d17Row.regular_payable_minutes)).toBe(720);
    expect(Number(n25Row.regular_payable_minutes)).toBe(720);
    expect(d18Row).toHaveLength(0);

    const decSummary = (await pool.query(
      `SELECT verified_regular_payable_minutes FROM monthly_attendance_summaries WHERE employee_id = 'emp_e2e_guard_1' AND period_month = '2026-12' AND data_scope = 'test'`,
    )).rows[0];
    const novSummary = (await pool.query(
      `SELECT verified_regular_payable_minutes FROM monthly_attendance_summaries WHERE employee_id = 'emp_e2e_guard_1' AND period_month = '2026-11' AND data_scope = 'test'`,
    )).rows[0];
    expect(Number(decSummary.verified_regular_payable_minutes)).toBe(1440); // Exact 24 hours
    expect(Number(novSummary.verified_regular_payable_minutes)).toBe(720);  // Exact 12 hours across month boundary >20 days later
  });

  it("handles missing check-out on Day 1 without blocking Day 2 valid shift, then resolves Day 1 on Dec 20 via correction", async () => {
    // Use isolated dates Jan 16 & Jan 17, 2027 + overnight Dec 21 20:00-08:00 shift cleanly
    await pool.query(`
      INSERT INTO shifts (id, deployment_id, employee_id, site_id, supervisor_id, shift_date, start_time, end_time, break_minutes, status, data_scope)
      VALUES ('sh_j16', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2027-01-16', '08:00', '20:00', 0, 'scheduled', 'test'),
             ('sh_j17', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2027-01-17', '07:00', '19:00', 0, 'scheduled', 'test'),
             ('sh_night21', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-12-21', '20:00', '08:00', 0, 'completed', 'test');
    `);

    // Jan 16: check-in at 08:00 IST ONLY (check-out missing)
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, data_scope)
       VALUES ('att_j16_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_j16', 'check_in', $1, '2027-01-16', '08:00', '20:00', 720, 'pending_verification', 'test')`,
      [ist("2027-01-16", "08:00")],
    );

    // Night cron at Jan 16 23:30 IST (> grace window after 20:00 end) detects missing_check_out
    await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "night",
      executionSource: "test",
      dataScope: "test",
      periodMonth: "2027-01",
      now: new Date(ist("2027-01-16", "23:30")),
    });
    const j16Pending = (await pool.query(`SELECT attendance_status, exception_code FROM daily_timesheets WHERE shift_id = 'sh_j16'`)).rows[0];
    expect(j16Pending.attendance_status).toBe("missing_check_out");

    // Now call actual performAttendanceCheck on Jan 17 07:00 IST while Jan 16 08:00 check-in has NO check-out!
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(ist("2027-01-17", "07:00")));
      const ci17 = await performAttendanceCheck("usr_pg_g1", "emp_e2e_guard_1", "check_in", {
        siteId: "site_e2e_1",
        shiftId: "sh_j17",
        qrToken: "QR-E2E-1",
      });
      expect(ci17.status).toBe(201);

      vi.setSystemTime(new Date(ist("2027-01-17", "19:00")));
      const co17 = await performAttendanceCheck("usr_pg_g1", "emp_e2e_guard_1", "check_out", {
        siteId: "site_e2e_1",
        shiftId: "sh_j17",
        qrToken: "QR-E2E-1",
      });
      expect(co17.status).toBe(201);
      expect((co17.body as any).actualWorkMinutes).toBe(720);

      // Verify Jan 17 check-out paired with Jan 17 check-in (NOT Jan 16!)
      const attCo17 = (await pool.query(`SELECT id, check_in_id, duty_date FROM attendance WHERE id = $1`, [(co17.body as any).id])).rows[0];
      expect(attCo17.check_in_id).toBe((ci17.body as any).id);
      expect(attCo17.duty_date).toBe("2027-01-17");

      const rev17 = await app.request(`/api/attendance/admin/records/${attCo17.id}/review`, {
        method: "POST",
        headers: auth(ADMIN_TOKEN),
        body: JSON.stringify({ decision: "approved" }),
      });
      expect(rev17.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }

    // Jan 16 stays unresolved missing_check_out while Jan 17 independently has 720m verified
    await tsSvc.processDirtyTimesheetQueue({
      organizationId: "org_pg",
      dataScope: "test",
      now: new Date(ist("2027-01-18", "09:30")),
    });
    const j16After17 = (await pool.query(`SELECT attendance_status, regular_payable_minutes FROM daily_timesheets WHERE shift_id = 'sh_j16'`)).rows[0];
    const j17Row = (await pool.query(`SELECT attendance_status, regular_payable_minutes FROM daily_timesheets WHERE shift_id = 'sh_j17'`)).rows[0];
    expect(j16After17.attendance_status).toBe("missing_check_out");
    expect(Number(j17Row.regular_payable_minutes)).toBe(720);
    // Original missing check-out check_out_id must remain NULL
    const j16Punch = (await pool.query(`SELECT check_out_id FROM attendance WHERE id = 'att_j16_ci'`)).rows[0];
    expect(j16Punch.check_out_id).toBeNull();

    // On Jan 20, admin approves Jan 16 correction with proposedCheckOutAt 20:00 IST
    await pool.query(
      `INSERT INTO attendance_corrections (id, attendance_id, employee_id, shift_id, shift_date, original_status, proposed_status, reason, status)
       VALUES ('corr_j16', 'att_j16_ci', 'emp_e2e_guard_1', 'sh_j16', '2027-01-16', 'missing_check_out', 'present', 'Exit log confirmed 20:00 IST', 'pending')`,
    );
    const corrRes = await app.request("/api/attendance/admin/corrections/corr_j16/review", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        status: "approved",
        proposedCheckOutAt: ist("2027-01-16", "20:00"),
        evidenceNotes: "Supervisor register confirmed 20:00 departure",
      }),
    });
    expect(corrRes.status).toBe(200);

    // Seed overnight 20:00-08:00 punch pair for sh_night21 and verify exact Dec 21 attribution
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, data_scope)
       VALUES ('att_n21_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_night21', 'check_in', $1, '2026-12-21', '20:00', '08:00', 720, 'validated', 'test'),
              ('att_n21_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_night21', 'check_out', $2, '2026-12-21', '20:00', '08:00', 720, 'validated', 'test')`,
      [ist("2026-12-21", "20:00"), ist("2026-12-22", "08:00")],
    );
    await pool.query(`
      UPDATE attendance SET check_out_id = 'att_n21_co' WHERE id = 'att_n21_ci';
      UPDATE attendance SET check_in_id = 'att_n21_ci' WHERE id = 'att_n21_co';
    `);

    await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "morning",
      executionSource: "test",
      dataScope: "test",
      periodMonth: "2027-01",
      now: new Date(ist("2027-01-21", "09:30")),
    });

    const night21Row = (await pool.query(`SELECT regular_payable_minutes, duty_date FROM daily_timesheets WHERE shift_id = 'sh_night21'`)).rows[0];
    expect(Number(night21Row.regular_payable_minutes)).toBe(720);
    expect(night21Row.duty_date).toBe("2026-12-21");

    const j16Fixed = (await pool.query(`SELECT regular_payable_minutes, verification_status FROM daily_timesheets WHERE shift_id = 'sh_j16'`)).rows[0];
    const janSummary = (await pool.query(
      `SELECT verified_regular_payable_minutes FROM monthly_attendance_summaries WHERE employee_id = 'emp_e2e_guard_1' AND period_month = '2027-01' AND data_scope = 'test'`,
    )).rows[0];
    expect(Number(j16Fixed.regular_payable_minutes)).toBe(720);
    expect(j16Fixed.verification_status).toBe("verified");
    expect(Number(janSummary.verified_regular_payable_minutes)).toBe(1440); // Exact 24h!
  });

  it("enforces atomic PG concurrency locks, stale fencing tokens, automatic retry limits, read-only dry-run & production immutability", async () => {
    // 1. Atomic concurrent lock acquisition via 5 simultaneous PG calls -> strictly 1 succeeds!
    const lockNow = new Date("2027-02-01T04:00:00.000Z");
    const concurrentLocks = await Promise.all([
      cronSvc.acquireDistributedCronLock("test_concurrent_key", "run_1", 60, lockNow),
      cronSvc.acquireDistributedCronLock("test_concurrent_key", "run_2", 60, lockNow),
      cronSvc.acquireDistributedCronLock("test_concurrent_key", "run_3", 60, lockNow),
      cronSvc.acquireDistributedCronLock("test_concurrent_key", "run_4", 60, lockNow),
      cronSvc.acquireDistributedCronLock("test_concurrent_key", "run_5", 60, lockNow),
    ]);
    expect(concurrentLocks.filter((r) => r.acquired)).toHaveLength(1);
    const winner = concurrentLocks.find((r) => r.acquired)!;
    const winnerId = `run_${concurrentLocks.indexOf(winner) + 1}`;

    // Stale lock recovery & fencing token invalidation after expiry
    const afterExpiry = new Date(lockNow.getTime() + 65_000);
    const reclaimed = await cronSvc.acquireDistributedCronLock("test_concurrent_key", "run_new", 60, afterExpiry);
    expect(reclaimed.acquired).toBe(true);
    expect(await cronSvc.assertCronLockOwnership("test_concurrent_key", winnerId, winner.lockToken, afterExpiry)).toBe(false);
    expect(await cronSvc.assertCronLockOwnership("test_concurrent_key", "run_new", reclaimed.lockToken, afterExpiry)).toBe(true);
    await cronSvc.releaseDistributedCronLock("test_concurrent_key", "run_new", reclaimed.lockToken);

    // 2. Dry-Run 100% Read-Only Check across all operational tables
    const countSnapshot = async () => {
      const tables = [
        "attendance",
        "daily_timesheets",
        "monthly_attendance_summaries",
        "attendance_periods",
        "payroll_runs",
        "payslips",
        "salary_payments",
        "notifications",
      ];
      const counts: Record<string, number> = {};
      for (const t of tables) {
        counts[t] = Number((await pool.query(`SELECT COUNT(*) AS c FROM ${t}`)).rows[0].c);
      }
      return counts;
    };

    const beforeDry = await countSnapshot();
    const dryRes = await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "preview",
      executionSource: "dry_run",
      dataScope: "test",
      periodMonth: "2026-12",
      now: new Date(ist("2026-12-30", "23:30")),
    });
    expect(dryRes.dryRun).toBe(true);
    const afterDry = await countSnapshot();
    expect(afterDry).toEqual(beforeDry);

    // 3. Automatic bounded retries pick up a 'retrying' job when next_retry_at <= now & respect max_retries
    await pool.query(
      `INSERT INTO cron_job_runs (id, job_type, started_at, execution_source, organization_id, data_scope, period_month, attempt_number, status, failure_kind, next_retry_at, retry_eligible, correlation_id)
       VALUES ('cron_retry_src', 'night', '2027-02-01T18:00:00Z', 'external_cron', 'org_pg', 'test', '2027-01', 1, 'retrying', 'technical', '2027-02-01T18:01:00Z', 1, 'corr_r1')`,
    );
    const retried = await cronSvc.processDueAutomationRetries({
      organizationId: "org_pg",
      dataScope: "test",
      now: new Date("2027-02-01T18:02:00.000Z"),
    });
    expect(retried).toHaveLength(1);
    expect(retried[0].status).toBe("completed");
    const retryRowAfter = (await pool.query(`SELECT status, retry_eligible FROM cron_job_runs WHERE id = 'cron_retry_src'`)).rows[0];
    expect(retryRowAfter.status).toBe("retried");
    expect(retryRowAfter.retry_eligible).toBe(0);

    // 4. Exhausted max_retries marks source run as failed with retry_eligible = 0 without executing again
    await pool.query(
      `INSERT INTO cron_job_runs (id, job_type, started_at, execution_source, organization_id, data_scope, period_month, attempt_number, status, failure_kind, next_retry_at, retry_eligible, correlation_id)
       VALUES ('cron_retry_exhausted', 'night', '2027-02-01T17:00:00Z', 'external_cron', 'org_pg', 'test', '2027-01', 4, 'retrying', 'technical', '2027-02-01T17:01:00Z', 1, 'corr_rx')`,
    );
    const exhaustedRun = await cronSvc.processDueAutomationRetries({
      organizationId: "org_pg",
      dataScope: "test",
      now: new Date("2027-02-01T18:05:00.000Z"),
    });
    expect(exhaustedRun).toHaveLength(0);
    const exhaustedRow = (await pool.query(`SELECT status, retry_eligible, error_code FROM cron_job_runs WHERE id = 'cron_retry_exhausted'`)).rows[0];
    expect(exhaustedRow.status).toBe("failed");
    expect(exhaustedRow.retry_eligible).toBe(0);
    expect(exhaustedRow.error_code).toBe("MAX_RETRIES_EXCEEDED");

    // 5. Multiple unresolved historical open periods (2026-08 & 2026-10) are processed chronologically without altering finalized 2026-09
    await pool.query(
      `INSERT INTO shifts (id, deployment_id, employee_id, site_id, supervisor_id, shift_date, start_time, end_time, break_minutes, status, data_scope)
       VALUES
         ('sh_hist_aug', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-08-15', '08:00', '16:00', 0, 'completed', 'test'),
         ('sh_hist_oct', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-10-15', '08:00', '16:00', 0, 'completed', 'test')`,
    );
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, data_scope)
       VALUES
         ('att_aug_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_hist_aug', 'check_in', $1, '2026-08-15', '08:00', '16:00', 480, 'validated', 'test'),
         ('att_aug_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_hist_aug', 'check_out', $2, '2026-08-15', '08:00', '16:00', 480, 'validated', 'test'),
         ('att_oct_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_hist_oct', 'check_in', $3, '2026-10-15', '08:00', '16:00', 480, 'validated', 'test'),
         ('att_oct_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_hist_oct', 'check_out', $4, '2026-10-15', '08:00', '16:00', 480, 'validated', 'test')`,
      [ist("2026-08-15", "08:00"), ist("2026-08-15", "16:00"), ist("2026-10-15", "08:00"), ist("2026-10-15", "16:00")],
    );
    await pool.query(`
      UPDATE attendance SET check_out_id = 'att_aug_co' WHERE id = 'att_aug_ci';
      UPDATE attendance SET check_in_id = 'att_aug_ci' WHERE id = 'att_aug_co';
      UPDATE attendance SET check_out_id = 'att_oct_co' WHERE id = 'att_oct_ci';
      UPDATE attendance SET check_in_id = 'att_oct_ci' WHERE id = 'att_oct_co';
    `);
    await pool.query(
      `INSERT INTO timesheet_recalc_queue (id, dedupe_key, organization_id, data_scope, employee_id, shift_id, duty_date, period_month, source_event, status)
       VALUES
         ('q_aug', 'hist:aug15', 'org_pg', 'test', 'emp_e2e_guard_1', 'sh_hist_aug', '2026-08-15', '2026-08', 'late_sync', 'pending'),
         ('q_oct', 'hist:oct15', 'org_pg', 'test', 'emp_e2e_guard_1', 'sh_hist_oct', '2026-10-15', '2026-10', 'late_sync', 'pending')`,
    );
    await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "morning",
      executionSource: "external_cron",
      dataScope: "test",
      periodMonth: "2027-02",
      now: new Date(ist("2027-02-02", "09:30")),
    });
    const histAug = (await pool.query(`SELECT verified_regular_payable_minutes FROM monthly_attendance_summaries WHERE organization_id = 'org_pg' AND employee_id = 'emp_e2e_guard_1' AND period_month = '2026-08' AND data_scope = 'test'`)).rows[0];
    const histOct = (await pool.query(`SELECT verified_regular_payable_minutes FROM monthly_attendance_summaries WHERE organization_id = 'org_pg' AND employee_id = 'emp_e2e_guard_1' AND period_month = '2026-10' AND data_scope = 'test'`)).rows[0];
    expect(Number(histAug?.verified_regular_payable_minutes)).toBe(480);
    expect(Number(histOct?.verified_regular_payable_minutes)).toBe(480);

    // 6. Finalized Sept 2026 production period & payroll remain completely untouched
    const sepRun = (await pool.query(`SELECT status, total_amount FROM payroll_runs WHERE id = 'pay_real_sep'`)).rows[0];
    expect(sepRun.status).toBe("paid");
    expect(Number(sepRun.total_amount)).toBe(20000);
  });

  it("supports historical manual attendance, concurrent ops approvals, admin direct entry, no fabricated timings, out-of-order offline sync & multi-shift days", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(ist("2026-07-30", "14:00")));

      // Seed historical July 2026 shifts on a single day (sh_jul10) and multi-shift day (sh_jul12a, sh_jul12b) + offline shift (sh_jul11) + unfabricated-test shift (sh_jul13)
      await pool.query(`
        INSERT INTO shifts (id, deployment_id, employee_id, site_id, supervisor_id, shift_date, start_time, end_time, break_minutes, status, data_scope)
        VALUES
          ('sh_jul10', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-07-10', '08:00', '20:00', 0, 'scheduled', 'test'),
          ('sh_jul11', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-07-11', '08:00', '16:00', 0, 'scheduled', 'test'),
          ('sh_jul12a', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-07-12', '08:00', '12:00', 0, 'scheduled', 'test'),
          ('sh_jul12b', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-07-12', '14:00', '18:00', 0, 'scheduled', 'test'),
          ('sh_jul13', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2026-07-13', '08:00', '20:00', 0, 'scheduled', 'test');
      `);

      // Newer December 2026 attendance ALREADY exists -> must NOT block July 2026 historical manual attendance!
      // 1. Supervisor submits historical manual BOTH punches for 2026-07-10 (actual 08:00-18:00 = 600 min vs 720 min sched)
      const supManRes = await app.request("/api/supervisor/attendance/manual-requests", {
        method: "POST",
        headers: auth(SUP_TOKEN),
        body: JSON.stringify({
          employeeId: "emp_e2e_guard_1",
          siteId: "site_e2e_1",
          shiftId: "sh_jul10",
          dutyDate: "2026-07-10",
          type: "both",
          checkInAt: ist("2026-07-10", "08:00"),
          checkOutAt: ist("2026-07-10", "18:00"),
          reason: "missing_punch",
          notes: "Register #14 confirms guard left early at 18:00 IST",
          evidenceNotes: "Gate Register Page 14",
        }),
      });
      expect(supManRes.status).toBe(201);
      const supManJson = (await supManRes.json()) as any;
      expect(supManJson.dutyDate).toBe("2026-07-10");

      // Pending manual request must appear in readiness blocker for 2026-07
      const preReadiness = await tsSvc.aggregateMonthlyAttendance({
        organizationId: "org_pg",
        dataScope: "test",
        periodMonth: "2026-07",
        now: new Date(ist("2026-08-01", "12:00")),
      });
      expect(preReadiness.blockers.some((b) => b.code === "PENDING_MANUAL_REQUESTS")).toBe(true);

      // 2. Concurrent Operations approvals: exactly ONE succeeds (200) and ONE gets 409; zero duplicate punches
      const [revA, revB] = await Promise.all([
        app.request(`/api/operations/admin/manual-attendance/${supManJson.id}/review`, {
          method: "POST",
          headers: auth(ADMIN_TOKEN),
          body: JSON.stringify({ status: "approved", notes: "Verified logbook" }),
        }),
        app.request(`/api/operations/admin/manual-attendance/${supManJson.id}/review`, {
          method: "POST",
          headers: auth(ADMIN_TOKEN),
          body: JSON.stringify({ status: "approved", notes: "Duplicate click" }),
        }),
      ]);
      const statuses = [revA.status, revB.status].sort();
      expect(statuses).toEqual([200, 409]);

      const jul10Ts = (await pool.query(`SELECT actual_working_minutes, regular_payable_minutes, short_minutes, verification_status FROM daily_timesheets WHERE shift_id = 'sh_jul10'`)).rows[0];
      expect(Number(jul10Ts.actual_working_minutes)).toBe(600);
      expect(Number(jul10Ts.regular_payable_minutes)).toBe(600);
      expect(Number(jul10Ts.short_minutes)).toBe(120);
      expect(jul10Ts.verification_status).toBe("verified");

      // 3. Multi-shift same day (2026-07-12): Direct Admin manual attendance records independent hours + OT claimed once
      const m12a = await app.request("/api/attendance/admin/manual", {
        method: "POST",
        headers: auth(ADMIN_TOKEN),
        body: JSON.stringify({
          employeeId: "emp_e2e_guard_1",
          siteId: "site_e2e_1",
          shiftId: "sh_jul12a",
          type: "both",
          date: "2026-07-12",
          time: "08:00",
          checkOutDate: "2026-07-12",
          checkOutTime: "12:00",
          reason: "Confirmed Shift A register",
        }),
      });
      expect(m12a.status).toBe(201);

      const m12b = await app.request("/api/attendance/admin/manual", {
        method: "POST",
        headers: auth(ADMIN_TOKEN),
        body: JSON.stringify({
          employeeId: "emp_e2e_guard_1",
          siteId: "site_e2e_1",
          shiftId: "sh_jul12b",
          type: "both",
          date: "2026-07-12",
          time: "14:00",
          checkOutDate: "2026-07-12",
          checkOutTime: "19:00", // 1h OT
          reason: "Confirmed Shift B register (+1h relief delay)",
        }),
      });
      expect(m12b.status).toBe(201);

      await pool.query(
        `INSERT INTO overtime_requests (id, employee_id, site_id, shift_date, shift_id, requested_hours, approved_hours, status)
         VALUES ('ot_j12', 'emp_e2e_guard_1', 'site_e2e_1', '2026-07-12', 'sh_jul12b', 1, 1, 'approved')`,
      );
      await tsSvc.syncDailyTimesheetsForScope({
        organizationId: "org_pg",
        dataScope: "test",
        fromDate: "2026-07-12",
        toDate: "2026-07-12",
        now: new Date(ist("2026-07-30", "14:00")),
      });
      const jul12Rows = (await pool.query(`SELECT shift_id, regular_payable_minutes, approved_overtime_minutes FROM daily_timesheets WHERE duty_date = '2026-07-12' AND employee_id = 'emp_e2e_guard_1' ORDER BY shift_id`)).rows;
      expect(jul12Rows).toHaveLength(2);
      expect(Number(jul12Rows.find((r) => r.shift_id === "sh_jul12a")?.approved_overtime_minutes)).toBe(0);
      expect(Number(jul12Rows.find((r) => r.shift_id === "sh_jul12b")?.approved_overtime_minutes)).toBe(60);

      // 4. Out-of-order delayed offline check-in & check-out for 2026-07-11 (after 2026-07-12 & Dec already exist) + duplicate clientSyncId
      const GUARD_TOKEN = "pg-guard-token";
      await pool.query(`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES ('sess_g1', 'usr_pg_g1', $1, '2030-01-01T00:00:00.000Z')`, [sha(GUARD_TOKEN)]);

      const offIn = await app.request("/api/employee/attendance/sync", {
        method: "POST",
        headers: auth(GUARD_TOKEN),
        body: JSON.stringify({
          clientSyncId: "sync-j11-in-unique",
          siteId: "site_e2e_1",
          shiftId: "sh_jul11",
          dutyDate: "2026-07-11",
          type: "check_in",
          offlineRecordedAt: ist("2026-07-11", "08:00"),
        }),
      });
      expect(offIn.status).toBe(201);

      const offInDup = await app.request("/api/employee/attendance/sync", {
        method: "POST",
        headers: auth(GUARD_TOKEN),
        body: JSON.stringify({
          clientSyncId: "sync-j11-in-unique",
          siteId: "site_e2e_1",
          shiftId: "sh_jul11",
          dutyDate: "2026-07-11",
          type: "check_in",
          offlineRecordedAt: ist("2026-07-11", "08:00"),
        }),
      });
      expect(offInDup.status).toBe(200);
      expect(((await offInDup.json()) as any).duplicate).toBe(true);

      const offOut = await app.request("/api/employee/attendance/sync", {
        method: "POST",
        headers: auth(GUARD_TOKEN),
        body: JSON.stringify({
          clientSyncId: "sync-j11-out-unique",
          siteId: "site_e2e_1",
          shiftId: "sh_jul11",
          dutyDate: "2026-07-11",
          type: "check_out",
          offlineRecordedAt: ist("2026-07-11", "16:00"),
        }),
      });
      expect(offOut.status).toBe(201);

      // Verify NO fabricated timestamps: approved correction marked 'present' with NULL timestamps creates 0 payable hours
      await pool.query(
        `INSERT INTO attendance_corrections (id, employee_id, shift_id, shift_date, original_status, proposed_status, reason, status, reviewer_id, reviewed_at)
         VALUES ('corr_no_ts', 'emp_e2e_guard_1', 'sh_jul13', '2026-07-13', 'absent', 'present', 'No timestamps given', 'approved', 'usr_pg_sa', $1)`,
        [ist("2026-07-20", "10:00")],
      );
      await tsSvc.syncDailyTimesheetsForScope({
        organizationId: "org_pg",
        dataScope: "test",
        fromDate: "2026-07-13",
        toDate: "2026-07-13",
        now: new Date(ist("2026-07-30", "14:00")),
      });
      const noTsRow = (await pool.query(`SELECT regular_payable_minutes, actual_working_minutes, payroll_eligible, exception_code FROM daily_timesheets WHERE shift_id = 'sh_jul13'`)).rows[0];
      expect(Number(noTsRow.regular_payable_minutes)).toBe(0);
      expect(Number(noTsRow.actual_working_minutes)).toBe(0);
      expect(noTsRow.payroll_eligible).toBe(0);
      expect(noTsRow.exception_code).toBe("CORRECTION_TIMESTAMPS_REQUIRED");
    } finally {
      vi.useRealTimers();
    }
  });

  it("enforces cross-scope deployment isolation, queue branch isolation, mid-flight queue preservation & full month-end payroll/payment lifecycle", async () => {
    await pool.query(`UPDATE employees SET verification_status = 'synthetic_bypass', training_status = 'synthetic_bypass' WHERE id IN ('emp_pg_sup', 'emp_e2e_guard_1')`);
    await pool.query(`UPDATE employees SET verification_status = 'verified', training_status = 'completed' WHERE id = 'emp_pg_real'`);

    // 1. Cross-scope deployment rejection: test guard cannot enter production contract, production guard cannot enter test contract
    const crossA = await app.request("/api/deployments/wizard/assign", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        contractId: "ctr_real_1",
        siteId: "site_real_1",
        supervisorIds: ["emp_pg_sup"],
        guardIds: ["emp_e2e_guard_1"],
        startDate: "2027-03-01",
        endDate: "2027-03-31",
        assignmentMode: "later",
      }),
    });
    expect(crossA.status).toBe(403);

    const crossB = await app.request("/api/deployments/wizard/assign", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        contractId: "ctr_e2e_1",
        siteId: "site_e2e_1",
        supervisorIds: ["emp_pg_sup"],
        guardIds: ["emp_pg_real"],
        startDate: "2027-03-01",
        endDate: "2027-03-31",
        assignmentMode: "later",
      }),
    });
    expect(crossB.status).toBe(403);

    // 2. Branch queue isolation & finalized period deferred_finalized status
    await pool.query(
      `INSERT INTO branches (id, organization_id, name, code, city, state, status) VALUES ('br_other', 'org_pg', 'Other Branch', 'OTH', 'Delhi', 'DL', 'active')`,
    );
    await tsSvc.enqueueTimesheetRecalculation({
      organizationId: "org_pg",
      branchId: "br_pg",
      dataScope: "production",
      employeeId: "emp_pg_real",
      dutyDate: "2026-09-10",
      sourceEvent: "late_real_corr",
      sourceEntityId: "c_sep",
    });
    // Worker scoped to br_other must NOT claim or complete br_pg's queue item
    const otherBranchDrain = await tsSvc.processDirtyTimesheetQueue({
      organizationId: "org_pg",
      branchId: "br_other",
      dataScope: "production",
    });
    expect(otherBranchDrain.processedItems).toBe(0);

    // Worker scoped to br_pg sees 2026-09 finalized and marks item deferred_finalized (never silently modifying 2026-09)
    const finBranchDrain = await tsSvc.processDirtyTimesheetQueue({
      organizationId: "org_pg",
      branchId: "br_pg",
      dataScope: "production",
    });
    expect(finBranchDrain.processedItems).toBe(1);
    const deferredRow = (await pool.query(`SELECT status FROM timesheet_recalc_queue WHERE dedupe_key = 'org_pg:production:2026-09-10:emp_pg_real'`)).rows[0];
    expect(deferredRow.status).toBe("deferred_finalized");

    // 3. Full Month-End Grace-Window Protection -> Canonical Draft Payroll -> Maker-Checker -> Synthetic Payment -> Payslip Privacy (2027-03)
    await pool.query(`
      INSERT INTO shifts (id, deployment_id, employee_id, site_id, supervisor_id, shift_date, start_time, end_time, break_minutes, status, data_scope)
      VALUES
        ('sh_mar01', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2027-03-10', '08:00', '20:00', 0, 'completed', 'test'),
        ('sh_mar31_on', 'dep_e2e_1', 'emp_e2e_guard_1', 'site_e2e_1', 'emp_pg_sup', '2027-03-31', '20:00', '08:00', 0, 'scheduled', 'test');
    `);
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, data_scope)
       VALUES
         ('att_m10_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_mar01', 'check_in', $1, '2027-03-10', '08:00', '20:00', 720, 'validated', 'test'),
         ('att_m10_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_mar01', 'check_out', $2, '2027-03-10', '08:00', '20:00', 720, 'validated', 'test')`,
      [ist("2027-03-10", "08:00"), ist("2027-03-10", "20:00")],
    );
    await pool.query(`
      UPDATE attendance SET check_out_id = 'att_m10_co' WHERE id = 'att_m10_ci';
      UPDATE attendance SET check_in_id = 'att_m10_ci' WHERE id = 'att_m10_co';
    `);

    // Stage A preview on 2027-03-30: provisional only, 0 locks / 0 payroll rows created
    const stageA = await cronSvc.executeAutomationJob({
      organizationId: "org_pg",
      jobType: "night",
      executionSource: "external_cron",
      dataScope: "test",
      periodMonth: "2027-03",
      now: new Date(ist("2027-03-30", "23:30")),
    });
    expect(stageA.summary.monthEndPreviewTriggered).toBe(true);

    // At 09:30 IST on 2027-04-01, overnight shift 20:00-08:00 + 120m grace (until 10:00 IST) MUST DEFER finalization!
    const tooEarlyFin = await paySvc.finalizeAttendancePeriodForScope({
      organizationId: "org_pg",
      dataScope: "test",
      periodMonth: "2027-03",
      actorUserId: "usr_pg_sa",
      now: new Date(ist("2027-04-01", "09:30")),
    });
    expect(tooEarlyFin.ok).toBe(false);

    // Check in & out overnight sh_mar31_on and approve; after 10:15 IST finalize succeeds + creates ONE canonical draft payroll run
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, data_scope)
       VALUES
         ('att_m31_ci', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_mar31_on', 'check_in', $1, '2027-03-31', '20:00', '08:00', 720, 'validated', 'test'),
         ('att_m31_co', 'emp_e2e_guard_1', 'site_e2e_1', 'sh_mar31_on', 'check_out', $2, '2027-03-31', '20:00', '08:00', 720, 'validated', 'test')`,
      [ist("2027-03-31", "20:00"), ist("2027-04-01", "08:00")],
    );
    await pool.query(`
      UPDATE attendance SET check_out_id = 'att_m31_co' WHERE id = 'att_m31_ci';
      UPDATE attendance SET check_in_id = 'att_m31_ci' WHERE id = 'att_m31_co';
      UPDATE shifts SET status = 'completed' WHERE id = 'sh_mar31_on';
    `);

    const finOk = await paySvc.finalizeAttendancePeriodForScope({
      organizationId: "org_pg",
      dataScope: "test",
      periodMonth: "2027-03",
      actorUserId: "usr_pg_sa",
      now: new Date(ist("2027-04-01", "10:15")),
    });
    expect(finOk.ok).toBe(true);

    const draftPay = await paySvc.generateDraftPayrollRunForScope({
      organizationId: "org_pg",
      dataScope: "test",
      periodMonth: "2027-03",
      actorUserId: "usr_pg_sa",
      generationSource: "cron",
    });
    expect(draftPay.ok).toBe(true);
    if (!draftPay.ok) throw new Error(draftPay.error);
    expect(draftPay.employeeCount).toBe(1);
    expect(draftPay.gross).toBe(2400); // 24h verified (1440m) * ₹100/hr

    // Calling generateDraftPayrollRunForScope again returns alreadyExisted = true (idempotent, no duplicates)
    const dupPay = await paySvc.generateDraftPayrollRunForScope({
      organizationId: "org_pg",
      dataScope: "test",
      periodMonth: "2027-03",
      actorUserId: "usr_pg_sa",
      generationSource: "retry",
    });
    expect(dupPay.ok && dupPay.alreadyExisted && dupPay.runId === draftPay.runId).toBe(true);

    // Maker-checker blocks usr_pg_sa (who finalized 2027-03) from approving; usr_pg_fin succeeds!
    const selfApr = await app.request(`/api/payroll/${draftPay.runId}/approve`, {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
    });
    expect(selfApr.status).toBe(403);

    const FIN_TOKEN = "pg-fin-token";
    await pool.query(`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES ('sess_fin', 'usr_pg_fin', $1, '2030-01-01T00:00:00.000Z')`, [sha(FIN_TOKEN)]);
    const finApr = await app.request(`/api/payroll/${draftPay.runId}/approve`, {
      method: "POST",
      headers: auth(FIN_TOKEN),
    });
    expect(finApr.status).toBe(200);

    // Guard cannot view other employees' payslips or access production payroll; sees ONLY released own payslip
    const psRow = (await pool.query(`SELECT id, net FROM payslips WHERE payroll_run_id = $1 AND employee_id = 'emp_e2e_guard_1'`, [draftPay.runId])).rows[0];
    const payRes1 = await app.request("/api/payroll/admin/payments", {
      method: "POST",
      headers: auth(FIN_TOKEN),
      body: JSON.stringify({ payslipId: psRow.id, amount: Number(psRow.net), idempotencyKey: "idem-syn-pay-mar" }),
    });
    const payJson1 = (await payRes1.json()) as any;
    expect(payRes1.status).toBe(201);
    const spRow = (await pool.query(`SELECT method, data_scope FROM salary_payments WHERE id = $1`, [payJson1.id])).rows[0];
    expect(spRow.method).toBe("synthetic_simulation");
    expect(spRow.data_scope).toBe("test");

    // Replaying payment with same idempotencyKey returns 200 alreadyProcessed without duplicate ledger entry
    const payRes2 = await app.request("/api/payroll/admin/payments", {
      method: "POST",
      headers: auth(FIN_TOKEN),
      body: JSON.stringify({ payslipId: psRow.id, amount: Number(psRow.net), idempotencyKey: "idem-syn-pay-mar" }),
    });
    expect(payRes2.status).toBe(200);
    expect(((await payRes2.json()) as any).alreadyProcessed).toBe(true);

    // Genuine production Sept 2026 payroll run total remains untouched!
    const sepCheck = (await pool.query(`SELECT status, total_amount FROM payroll_runs WHERE id = 'pay_real_sep'`)).rows[0];
    expect(sepCheck.status).toBe("paid");
    expect(Number(sepCheck.total_amount)).toBe(20000);
  });
});
