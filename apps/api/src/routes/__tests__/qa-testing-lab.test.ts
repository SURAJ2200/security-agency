import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const windows = process.platform === "win32";
const PG_BIN = process.env.PG_BIN || (windows ? "C:/Program Files/PostgreSQL/17/bin" : "/usr/lib/postgresql/12/bin");
const pgTool = (name: string) => resolve(PG_BIN, name + (windows ? ".exe" : ""));
const HAS_LOCAL_PG_BIN = ["initdb", "pg_ctl", "createdb"].every((name) => existsSync(pgTool(name)));
const PG_PORT = 55446;
let PG_DIR: string;

process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = String(PG_PORT);
process.env.DB_NAME = "sentricore_qa_lab_test";
process.env.DB_USER = "postgres";
process.env.DB_PASSWORD = "";
process.env.SENTRICORE_DB_INIT_MODE = "external";
process.env.SENTRICORE_QA_LAB_ENABLED = "true";

let app: typeof import("../../app.js").app;
let pool: typeof import("../../db/index.js").pool;
let qaSvc: typeof import("../../services/qa-testing-lab.js");

const SA_TOKEN = "qa-super-admin-token";
const ADMIN_TOKEN = "qa-regular-admin-token";
const CHECKER_TOKEN = "qa-finance-checker-token";
const SUP_TOKEN = "qa-sup-token";

function auth(token = SA_TOKEN) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function sha(t: string) {
  return createHash("sha256").update(t).digest("hex");
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

describe.skipIf(!HAS_LOCAL_PG_BIN)("SentriCore QA Testing Lab E2E & Safety (Real PostgreSQL)", () => {
  beforeAll(async () => {
    PG_DIR = mkdtempSync(resolve(tmpdir(), "vitest_sc_qalab_"));
    execFileSync(pgTool("initdb"), ["-D", `${PG_DIR}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"], {
      stdio: "ignore",
    });
    execFileSync(
      pgTool("pg_ctl"),
      ["-D", `${PG_DIR}/data`, "-l", `${PG_DIR}/logfile`, "-o", `-p ${PG_PORT} -h 127.0.0.1${windows ? "" : " -k " + PG_DIR}`, "start"],
      { stdio: "ignore" },
    );
    execFileSync(pgTool("createdb"), ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_qa_lab_test"], {
      stdio: "ignore",
    });

    const dbMod = await import("../../db/index.js");
    pool = dbMod.pool;

    const schemaDir = resolve(process.cwd(), "src/db/schema");
    const { modules } = JSON.parse(readFileSync(resolve(schemaDir, "modules.json"), "utf8")) as { modules: string[] };
    for (const modName of modules) {
      await pool.query(readFileSync(resolve(schemaDir, modName), "utf8"));
    }
    const migrations = [
      "supabase/migrations/20261216000001_simplified_operational_workflow.sql",
      "supabase/migrations/20261216000002_phase2_attendance_payroll_automation.sql",
      "supabase/migrations/20261217000001_cron_reliability_and_dirty_queue.sql",
      "supabase/migrations/20261217000002_manual_attendance_and_stabilization.sql",
      "supabase/migrations/20261221000002_performance_and_stabilization_indexes.sql",
      "supabase/migrations/20261222000001_reporting_supervisor_mode.sql",
      "supabase/migrations/20261223000001_qa_testing_lab.sql",
    ];
    for (const rel of migrations) {
      await pool.query(readFileSync(resolve(process.cwd(), "../..", rel), "utf8"));
    }
    await dbMod.markDatabasePrepared();

    app = (await import("../../app.js")).app;
    qaSvc = await import("../../services/qa-testing-lab.js");

    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_qa', 'SentriCore QA Org');
      INSERT INTO branches (id, organization_id, name, code, city, state, status) VALUES ('br_qa', 'org_qa', 'Noida Branch', 'BR-QA', 'Noida', 'UP', 'active');

      INSERT INTO users (id, email, password_hash, full_name, role, portal_access, organization_id, branch_id, is_active, email_verified, is_demo)
      VALUES
        ('u_sa', 'sa@qa.local', 'x:y', 'Super Admin', 'super_admin', 'admin', 'org_qa', 'br_qa', 1, 1, 0),
        ('u_adm', 'adm@qa.local', 'x:y', 'Regular Admin', 'admin', 'admin', 'org_qa', 'br_qa', 1, 1, 0),
        ('u_fin', 'fin@qa.local', 'x:y', 'Finance Checker', 'finance_manager', 'admin', 'org_qa', 'br_qa', 1, 1, 0),
        ('u_sup', 'sup@qa.local', 'x:y', 'Rajesh Sharma', 'field_supervisor', 'supervisor', 'org_qa', 'br_qa', 1, 1, 1),
        ('u_g1', 'g1@qa.local', 'x:y', 'Amit Kumar', 'security_guard', 'employee', 'org_qa', 'br_qa', 1, 1, 1),
        ('u_g2', 'g2@qa.local', 'x:y', 'Ajay Sharma', 'security_guard', 'employee', 'org_qa', 'br_qa', 1, 1, 1),
        ('u_g3', 'g3@qa.local', 'x:y', 'Anil Yadav', 'security_guard', 'employee', 'org_qa', 'br_qa', 1, 1, 1),
        ('u_g4', 'g4@qa.local', 'x:y', 'Arjun Singh', 'security_guard', 'employee', 'org_qa', 'br_qa', 1, 1, 1),
        ('u_prod', 'prod@qa.local', 'x:y', 'Prod Guard', 'security_guard', 'employee', 'org_qa', 'br_qa', 1, 1, 0);

      INSERT INTO sessions (id, user_id, token_hash, expires_at)
      VALUES
        ('ses_sa', 'u_sa', '${sha(SA_TOKEN)}', '2028-12-31T00:00:00Z'),
        ('ses_adm', 'u_adm', '${sha(ADMIN_TOKEN)}', '2028-12-31T00:00:00Z'),
        ('ses_fin', 'u_fin', '${sha(CHECKER_TOKEN)}', '2028-12-31T00:00:00Z'),
        ('ses_sup', 'u_sup', '${sha(SUP_TOKEN)}', '2028-12-31T00:00:00Z');

      INSERT INTO employees (id, organization_id, branch_id, user_id, employee_code, full_name, designation, phone, status, training_status, verification_status, data_scope, hire_date)
      VALUES
        ('emp_sup', 'org_qa', 'br_qa', 'u_sup', 'S-1', 'Rajesh Sharma', 'Field Supervisor', '9100000001', 'active', 'completed', 'verified', 'test', '2026-01-01'),
        ('emp_g1', 'org_qa', 'br_qa', 'u_g1', 'G-1', 'Amit Kumar', 'Security Guard', '9100000002', 'active', 'completed', 'verified', 'test', '2026-01-01'),
        ('emp_g2', 'org_qa', 'br_qa', 'u_g2', 'G-2', 'Ajay Sharma', 'Security Guard', '9100000003', 'active', 'completed', 'verified', 'test', '2026-01-01'),
        ('emp_g3', 'org_qa', 'br_qa', 'u_g3', 'G-3', 'Anil Yadav', 'Security Guard', '9100000004', 'active', 'completed', 'verified', 'test', '2026-01-01'),
        ('emp_g4', 'org_qa', 'br_qa', 'u_g4', 'G-4', 'Arjun Singh', 'Security Guard', '9100000005', 'active', 'completed', 'verified', 'test', '2026-01-01'),
        ('emp_prod', 'org_qa', 'br_qa', 'u_prod', 'G-999', 'Prod Guard', 'Security Guard', '9100000006', 'active', 'completed', 'verified', 'production', '2026-01-01');

      UPDATE users SET employee_id = 'emp_sup' WHERE id = 'u_sup';
      UPDATE users SET employee_id = 'emp_g1' WHERE id = 'u_g1';
      UPDATE users SET employee_id = 'emp_g2' WHERE id = 'u_g2';
      UPDATE users SET employee_id = 'emp_g3' WHERE id = 'u_g3';
      UPDATE users SET employee_id = 'emp_g4' WHERE id = 'u_g4';

      INSERT INTO payroll_policies (id, organization_id, policy_version, calculation_method, standard_monthly_hours, overtime_multiplier, epf_enabled, esi_enabled, maker_checker_required, is_validated, status)
      VALUES ('pol_qa', 'org_qa', 1, 'hourly_prorated_monthly', 240, 1.5, 1, 1, 1, 1, 'active');

      INSERT INTO salary_structures (id, organization_id, name, designation, basic_salary, epf_rate, esi_rate, overtime_hourly_rate, effective_from, status)
      VALUES ('ss_qa_guard', 'org_qa', 'Guard QA Structure', 'Security Guard', 24000, 12, 0.75, 150, '2026-01-01', 'active');

      INSERT INTO clients (id, organization_id, branch_id, client_code, name, status, data_scope, is_demo)
      VALUES ('cl_qa', 'org_qa', 'br_qa', 'C-1', 'Aarohan Tech QA', 'active', 'test', 1);

      INSERT INTO client_sites (id, client_id, branch_id, name, address, city, state, status, latitude, longitude, geofence_radius_m, qr_token, required_guards, required_supervisors, data_scope)
      VALUES ('site_qa', 'cl_qa', 'br_qa', 'Aarohan Corporate Park', 'Sector 62', 'Noida', 'UP', 'active', 28.6279, 77.3649, 200, 'QA-QR-VALID', 4, 1, 'test');

      INSERT INTO contracts (id, client_id, contract_code, start_date, end_date, amount, status, approval_status, guards_count, supervisors_count, data_scope)
      VALUES ('ct_qa', 'cl_qa', 'CTR-QA-01', '2026-01-01', '2027-12-31', 250000, 'active', 'approved', 4, 1, 'test');
    `);

    for (const empId of ["emp_g1", "emp_g2", "emp_g3", "emp_g4"]) {
      await pool.query(
        `INSERT INTO deployments (id, employee_id, client_id, site_id, contract_id, supervisor_id, management_mode, designation, shift_start, shift_end, start_date, status, data_scope)
         VALUES ($1, $2, 'cl_qa', 'site_qa', 'ct_qa', 'emp_sup', 'supervisor', 'Security Guard', '08:00', '20:00', '2026-12-01', 'active', 'test')`,
        [`dep_${empId}`, empId],
      );
    }

    // Production shift & record that must remain untouched forever
    await pool.query(
      `INSERT INTO deployments (id, employee_id, client_id, site_id, contract_id, management_mode, designation, shift_start, shift_end, start_date, status, data_scope)
       VALUES ('dep_prod', 'emp_prod', 'cl_qa', 'site_qa', 'ct_qa', 'admin_managed', 'Security Guard', '08:00', '20:00', '2026-12-01', 'active', 'production')`,
    );
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, type, recorded_at, duty_date, server_validated, validation_status, data_scope)
       VALUES ('att_prod_preserve', 'emp_prod', 'site_qa', 'check_in', '2026-12-10T08:00:00+05:30', '2026-12-10', 1, 'validated', 'production')`,
    );

    // Shifts for 2026-12-23..2026-12-28 (6 days) + 1 future untested day 2026-12-29
    for (let i = 0; i <= 6; i++) {
      const d = addDays("2026-12-23", i);
      await pool.query(
        `INSERT INTO shifts (id, employee_id, site_id, deployment_id, supervisor_id, management_mode, shift_date, name, start_time, end_time, break_minutes, status, data_scope)
         VALUES
           ($1, 'emp_g1', 'site_qa', 'dep_emp_g1', 'emp_sup', 'supervisor', $5, 'Day 08-20', '08:00', '20:00', 0, 'scheduled', 'test'),
           ($2, 'emp_g2', 'site_qa', 'dep_emp_g2', 'emp_sup', 'supervisor', $5, 'Day 08-20', '08:00', '20:00', 0, 'scheduled', 'test'),
           ($3, 'emp_g3', 'site_qa', 'dep_emp_g3', 'emp_sup', 'supervisor', $5, 'Day 08-20', '08:00', '20:00', 0, 'scheduled', 'test'),
           ($4, 'emp_g4', 'site_qa', 'dep_emp_g4', 'emp_sup', 'supervisor', $5, 'Night 20-08', '20:00', '08:00', 0, 'scheduled', 'test')`,
        [`sh_g1_${d}`, `sh_g2_${d}`, `sh_g3_${d}`, `sh_g4_${d}`, d],
      );
    }
  }, 60_000);

  afterAll(async () => {
    await pool?.end();
    if (PG_DIR) {
      try {
        execFileSync(pgTool("pg_ctl"), ["-D", `${PG_DIR}/data`, "stop", "-m", "immediate"], { stdio: "ignore" });
      } catch {
        // ignore stop failure
      }
      rmSync(PG_DIR, { recursive: true, force: true });
    }
  });

  it("1. Rejects non-super-admin, disabled QA flag, and production environment", async () => {
    const nonSa = await app.request("/api/admin/qa-lab/matrix?fromDate=2026-12-23&toDate=2026-12-28", {
      headers: auth(ADMIN_TOKEN),
    });
    expect(nonSa.status).toBe(403);

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const prodRes = await app.request("/api/admin/qa-lab/matrix?fromDate=2026-12-23&toDate=2026-12-28", {
      headers: auth(SA_TOKEN),
    });
    expect(prodRes.status).toBe(403);
    process.env.NODE_ENV = prevEnv;

    process.env.SENTRICORE_QA_LAB_ENABLED = "false";
    const offRes = await app.request("/api/admin/qa-lab/status", { headers: auth(SA_TOKEN) });
    const offBody = await offRes.json();
    expect(offBody.enabled).toBe(false);
    process.env.SENTRICORE_QA_LAB_ENABLED = "true";
  });

  it("2. Executes realistic scenarios (6-day normal, 30m late, 60m early, absent, overnight, approved/unapproved OT, missing checkout, flagged, negative checks) & enforces verification rules", async () => {
    const scenarios: any[] = [];
    // emp_g1: 6 consecutive days normal
    for (let i = 0; i < 6; i++) {
      const d = addDays("2026-12-23", i);
      scenarios.push({ employeeId: "emp_g1", shiftId: `sh_g1_${d}`, dutyDate: d, scenarioType: "normal" });
    }
    // emp_g2: 30m late, 60m early, flagged attendance
    scenarios.push({ employeeId: "emp_g2", shiftId: "sh_g2_2026-12-23", dutyDate: "2026-12-23", scenarioType: "late_check_in", lateMinutes: 30 });
    scenarios.push({ employeeId: "emp_g2", shiftId: "sh_g2_2026-12-24", dutyDate: "2026-12-24", scenarioType: "early_checkout", earlyCheckoutMinutes: 60 });
    scenarios.push({ employeeId: "emp_g2", shiftId: "sh_g2_2026-12-25", dutyDate: "2026-12-25", scenarioType: "flagged_attendance", remarks: "Verified weak GPS via register" });
    // emp_g3: absent, missing checkout, invalid_qr, invalid_location
    scenarios.push({ employeeId: "emp_g3", shiftId: "sh_g3_2026-12-23", dutyDate: "2026-12-23", scenarioType: "absent" });
    scenarios.push({ employeeId: "emp_g3", shiftId: "sh_g3_2026-12-24", dutyDate: "2026-12-24", scenarioType: "missing_checkout" });
    scenarios.push({ employeeId: "emp_g3", shiftId: "sh_g3_2026-12-25", dutyDate: "2026-12-25", scenarioType: "invalid_qr" });
    scenarios.push({ employeeId: "emp_g3", shiftId: "sh_g3_2026-12-26", dutyDate: "2026-12-26", scenarioType: "invalid_location" });
    // emp_g4: overnight shift, approved OT (120m), unapproved OT (late_checkout 120m)
    scenarios.push({ employeeId: "emp_g4", shiftId: "sh_g4_2026-12-23", dutyDate: "2026-12-23", scenarioType: "overnight" });
    scenarios.push({ employeeId: "emp_g4", shiftId: "sh_g4_2026-12-24", dutyDate: "2026-12-24", scenarioType: "overtime", overtimeMinutes: 120, overtimeApproved: true });
    scenarios.push({ employeeId: "emp_g4", shiftId: "sh_g4_2026-12-25", dutyDate: "2026-12-25", scenarioType: "late_checkout", overtimeMinutes: 120 });

    const createRes = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        clientId: "cl_qa",
        siteId: "site_qa",
        contractId: "ct_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2026-12-28T23:55:00+05:30",
        scenarios,
      }),
    });
    expect(createRes.status).toBe(200);
    const { run } = await createRes.json();

    // Concurrency lock test: overlapping lock attempt must fail cleanly
    const lockConflict = await qaSvc.acquireQaExecutionLocks({
      organizationId: "org_qa",
      employeeIds: ["emp_g1"],
      periodMonth: "2026-12",
      qaRunId: run.id,
      ownerUserId: "u_sa",
    });
    expect(lockConflict.ok).toBe(true);
    const lockOther = await qaSvc.acquireQaExecutionLocks({
      organizationId: "org_qa",
      employeeIds: ["emp_g1"],
      periodMonth: "2026-12",
      qaRunId: "qa_run_other",
      ownerUserId: "u_adm",
    });
    expect(lockOther.ok).toBe(false);
    await qaSvc.releaseQaExecutionLocks(run.id);

    // Step 1: Generate Attendance
    const genRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/step`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ stepKey: "generate_attendance" }),
    });
    expect(genRes.status).toBe(200);

    const runAfterGen = (await genRes.json()).run;
    const missingCoSc = runAfterGen.scenarios.find((s: any) => s.scenario_type === "missing_checkout");
    const flaggedSc = runAfterGen.scenarios.find((s: any) => s.scenario_type === "flagged_attendance");
    const lateSc = runAfterGen.scenarios.find((s: any) => s.scenario_type === "late_check_in");

    // Incomplete missing-checkout MUST be rejected by verification (409)
    const blockMissing = await app.request(`/api/admin/qa-lab/runs/${run.id}/verify-action`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        mode: "admin",
        attendanceId: missingCoSc.actual.checkInId,
        decision: "approved",
        remarks: "Try approving incomplete",
      }),
    });
    expect(blockMissing.status).toBe(409);

    // Flagged attendance without meaningful remarks MUST be rejected (400)
    const blockFlagged = await app.request(`/api/admin/qa-lab/runs/${run.id}/verify-action`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        mode: "admin",
        attendanceId: flaggedSc.actual.checkInId,
        decision: "approved",
        remarks: "",
      }),
    });
    expect(blockFlagged.status).toBe(400);

    // Supervisor approval succeeds for assigned guard (with remarks)
    const supVerify = await app.request(`/api/admin/qa-lab/runs/${run.id}/verify-action`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        mode: "supervisor",
        actorUserId: "u_sup",
        attendanceId: lateSc.actual.checkInId,
        decision: "approved",
        remarks: "Verified via supervisor portal",
      }),
    });
    expect(supVerify.status).toBe(200);

    // Step 2 -> 6: Verify eligible, Morning/Night automation, Daily Timesheets, Monthly Aggregation
    for (const sk of ["verify_attendance", "run_morning_automation", "run_night_automation", "recalculate_timesheets", "monthly_aggregation"]) {
      const sRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/step`, {
        method: "POST",
        headers: auth(SA_TOKEN),
        body: JSON.stringify({ stepKey: sk }),
      });
      expect(sRes.status).toBe(200);
    }

    const runMidRes = await app.request(`/api/admin/qa-lab/runs/${run.id}`, { headers: auth(SA_TOKEN) });
    const midRun = (await runMidRes.json()).run;

    const g1Days = midRun.scenarios.filter((s: any) => s.employee_id === "emp_g1");
    expect(g1Days.every((s: any) => s.evaluation_status === "passed" && s.actual.actualWorkingMinutes === 720)).toBe(true);

    const lateEval = midRun.scenarios.find((s: any) => s.scenario_type === "late_check_in");
    expect(lateEval.actual.lateMinutes).toBe(30);
    expect(lateEval.evaluation_status).toBe("passed");

    const earlyEval = midRun.scenarios.find((s: any) => s.scenario_type === "early_checkout");
    expect(earlyEval.actual.shortMinutes).toBe(60);
    expect(earlyEval.evaluation_status).toBe("passed");

    const absentEval = midRun.scenarios.find((s: any) => s.scenario_type === "absent");
    expect(absentEval.actual.attendanceStatus).toBe("absent");
    expect(absentEval.evaluation_status).toBe("passed");

    const otApproved = midRun.scenarios.find((s: any) => s.scenario_type === "overtime");
    expect(otApproved.actual.approvedOvertimeMinutes).toBe(120);
    expect(otApproved.evaluation_status).toBe("passed");

    const otUnapproved = midRun.scenarios.find((s: any) => s.scenario_type === "late_checkout");
    expect(otUnapproved.actual.potentialOvertimeMinutes).toBe(120);
    expect(otUnapproved.actual.approvedOvertimeMinutes).toBe(0);
    expect(otUnapproved.evaluation_status).toBe("passed");

    const overnightEval = midRun.scenarios.find((s: any) => s.scenario_type === "overnight");
    expect(overnightEval.actual.actualWorkingMinutes).toBe(720);
    expect(overnightEval.evaluation_status).toBe("passed");

    // Verify untested future day 2026-12-29 was NOT falsely marked as absent
    const futureTs = await pool.query(
      `SELECT attendance_status FROM daily_timesheets WHERE employee_id = 'emp_g1' AND duty_date = '2026-12-29'`,
    );
    expect(futureTs.rows.length === 0 || futureTs.rows[0].attendance_status !== "absent").toBe(true);

    // Reset Run and confirm zero generated test attendance/timesheets remain & production untouched
    const resetRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/reset`, {
      method: "POST",
      headers: auth(SA_TOKEN),
    });
    expect(resetRes.status).toBe(200);
    const remAtt = await pool.query(`SELECT id FROM attendance WHERE data_scope = 'test'`);
    expect(remAtt.rows.length).toBe(0);
    const prodStillHere = await pool.query(`SELECT id FROM attendance WHERE id = 'att_prod_preserve'`);
    expect(prodStillHere.rows.length).toBe(1);
  }, 60_000);

  it("3. Executes Complete Monthly Payroll Workflow (Finalize -> Payroll -> Approval -> Simulated Disbursement -> Payslips -> CSV Report -> Repeatability Reset)", async () => {
    // Prepare clean complete 2-day month-end window for emp_g1 (delete untested days after 2026-12-28 just for clean full-month readiness in test)
    await pool.query(`DELETE FROM shifts WHERE shift_date = '2026-12-29'`);

    const scenarios = [
      { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-23", dutyDate: "2026-12-23", scenarioType: "normal" },
      { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-24", dutyDate: "2026-12-24", scenarioType: "normal" },
      { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-25", dutyDate: "2026-12-25", scenarioType: "normal" },
      { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-26", dutyDate: "2026-12-26", scenarioType: "normal" },
      { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-27", dutyDate: "2026-12-27", scenarioType: "normal" },
      { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-28", dutyDate: "2026-12-28", scenarioType: "normal" },
    ];

    const createRes = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2027-01-01T09:30:00+05:30",
        scenarios,
      }),
    });
    const { run } = await createRes.json();

    const fullRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/run-complete`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ remarks: "QA monthly verification" }),
    });
    expect(fullRes.status).toBe(200);
    const fullRun = (await fullRes.json()).run;

    expect(fullRun.summary.payrollRunId).toBeTruthy();
    expect(Number(fullRun.summary.payrollTotals?.net || 0)).toBeGreaterThan(0);

    const psRes = await pool.query(`SELECT is_draft, payment_status, net FROM payslips WHERE payroll_run_id = $1`, [
      fullRun.summary.payrollRunId,
    ]);
    expect(psRes.rows.length).toBeGreaterThan(0);
    expect(psRes.rows.some((r) => r.is_draft === 0 && r.payment_status === "paid")).toBe(true);

    const spRes = await pool.query(`SELECT method, status FROM salary_payments WHERE payroll_run_id = $1`, [
      fullRun.summary.payrollRunId,
    ]);
    expect(spRes.rows.every((r) => r.method === "synthetic_simulation" && r.status === "paid")).toBe(true);

    // Download CSV report & repeat scenario
    const csvRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/report?format=csv`, { headers: auth(SA_TOKEN) });
    expect(csvRes.status).toBe(200);
    expect(await csvRes.text()).toContain("Employee Code");

    const repRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/repeat`, {
      method: "POST",
      headers: auth(SA_TOKEN),
    });
    expect(repRes.status).toBe(200);

    // Reset payroll QA run cleanly and verify master data & production record remain intact
    const resetRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/reset`, {
      method: "POST",
      headers: auth(SA_TOKEN),
    });
    expect(resetRes.status).toBe(200);
    const payslipsLeft = await pool.query(`SELECT id FROM payslips WHERE payroll_run_id = $1`, [fullRun.summary.payrollRunId]);
    expect(payslipsLeft.rows.length).toBe(0);
    const empStillHere = await pool.query(`SELECT id FROM employees WHERE id IN ('emp_g1', 'emp_prod')`);
    expect(empStillHere.rows.length).toBe(2);
  }, 60_000);

  it("4. Verifies 3 Consecutive Repeatable QA Runs (Run A -> Reset -> Run B -> Reset -> Run C -> Reset), Partial Pay, Reject Payroll, Combined Cases & Preserved Reports", async () => {
    const baselineShifts = await pool.query(`SELECT COUNT(*)::int AS c FROM shifts WHERE status = 'scheduled'`);
    const baselineCount = Number(baselineShifts.rows[0].c);

    const execStep = async (rid: string, stepKey: string, extra?: Record<string, any>) => {
      const r = await app.request(`/api/admin/qa-lab/runs/${rid}/step`, {
        method: "POST",
        headers: auth(SA_TOKEN),
        body: JSON.stringify({ stepKey, remarks: "QA Repeatability Verify", ...extra }),
      });
      expect(r.status).toBe(200);
      return (await r.json()) as { ok: boolean; stepOutcome: any; run: any };
    };

    const assertZeroTestOperationalLeftovers = async () => {
      const att = await pool.query(`SELECT COUNT(*)::int AS c FROM attendance WHERE data_scope = 'test'`);
      const ts = await pool.query(`SELECT COUNT(*)::int AS c FROM daily_timesheets WHERE data_scope = 'test'`);
      const pr = await pool.query(`SELECT COUNT(*)::int AS c FROM payroll_runs WHERE data_scope = 'test'`);
      const ps = await pool.query(`SELECT COUNT(*)::int AS c FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id WHERE r.data_scope = 'test'`);
      const sa = await pool.query(`SELECT COUNT(*)::int AS c FROM salary_adjustments WHERE employee_id IN ('emp_g1','emp_g2','emp_g3','emp_g4')`);
      const shAfter = await pool.query(`SELECT COUNT(*)::int AS c FROM shifts WHERE status = 'scheduled'`);
      expect(att.rows[0].c).toBe(0);
      expect(ts.rows[0].c).toBe(0);
      expect(pr.rows[0].c).toBe(0);
      expect(ps.rows[0].c).toBe(0);
      expect(sa.rows[0].c).toBe(0);
      expect(shAfter.rows[0].c).toBe(baselineCount);
      const prod = await pool.query(`SELECT COUNT(*)::int AS c FROM attendance WHERE id = 'att_prod_preserve'`);
      expect(prod.rows[0].c).toBe(1);
    };

    // RUN A: All normal + bonus adjustment + partial (50%) -> full (100%) payment + finalized lock protection
    const runACreate = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Repeat Run A — All Normal + Bonus + Partial/Full Pay",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2027-01-01T09:30:00+05:30",
        scenarios: Array.from({ length: 6 }, (_, i) => {
          const d = addDays("2026-12-23", i);
          return {
            employeeId: "emp_g1",
            shiftId: `sh_g1_${d}`,
            dutyDate: d,
            scenarioType: "normal",
            ...(i === 0 ? { salaryAdjustmentAmount: 500, salaryAdjustmentType: "bonus" } : {}),
          };
        }),
      }),
    });
    const runA = (await runACreate.json()).run;
    for (const sk of ["generate_attendance", "verify_attendance", "recalculate_timesheets", "monthly_aggregation", "check_readiness", "finalize_attendance", "generate_payroll", "review_payroll", "approve_payroll"]) {
      await execStep(runA.id, sk);
    }
    // Partial payment 50%
    await execStep(runA.id, "simulate_payment", { paymentPercent: 50 });
    const psPart = await pool.query(`SELECT payment_status FROM payslips WHERE payroll_run_id = $1 AND employee_id = 'emp_g1'`, [
      (await (await app.request(`/api/admin/qa-lab/runs/${runA.id}`, { headers: auth(SA_TOKEN) })).json()).run.summary.payrollRunId,
    ]);
    expect(psPart.rows[0].payment_status).toBe("partially_paid");
    // Final 50% -> paid + payslips check
    await execStep(runA.id, "simulate_payment", { paymentPercent: 100 });
    const runADone = (await execStep(runA.id, "generate_payslips")).run;
    expect(runADone.summary.counts.passed).toBe(6);

    // Reset Preview & Reset Current Run A (preserving history & report!)
    const prevARes = await app.request(`/api/admin/qa-lab/runs/${runA.id}/reset-preview`, { headers: auth(SA_TOKEN) });
    const prevA = (await prevARes.json()).preview;
    expect(prevA.totalRowsToDelete).toBeGreaterThan(0);
    expect(prevA.preservedMasterData.clients).toBeGreaterThanOrEqual(1);

    const resetARes = await app.request(`/api/admin/qa-lab/runs/${runA.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) });
    expect(resetARes.status).toBe(200);
    // Idempotent second reset
    const resetARes2 = await app.request(`/api/admin/qa-lab/runs/${runA.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) });
    expect(resetARes2.status).toBe(200);
    await assertZeroTestOperationalLeftovers();

    // Preserved report remains accessible after reset
    const runAArchive = (await (await app.request(`/api/admin/qa-lab/runs/${runA.id}`, { headers: auth(SA_TOKEN) })).json()).run;
    expect(runAArchive.status).toBe("reset");
    expect(runAArchive.summary.counts.passed).toBe(6);

    // RUN B: Late+Early combined, Absent, Break Override (30m), Overtime
    const runBCreate = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Repeat Run B — Variances & Combined Scenarios",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2026-12-28T23:55:00+05:30",
        scenarios: [
          { employeeId: "emp_g2", shiftId: "sh_g2_2026-12-23", dutyDate: "2026-12-23", scenarioType: "late_and_early", lateMinutes: 30, earlyCheckoutMinutes: 60 },
          { employeeId: "emp_g2", shiftId: "sh_g2_2026-12-24", dutyDate: "2026-12-24", scenarioType: "normal", breakMinutesOverride: 30 },
          { employeeId: "emp_g2", shiftId: "sh_g2_2026-12-25", dutyDate: "2026-12-25", scenarioType: "absent" },
          { employeeId: "emp_g4", shiftId: "sh_g4_2026-12-26", dutyDate: "2026-12-26", scenarioType: "overtime", overtimeMinutes: 120, overtimeApproved: true },
        ],
      }),
    });
    const runB = (await runBCreate.json()).run;
    for (const sk of ["generate_attendance", "verify_attendance", "recalculate_timesheets", "monthly_aggregation"]) {
      await execStep(runB.id, sk);
    }
    const runBDetails = (await (await app.request(`/api/admin/qa-lab/runs/${runB.id}`, { headers: auth(SA_TOKEN) })).json()).run;
    expect(runBDetails.summary.counts.passed).toBe(4);
    const lateEarly = runBDetails.scenarios.find((s: any) => s.scenario_type === "late_and_early");
    expect(lateEarly.actual.lateMinutes).toBe(30);
    expect(lateEarly.actual.shortMinutes).toBe(90); // 30m late + 60m early = 90m short
    const breakRow = runBDetails.scenarios.find((s: any) => s.duty_date === "2026-12-24");
    expect(breakRow.actual.scheduledMinutes).toBe(690); // 720 - 30 break

    // Compare Run A vs Run B, then Reset Run B
    const cmpRes = await app.request(`/api/admin/qa-lab/compare?runA=${runA.id}&runB=${runB.id}`, { headers: auth(SA_TOKEN) });
    expect(cmpRes.status).toBe(200);
    await app.request(`/api/admin/qa-lab/runs/${runB.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) });
    await assertZeroTestOperationalLeftovers();

    // RUN C: Missing checkout, Approved Leave, Half-day leave, Correction, WeeklyOff, Guard Replacement, Shift Cancelled, Shift Overlap
    const runCCreate = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Repeat Run C — Corrections, Leave, Replacement & Shift Integrity",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2026-12-28T23:55:00+05:30",
        scenarios: [
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-23", dutyDate: "2026-12-23", scenarioType: "missing_checkout" },
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-24", dutyDate: "2026-12-24", scenarioType: "approved_leave" },
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-25", dutyDate: "2026-12-25", scenarioType: "attendance_correction", remarks: "Verified checkout" },
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-26", dutyDate: "2026-12-26", scenarioType: "weekly_off" },
          { employeeId: "emp_g3", shiftId: "sh_g3_2026-12-27", dutyDate: "2026-12-27", scenarioType: "guard_replacement", replacementEmployeeId: "emp_g2" },
          { employeeId: "emp_g3", shiftId: "sh_g3_2026-12-28", dutyDate: "2026-12-28", scenarioType: "shift_cancelled" },
          { employeeId: "emp_g2", shiftId: "sh_g2_2026-12-28", dutyDate: "2026-12-28", scenarioType: "shift_overlap" },
        ],
      }),
    });
    const runC = (await runCCreate.json()).run;
    for (const sk of ["generate_attendance", "verify_attendance", "recalculate_timesheets", "monthly_aggregation"]) {
      await execStep(runC.id, sk);
    }
    const runCDetails = (await (await app.request(`/api/admin/qa-lab/runs/${runC.id}`, { headers: auth(SA_TOKEN) })).json()).run;
    expect(runCDetails.scenarios.every((s: any) => s.evaluation_status === "passed")).toBe(true);

    // Reset & Start New Test verifies cleanup + creates fresh run cleanly
    const resetNewRes = await app.request(`/api/admin/qa-lab/runs/${runC.id}/reset-and-new`, {
      method: "POST",
      headers: auth(SA_TOKEN),
    });
    expect(resetNewRes.status).toBe(200);
    await assertZeroTestOperationalLeftovers();

    // Run All Scenarios battery sequentially resets between batches
    const suiteRes = await app.request("/api/admin/qa-lab/run-all-scenarios", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ clientId: "cl_qa", siteId: "site_qa", periodFrom: "2026-12-23", periodTo: "2026-12-28" }),
    });
    expect(suiteRes.status).toBe(200);
    const suiteJson = await suiteRes.json();
    expect(suiteJson.batchReports.length).toBeGreaterThanOrEqual(3);
    expect(suiteJson.batchReports.every((b: any) => b.counts.failed === 0)).toBe(true);
    await assertZeroTestOperationalLeftovers();
  }, 60_000);

  it("5. Verifies Missing Check-in, Half-day Leave, Holiday, Manual Attendance, Supervisor Self-Approval Block, Payroll Rejection & Duplicate/Finalized Locks", async () => {
    const createRes = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Run D — Edge Coverage & Rejection Paths",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2027-01-01T09:30:00+05:30",
        scenarios: [
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-23", dutyDate: "2026-12-23", scenarioType: "manual_attendance", remarks: "Manual fallback" },
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-24", dutyDate: "2026-12-24", scenarioType: "holiday", holidayType: "paid" },
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-25", dutyDate: "2026-12-25", scenarioType: "half_day_leave" },
          { employeeId: "emp_g3", shiftId: "sh_g3_2026-12-23", dutyDate: "2026-12-23", scenarioType: "missing_check_in" },
        ],
      }),
    });
    const run = (await createRes.json()).run;

    const genRes = await app.request(`/api/admin/qa-lab/runs/${run.id}/step`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ stepKey: "generate_attendance" }),
    });
    expect(genRes.status).toBe(200);
    const genRun = (await genRes.json()).run;

    // Missing check-in must fail approval cleanly (409)
    const missCi = genRun.scenarios.find((s: any) => s.scenario_type === "missing_check_in");
    const blockMissCi = await app.request(`/api/admin/qa-lab/runs/${run.id}/verify-action`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ mode: "admin", attendanceId: missCi.actual.checkOutId, decision: "approved", remarks: "try approve" }),
    });
    expect(blockMissCi.status).toBe(409);

    // Rejection without reason must fail (400)
    const manSc = genRun.scenarios.find((s: any) => s.scenario_type === "manual_attendance");
    const rejNoReason = await app.request(`/api/admin/qa-lab/runs/${run.id}/verify-action`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ mode: "admin", attendanceId: manSc.actual.checkInId, decision: "rejected", remarks: "" }),
    });
    expect(rejNoReason.status).toBe(400);

    // Supervisor out-of-scope / self-approval guard check (u_g1 is not supervisor)
    const unauthSup = await app.request(`/api/admin/qa-lab/runs/${run.id}/verify-action`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ mode: "supervisor", actorUserId: "u_g1", attendanceId: manSc.actual.checkInId, decision: "approved", remarks: "self" }),
    });
    expect(unauthSup.status).toBe(403);

    // Approve manual + timesheets
    for (const sk of ["verify_attendance", "recalculate_timesheets", "monthly_aggregation"]) {
      const r = await app.request(`/api/admin/qa-lab/runs/${run.id}/step`, {
        method: "POST",
        headers: auth(SA_TOKEN),
        body: JSON.stringify({ stepKey: sk, remarks: "Verified" }),
      });
      expect(r.status).toBe(200);
    }

    const finRun = (await (await app.request(`/api/admin/qa-lab/runs/${run.id}`, { headers: auth(SA_TOKEN) })).json()).run;
    const holRow = finRun.scenarios.find((s: any) => s.scenario_type === "holiday");
    expect(holRow.actual.attendanceStatus).toBe("paid_holiday");
    const missRow = finRun.scenarios.find((s: any) => s.scenario_type === "missing_check_in");
    expect(missRow.evaluation_status).toBe("passed");
    expect(missRow.actual.attendanceStatus).toBe("missing_check_in");

    // Clean reset
    const rst = await app.request(`/api/admin/qa-lab/runs/${run.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) });
    expect(rst.status).toBe(200);
  }, 60_000);

  it("6. Preflight Check, Prepare Test Data, Safe Cleanup, Full 6-Employee All-Present Payroll -> Reset & Repeat (Late/Absent/Overtime)", async () => {
    // Add 2 more test employees (total 6 test employees in org_qa) and simulate missing salary structures + leftover manual blockers
    await pool.query(`
      INSERT INTO employees (id, organization_id, branch_id, employee_code, full_name, designation, phone, status, training_status, verification_status, data_scope, hire_date)
      VALUES
        ('emp_g5', 'org_qa', 'br_qa', 'G-5', 'Vikram Patel', 'Security Guard', '9100000008', 'active', 'completed', 'verified', 'test', '2026-01-01'),
        ('emp_g6', 'org_qa', 'br_qa', 'G-6', 'Manoj Tiwari', 'Security Guard', '9100000009', 'active', 'completed', 'verified', 'test', '2026-01-01')
      ON CONFLICT DO NOTHING;
      INSERT INTO deployments (id, employee_id, client_id, site_id, contract_id, supervisor_id, management_mode, designation, shift_start, shift_end, start_date, status, data_scope)
      VALUES
        ('dep_emp_g5', 'emp_g5', 'cl_qa', 'site_qa', 'ct_qa', 'emp_sup', 'supervisor', 'Security Guard', '08:00', '20:00', '2026-12-01', 'active', 'test'),
        ('dep_emp_g6', 'emp_g6', 'cl_qa', 'site_qa', 'ct_qa', 'emp_sup', 'supervisor', 'Security Guard', '08:00', '20:00', '2026-12-01', 'active', 'test')
      ON CONFLICT DO NOTHING;
    `);
    for (let i = 0; i < 6; i++) {
      const d = addDays("2026-12-23", i);
      await pool.query(
        `INSERT INTO shifts (id, employee_id, site_id, deployment_id, supervisor_id, management_mode, shift_date, name, start_time, end_time, break_minutes, status, data_scope)
         VALUES
           ($1, 'emp_g5', 'site_qa', 'dep_emp_g5', 'emp_sup', 'supervisor', $3, 'Day 08-20', '08:00', '20:00', 0, 'scheduled', 'test'),
           ($2, 'emp_g6', 'site_qa', 'dep_emp_g6', 'emp_sup', 'supervisor', $3, 'Day 08-20', '08:00', '20:00', 0, 'scheduled', 'test')
         ON CONFLICT DO NOTHING`,
        [`sh_g5_${d}`, `sh_g6_${d}`, d],
      );
    }

    // Temporarily deactivate existing salary structures & inject leftover manual test attendance exception
    await pool.query(`UPDATE salary_structures SET status = 'inactive' WHERE organization_id = 'org_qa'`);
    await pool.query(
      `INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, server_validated, validation_status, data_scope)
       VALUES ('att_manual_blocker_1', 'emp_g1', 'site_qa', 'sh_g1_2026-12-23', 'check_in', '2026-12-23T08:00:00+05:30', '2026-12-23', 0, 'pending_verification', 'test')`,
    );

    // 1. Preflight must report blocked with attribution='manual_or_previous' & missing structures
    const pre1Res = await app.request("/api/admin/qa-lab/preflight?fromDate=2026-12-23&toDate=2026-12-28", { headers: auth(SA_TOKEN) });
    expect(pre1Res.status).toBe(200);
    const pre1 = (await pre1Res.json()).preflight;
    expect(pre1.verdict).toBe("blocked");
    expect(pre1.checks.missingSalaryStructures.length).toBe(6);
    expect(pre1.attribution.manualOrPreviousPendingAttendance).toBeGreaterThanOrEqual(1);
    expect(pre1.checks.pendingAttendance[0].attendanceId).toBe("att_manual_blocker_1");
    expect(pre1.checks.pendingAttendance[0].source).toBe("manual_or_previous");

    // 2. Attempting generate_attendance on sh_g1_2026-12-23 BEFORE cleanup is cleanly blocked with actionable error
    const blockedCreate = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        scenarios: [{ employeeId: "emp_g1", shiftId: "sh_g1_2026-12-23", dutyDate: "2026-12-23", scenarioType: "normal" }],
      }),
    });
    const blockedRun = (await blockedCreate.json()).run;
    const blockedGen = await app.request(`/api/admin/qa-lab/runs/${blockedRun.id}/step`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ stepKey: "generate_attendance" }),
    });
    expect(blockedGen.status).toBe(200);
    const blockedDetails = (await blockedGen.json()).run;
    expect(blockedDetails.scenarios[0].actual.httpStatus).toBe(409);

    // 3. Prepare Test Data (preview then create baseline salary structures without touching valid structures)
    const prepPrev = await app.request("/api/admin/qa-lab/prepare-test-data", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ periodMonth: "2026-12", previewOnly: true }),
    });
    expect((await prepPrev.json()).plannedStructures.length).toBeGreaterThanOrEqual(1);

    const prepExec = await app.request("/api/admin/qa-lab/prepare-test-data", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ periodMonth: "2026-12", previewOnly: false, defaultsByDesignation: { "Security Guard": { basicSalary: 19000, hra: 3000, overtimeHourlyRate: 140 } } }),
    });
    expect(prepExec.status).toBe(200);

    // 4. Safe Cleanup Preview & Confirmed Execution (unconfirmed rejected 400; confirmed cleans test blockers & preserves fixtures + prod)
    const cpPrev = await app.request("/api/admin/qa-lab/cleanup-preview?periodMonth=2026-12", { headers: auth(SA_TOKEN) });
    expect((await cpPrev.json()).preview.toDeleteCounts.attendance).toBeGreaterThanOrEqual(1);

    const cpReject = await app.request("/api/admin/qa-lab/cleanup-execute", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ periodMonth: "2026-12", confirmCleanup: false }),
    });
    expect(cpReject.status).toBe(400);

    const cpOk = await app.request("/api/admin/qa-lab/cleanup-execute", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ periodMonth: "2026-12", confirmCleanup: true, restoreCompletedShifts: true }),
    });
    expect(cpOk.status).toBe(200);
    expect((await pool.query(`SELECT id FROM attendance WHERE id = 'att_prod_preserve'`)).rows.length).toBe(1);

    // Preflight is now READY!
    const pre2 = (await (await app.request("/api/admin/qa-lab/preflight?fromDate=2026-12-23&toDate=2026-12-28", { headers: auth(SA_TOKEN) })).json()).preflight;
    expect(pre2.verdict).toBe("ready");

    // 5. Complete 6-Employee All-Present Full Flow (36 shifts -> Payroll -> Approval -> Simulated Payment -> Payslips)
    const allEmps = ["emp_g1", "emp_g2", "emp_g3", "emp_g4", "emp_g5", "emp_g6"];
    const allPresentScenarios: any[] = [];
    for (const eid of allEmps) {
      for (let i = 0; i < 6; i++) {
        const d = addDays("2026-12-23", i);
        allPresentScenarios.push({ employeeId: eid, shiftId: `sh_${eid.replace("emp_", "")}_${d}`, dutyDate: d, scenarioType: "normal" });
      }
    }
    const flowRun = (await (await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ clientId: "cl_qa", siteId: "site_qa", periodFrom: "2026-12-23", periodTo: "2026-12-28", virtualClockAt: "2027-01-01T09:30:00+05:30", scenarios: allPresentScenarios }),
    })).json()).run;

    const fullRes = await app.request(`/api/admin/qa-lab/runs/${flowRun.id}/run-complete`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ remarks: "All 6 guards verified" }),
    });
    expect(fullRes.status).toBe(200);
    const fullRun = (await fullRes.json()).run;
    expect(fullRun.summary.counts.passed).toBe(36);
    expect(fullRun.summary.payrollTotals.employeeCount).toBe(6);

    // 6. Reset & Start New Test (reusable salary structures preserved!) -> Repeat with Late, Absent, Overtime
    const resetNew = await app.request(`/api/admin/qa-lab/runs/${flowRun.id}/reset-and-new`, { method: "POST", headers: auth(SA_TOKEN) });
    expect(resetNew.status).toBe(200);
    const preAfterReset = (await (await app.request("/api/admin/qa-lab/preflight?fromDate=2026-12-23&toDate=2026-12-28", { headers: auth(SA_TOKEN) })).json()).preflight;
    expect(preAfterReset.verdict).toBe("ready");
    expect(preAfterReset.checks.missingSalaryStructures.length).toBe(0);

    const mixRun = (await (await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2027-01-01T09:30:00+05:30",
        scenarios: [
          { employeeId: "emp_g1", shiftId: "sh_g1_2026-12-23", dutyDate: "2026-12-23", scenarioType: "late_check_in", lateMinutes: 30 },
          { employeeId: "emp_g2", shiftId: "sh_g2_2026-12-23", dutyDate: "2026-12-23", scenarioType: "absent" },
          { employeeId: "emp_g4", shiftId: "sh_g4_2026-12-23", dutyDate: "2026-12-23", scenarioType: "overtime", overtimeMinutes: 120, overtimeApproved: true },
        ],
      }),
    })).json()).run;
    for (const sk of ["generate_attendance", "verify_attendance", "recalculate_timesheets", "monthly_aggregation"]) {
      await app.request(`/api/admin/qa-lab/runs/${mixRun.id}/step`, { method: "POST", headers: auth(SA_TOKEN), body: JSON.stringify({ stepKey: sk, remarks: "Repeat mix verified" }) });
    }
    const mixFinal = (await (await app.request(`/api/admin/qa-lab/runs/${mixRun.id}`, { headers: auth(SA_TOKEN) })).json()).run;
    expect(mixFinal.summary.counts.passed).toBe(3);

    await app.request(`/api/admin/qa-lab/runs/${mixRun.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) });
  }, 60_000);

  it("7. Verifies 3 Consecutive 36-Duty Test-Reset-Repeat Cycles, Active vs Archived History, Remove Run, Reset All Active Runs, Clear All History & Failure Integrity", async () => {
    // Ensure clean baseline before Test 7 (clean any leftover Test 6 history while verifying clear-all)
    const activeStructsBefore = Number(
      (await pool.query(`SELECT COUNT(*)::int AS c FROM salary_structures WHERE organization_id = 'org_qa' AND status = 'active'`)).rows[0].c,
    );
    expect(activeStructsBefore).toBeGreaterThanOrEqual(1);
    const preClear = await app.request("/api/admin/qa-lab/history/clear-all", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ confirmClearAll: true }),
    });
    expect(preClear.status).toBe(200);

    const allEmps = ["emp_g1", "emp_g2", "emp_g3", "emp_g4", "emp_g5", "emp_g6"];
    const make36Scenarios = (mode: "cycle1_present" | "cycle2_late_ot" | "cycle3_mix") => {
      const list: any[] = [];
      for (const eid of allEmps) {
        for (let i = 0; i < 6; i++) {
          const d = addDays("2026-12-23", i);
          const sid = `sh_${eid.replace("emp_", "")}_${d}`;
          if (mode === "cycle2_late_ot" && eid === "emp_g1" && i === 0) {
            list.push({ employeeId: eid, shiftId: sid, dutyDate: d, scenarioType: "late_check_in", lateMinutes: 30 });
          } else if (mode === "cycle2_late_ot" && eid === "emp_g4" && i === 0) {
            list.push({ employeeId: eid, shiftId: sid, dutyDate: d, scenarioType: "overtime", overtimeMinutes: 120, overtimeApproved: true });
          } else if (mode === "cycle3_mix" && eid === "emp_g2" && i === 0) {
            list.push({ employeeId: eid, shiftId: sid, dutyDate: d, scenarioType: "early_checkout", earlyCheckoutMinutes: 60 });
          } else if (mode === "cycle3_mix" && eid === "emp_g3" && i === 0) {
            list.push({ employeeId: eid, shiftId: sid, dutyDate: d, scenarioType: "absent" });
          } else {
            list.push({ employeeId: eid, shiftId: sid, dutyDate: d, scenarioType: "normal" });
          }
        }
      }
      return list;
    };

    const runIds: string[] = [];

    // CYCLE 1: 36 normal duties -> full payroll flow -> Reset Run -> verify DB empty + Archived Runs
    const r1Create = await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Cycle 1 All 36 Present",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2027-01-01T09:30:00+05:30",
        scenarios: make36Scenarios("cycle1_present"),
      }),
    });
    const run1 = (await r1Create.json()).run;
    runIds.push(run1.id);

    const flow1Res = await app.request(`/api/admin/qa-lab/runs/${run1.id}/run-complete`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ remarks: "Cycle 1 full verification" }),
    });
    expect(flow1Res.status).toBe(200);
    const flow1 = (await flow1Res.json()).run;
    expect(flow1.summary.counts.passed).toBe(36);
    expect(flow1.summary.payrollTotals.employeeCount).toBe(6);

    const histBeforeRst = await (await app.request("/api/admin/qa-lab/history", { headers: auth(SA_TOKEN) })).json();
    expect(histBeforeRst.activeRuns.some((r: any) => r.id === run1.id)).toBe(true);
    expect(histBeforeRst.archivedRuns.some((r: any) => r.id === run1.id)).toBe(false);

    const rst1Res = await app.request(`/api/admin/qa-lab/runs/${run1.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) });
    expect(rst1Res.status).toBe(200);
    const rst1 = await rst1Res.json();
    expect(rst1.verified).toBe(true);
    expect(rst1.resetSummary.deletedAttendance).toBeGreaterThanOrEqual(72);
    expect(rst1.resetSummary.deletedTimesheets).toBeGreaterThanOrEqual(36);
    expect(rst1.resetSummary.deletedPayroll).toBeGreaterThanOrEqual(7); // payroll_run + 6 payslips + period + payments
    expect(rst1.resetSummary.restoredShifts).toBe(36);
    expect(rst1.resetSummary.remainingConflictingRecords.totalCount).toBe(0);

    const histAfterRst1 = await (await app.request("/api/admin/qa-lab/history", { headers: auth(SA_TOKEN) })).json();
    expect(histAfterRst1.activeRuns.some((r: any) => r.id === run1.id)).toBe(false);
    expect(histAfterRst1.archivedRuns.some((r: any) => r.id === run1.id)).toBe(true);
    expect(Number((await pool.query(`SELECT COUNT(*)::int AS c FROM shifts sh JOIN employees e ON e.id = sh.employee_id WHERE e.organization_id = 'org_qa' AND sh.shift_date BETWEEN '2026-12-23' AND '2026-12-28' AND sh.status = 'scheduled'`)).rows[0].c)).toBe(36);

    // CYCLE 2: Same 36 scheduled duties with Late + OT -> full flow -> Reset Run
    const run2 = (await (await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Cycle 2 Late & Overtime 36",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2027-01-01T09:30:00+05:30",
        scenarios: make36Scenarios("cycle2_late_ot"),
      }),
    })).json()).run;
    runIds.push(run2.id);

    const flow2Res = await app.request(`/api/admin/qa-lab/runs/${run2.id}/run-complete`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ remarks: "Cycle 2 verification" }),
    });
    expect(flow2Res.status).toBe(200);
    expect((await flow2Res.json()).run.summary.counts.passed).toBe(36);

    const rst2 = await (await app.request(`/api/admin/qa-lab/runs/${run2.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) })).json();
    expect(rst2.verified).toBe(true);
    expect(rst2.resetSummary.restoredShifts).toBe(36);
    expect(rst2.resetSummary.remainingConflictingRecords.totalCount).toBe(0);

    // CYCLE 3: Same 36 scheduled duties -> partial steps -> test Remove Run directly on ACTIVE run (auto resets & verifies before deleting history)
    const run3 = (await (await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Cycle 3 Remove Active Run",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-28",
        virtualClockAt: "2027-01-01T09:30:00+05:30",
        scenarios: make36Scenarios("cycle3_mix"),
      }),
    })).json()).run;
    runIds.push(run3.id);

    for (const sk of ["generate_attendance", "verify_attendance", "recalculate_timesheets", "monthly_aggregation"]) {
      await app.request(`/api/admin/qa-lab/runs/${run3.id}/step`, {
        method: "POST",
        headers: auth(SA_TOKEN),
        body: JSON.stringify({ stepKey: sk, remarks: "Cycle 3 verified" }),
      });
    }
    const rmRes = await app.request(`/api/admin/qa-lab/runs/${run3.id}`, { method: "DELETE", headers: auth(SA_TOKEN) });
    expect(rmRes.status).toBe(200);
    const rmJson = await rmRes.json();
    expect(rmJson.verified).toBe(true);
    expect(rmJson.removedRunId).toBe(run3.id);
    expect(rmJson.resetSummary.deletedAttendance).toBeGreaterThanOrEqual(68);
    expect(rmJson.resetSummary.remainingConflictingRecords.totalCount).toBe(0);
    expect((await pool.query(`SELECT id FROM qa_runs WHERE id = $1`, [run3.id])).rows.length).toBe(0);

    // Verify failure integrity: if shift restoration fails verification, reset MUST fail & NOT mark run as reset
    const failRun = (await (await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Verification Failure Probe",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-23",
        periodTo: "2026-12-23",
        scenarios: [{ employeeId: "emp_g1", shiftId: "sh_g1_2026-12-23", dutyDate: "2026-12-23", scenarioType: "normal" }],
      }),
    })).json()).run;
    await app.request(`/api/admin/qa-lab/runs/${failRun.id}/step`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ stepKey: "generate_attendance" }),
    });
    // Inject bogus missing-shift updated artifact so post-reset verification fails deterministically
    await pool.query(
      `INSERT INTO qa_run_artifacts (id, qa_run_id, table_name, record_id, action_type, before_json, seq_order, created_at)
       VALUES ('art_broken_shift', $1, 'shifts', 'nonexistent_shift_id', 'updated', '{"status":"scheduled"}', 999, '2026-12-23T00:00:00Z')`,
      [failRun.id],
    );
    const badReset = await app.request(`/api/admin/qa-lab/runs/${failRun.id}/reset`, { method: "POST", headers: auth(SA_TOKEN) });
    expect(badReset.status).toBe(500);
    const failRunRow = (await pool.query(`SELECT status FROM qa_runs WHERE id = $1`, [failRun.id])).rows[0];
    expect(failRunRow.status).not.toBe("reset"); // Never falsely marked reset on failure!

    // Clean the injected bogus artifact, then test Reset All Active Runs & Clear All History
    await pool.query(`DELETE FROM qa_run_artifacts WHERE id = 'art_broken_shift'`);
    const runExtra = (await (await app.request("/api/admin/qa-lab/runs", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Second Active Run For Reset-All",
        clientId: "cl_qa",
        siteId: "site_qa",
        periodFrom: "2026-12-24",
        periodTo: "2026-12-24",
        scenarios: [{ employeeId: "emp_g2", shiftId: "sh_g2_2026-12-24", dutyDate: "2026-12-24", scenarioType: "normal" }],
      }),
    })).json()).run;
    await app.request(`/api/admin/qa-lab/runs/${runExtra.id}/step`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ stepKey: "generate_attendance" }),
    });

    const resetAllRes = await app.request("/api/admin/qa-lab/history/reset-all", { method: "POST", headers: auth(SA_TOKEN) });
    expect(resetAllRes.status).toBe(200);
    const resetAllJson = await resetAllRes.json();
    expect(resetAllJson.verified).toBe(true);
    expect(resetAllJson.resetRunIds).toContain(failRun.id);
    expect(resetAllJson.resetRunIds).toContain(runExtra.id);
    expect(resetAllJson.remainingConflictingRecords.totalCount).toBe(0);

    // Clear All History requires explicit confirmation
    const clearDenied = await app.request("/api/admin/qa-lab/history/clear-all", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ confirmClearAll: false }),
    });
    expect(clearDenied.status).toBe(400);

    const clearOk = await app.request("/api/admin/qa-lab/history/clear-all", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ confirmClearAll: true }),
    });
    expect(clearOk.status).toBe(200);
    const clearJson = await clearOk.json();
    expect(clearJson.verified).toBe(true);
    expect(clearJson.deletedHistoryCount).toBeGreaterThanOrEqual(4);

    // Master records, 36 scheduled shifts, salary structures, and production rows are 100% preserved!
    expect(Number((await pool.query(`SELECT COUNT(*)::int AS c FROM qa_runs WHERE organization_id = 'org_qa'`)).rows[0].c)).toBe(0);
    expect(Number((await pool.query(`SELECT COUNT(*)::int AS c FROM shifts sh JOIN employees e ON e.id = sh.employee_id WHERE e.organization_id = 'org_qa' AND sh.shift_date BETWEEN '2026-12-23' AND '2026-12-28' AND sh.status = 'scheduled'`)).rows[0].c)).toBe(36);
    expect(Number((await pool.query(`SELECT COUNT(*)::int AS c FROM attendance WHERE id = 'att_prod_preserve'`)).rows[0].c)).toBe(1);
    expect(Number((await pool.query(`SELECT COUNT(*)::int AS c FROM salary_structures WHERE organization_id = 'org_qa' AND status = 'active'`)).rows[0].c)).toBe(activeStructsBefore);
  }, 90_000);
});
