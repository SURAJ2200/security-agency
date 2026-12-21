import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PG_BIN = "/usr/lib/postgresql/12/bin";
const HAS_LOCAL_PG_BIN = existsSync(`${PG_BIN}/initdb`) && existsSync(`${PG_BIN}/pg_ctl`);
const PG_PORT = 55444;
const PG_DIR = `/tmp/vitest_sc_direct_${process.pid}`;

process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = String(PG_PORT);
process.env.DB_NAME = "sentricore_direct_test";
process.env.DB_USER = "postgres";
process.env.DB_PASSWORD = "";
process.env.SENTRICORE_DB_INIT_MODE = "external";

let app: typeof import("../../app.js").app;
let pool: typeof import("../../db/index.js").pool;
let performAttendanceCheck: typeof import("../employee-self-service.js").performAttendanceCheck;
let tsSvc: typeof import("../../services/attendance-timesheet-engine.js");
let paySvc: typeof import("../../services/payroll-engine.js");

const ADMIN_TOKEN = "direct-admin-token";
const SUP_TOKEN = "direct-sup-token";
const AMIT_TOKEN = "direct-amit-token";
const DEEPAK_TOKEN = "direct-deepak-token";
const CLIENT_TOKEN = "direct-client-token";

function auth(token = ADMIN_TOKEN) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function sha(t: string) {
  return createHash("sha256").update(t).digest("hex");
}

function ist(dateStr: string, hhmm: string): string {
  return new Date(`${dateStr}T${hhmm}:00+05:30`).toISOString();
}

function todayIstStr(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

describe("SentriCore Direct Shift Assignment Workflow (Real PostgreSQL)", () => {
  beforeAll(async () => {
    if (!HAS_LOCAL_PG_BIN) return;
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
    execFileSync(`${PG_BIN}/createdb`, ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_direct_test"], {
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
    ];
    for (const rel of migrations) {
      await pool.query(readFileSync(resolve(process.cwd(), "../..", rel), "utf8"));
    }
    await dbMod.markDatabasePrepared();

    app = (await import("../../app.js")).app;
    performAttendanceCheck = (await import("../employee-self-service.js")).performAttendanceCheck;
    tsSvc = await import("../../services/attendance-timesheet-engine.js");
    paySvc = await import("../../services/payroll-engine.js");

    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_d', 'DirectOps Security');
      INSERT INTO branches (id, organization_id, name, code, city, state, status) VALUES
        ('br_d', 'org_d', 'Noida Branch', 'NR', 'Noida', 'UP', 'active');

      INSERT INTO users (id, email, full_name, password_hash, role, portal_access, organization_id, branch_id, is_active, is_demo) VALUES
        ('u_adm_d', 'adm@direct.local', 'Admin Direct', 'x', 'super_admin', 'admin', 'org_d', 'br_d', 1, 0),
        ('u_sup_d', 'sup@direct.local', 'Rajesh Sharma', 'x', 'field_supervisor', 'supervisor', 'org_d', 'br_d', 1, 1),
        ('u_amit_d', 'amit@direct.local', 'Amit Kumar', 'x', 'security_guard', 'employee', 'org_d', 'br_d', 1, 1),
        ('u_deepak_d', 'deepak@direct.local', 'Deepak Verma', 'x', 'security_guard', 'employee', 'org_d', 'br_d', 1, 1),
        ('u_cli_d', 'cli@direct.local', 'Aarohan Admin', 'x', 'client_org_admin', 'client', 'org_d', 'br_d', 1, 1);

      INSERT INTO employees (id, user_id, organization_id, branch_id, employee_code, full_name, designation, phone, status, training_status, verification_status, hire_date, data_scope) VALUES
        ('emp_sup_d', 'u_sup_d', 'org_d', 'br_d', 'S-1', 'Rajesh Sharma', 'Field Supervisor', '9100000001', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_amit_d', 'u_amit_d', 'org_d', 'br_d', 'G-1', 'Amit Kumar', 'Security Guard', '9100000002', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_deepak_d', 'u_deepak_d', 'org_d', 'br_d', 'G-2', 'Deepak Verma', 'Security Guard', '9100000003', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_ravi_d', NULL, 'org_d', 'br_d', 'G-3', 'Ravi Chauhan', 'Security Guard', '9100000004', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_sandeep_d', NULL, 'org_d', 'br_d', 'G-4', 'Sandeep Yadav', 'Security Guard', '9100000005', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_prod_d', NULL, 'org_d', 'br_d', 'G-5', 'Prod Only Guard', 'Security Guard', '9100000006', 'active', 'completed', 'verified', '2026-01-01', 'production');

      UPDATE users SET employee_id = 'emp_sup_d' WHERE id = 'u_sup_d';
      UPDATE users SET employee_id = 'emp_amit_d' WHERE id = 'u_amit_d';
      UPDATE users SET employee_id = 'emp_deepak_d' WHERE id = 'u_deepak_d';

      INSERT INTO clients (id, organization_id, branch_id, client_code, name, status, data_scope, is_demo) VALUES
        ('cl_d', 'org_d', 'br_d', 'C-1', 'Aarohan Technologies Pvt. Ltd.', 'active', 'test', 1),
        ('cl_vac', 'org_d', 'br_d', 'C-2', 'Small Vacancy Client', 'active', 'test', 1);
      UPDATE users SET client_id = 'cl_d' WHERE id = 'u_cli_d';

      INSERT INTO client_sites (id, client_id, branch_id, name, address, city, state, status, latitude, longitude, geofence_radius_m, qr_token, required_guards, required_supervisors, data_scope) VALUES
        ('site_d', 'cl_d', 'br_d', 'Aarohan Corporate Park', 'Sector 62', 'Noida', 'UP', 'active', 28.6279, 77.3649, 250, 'qr_aarohan_1', 3, 1, 'test'),
        ('site_vac', 'cl_vac', 'br_d', 'Tight Gate', 'Sector 63', 'Noida', 'UP', 'active', 28.6285, 77.3655, 250, 'qr_tight_1', 1, 0, 'test');

      INSERT INTO client_account_memberships (id, client_id, user_id, role, status) VALUES
        ('cam_d', 'cl_d', 'u_cli_d', 'client_org_admin', 'active');

      -- Approved active contracts with NO advance payment and NO pre-created deployment plans or deployments
      INSERT INTO contracts (id, client_id, contract_code, start_date, end_date, amount, status, approval_status, guards_count, supervisors_count, data_scope) VALUES
        ('ctr_d', 'cl_d', 'CTR-AAROHAN-1', '2026-01-01', '2027-12-31', 250000, 'active', 'approved', 3, 1, 'test'),
        ('ctr_vac', 'cl_vac', 'CTR-TIGHT-1', '2026-01-01', '2027-12-31', 60000, 'active', 'approved', 1, 0, 'test');

      INSERT INTO salary_structures (id, organization_id, name, designation, basic_salary, epf_rate, esi_rate, overtime_hourly_rate, effective_from, status) VALUES
        ('sal_d_1', 'org_d', 'Guard Standard', 'Security Guard', 24000, 12, 0.75, 150, '2026-01-01', 'active'),
        ('sal_d_2', 'org_d', 'Sup Standard', 'Field Supervisor', 30000, 12, 0.75, 200, '2026-01-01', 'active');

      INSERT INTO payroll_policies (id, organization_id, policy_version, calculation_method, standard_monthly_hours, is_validated, status) VALUES
        ('pol_d_1', 'org_d', 1, 'hourly_prorated_monthly', 240, 1, 'active');

      INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES
        ('sess_adm_d', 'u_adm_d', '${sha(ADMIN_TOKEN)}', '2027-12-31T23:59:59.000Z'),
        ('sess_sup_d', 'u_sup_d', '${sha(SUP_TOKEN)}', '2027-12-31T23:59:59.000Z'),
        ('sess_amit_d', 'u_amit_d', '${sha(AMIT_TOKEN)}', '2027-12-31T23:59:59.000Z'),
        ('sess_deepak_d', 'u_deepak_d', '${sha(DEEPAK_TOKEN)}', '2027-12-31T23:59:59.000Z'),
        ('sess_cli_d', 'u_cli_d', '${sha(CLIENT_TOKEN)}', '2027-12-31T23:59:59.000Z');
    `);
  }, 60_000);

  afterAll(async () => {
    if (pool) await pool.end().catch(() => {});
    if (HAS_LOCAL_PG_BIN && existsSync(`${PG_DIR}/data`)) {
      try {
        execFileSync(`${PG_BIN}/pg_ctl`, ["-D", `${PG_DIR}/data`, "-m", "immediate", "stop"], { stdio: "ignore" });
      } catch {
        // ignore
      }
      rmSync(PG_DIR, { recursive: true, force: true });
    }
  });

  it("1. Rolls back entire transaction atomically on vacancy limit or overlap failure (no partial plan, deployment, or shift)", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const d1 = addDays(todayIstStr(), 2);

    // Vacancy failure: ctr_vac only allows 1 guard, try assigning 2 guards across Day & Night shifts
    const vacRes = await app.request("/api/rosters/bulk-shifts", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        contractId: "ctr_vac",
        siteId: "site_vac",
        reportingSupervisorId: "emp_sup_d",
        assignmentMode: "now",
        groups: [
          {
            name: "Day Group",
            startTime: "08:00",
            endTime: "20:00",
            effectiveStart: d1,
            effectiveEnd: d1,
            recurring: false,
            workingDays: [0, 1, 2, 3, 4, 5, 6],
            breakMinutes: 0,
            employeeIds: ["emp_ravi_d"],
            supervisorIds: [],
          },
          {
            name: "Night Group Exceeds Vacancy",
            startTime: "20:00",
            endTime: "08:00",
            effectiveStart: d1,
            effectiveEnd: d1,
            recurring: false,
            workingDays: [0, 1, 2, 3, 4, 5, 6],
            breakMinutes: 0,
            employeeIds: ["emp_sandeep_d"],
            supervisorIds: [],
          },
        ],
      }),
    });
    expect(vacRes.status).toBe(409);

    // Overlap failure: assign same guard to overlapping Day + Mid shifts on ctr_vac / ctr_d before any commitment
    const ovlRes = await app.request("/api/rosters/bulk-shifts", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        contractId: "ctr_vac",
        siteId: "site_vac",
        assignmentMode: "now",
        groups: [
          {
            name: "Morning Shift",
            startTime: "08:00",
            endTime: "16:00",
            effectiveStart: d1,
            effectiveEnd: d1,
            recurring: false,
            workingDays: [0, 1, 2, 3, 4, 5, 6],
            breakMinutes: 0,
            employeeIds: ["emp_ravi_d"],
            supervisorIds: [],
          },
          {
            name: "Overlapping Mid Shift",
            startTime: "14:00",
            endTime: "22:00",
            effectiveStart: d1,
            effectiveEnd: d1,
            recurring: false,
            workingDays: [0, 1, 2, 3, 4, 5, 6],
            breakMinutes: 0,
            employeeIds: ["emp_ravi_d"],
            supervisorIds: [],
          },
        ],
      }),
    });
    expect(ovlRes.status).toBe(409);

    // Confirm atomic rollback left zero deployment_plans, zero deployments, zero supervisor_site_assignments, zero shifts for ctr_vac
    const planCount = await pool.query(`SELECT COUNT(*)::int AS c FROM deployment_plans WHERE contract_id = 'ctr_vac'`);
    const depCount = await pool.query(`SELECT COUNT(*)::int AS c FROM deployments WHERE contract_id = 'ctr_vac'`);
    const supSiteCount = await pool.query(`SELECT COUNT(*)::int AS c FROM supervisor_site_assignments WHERE site_id = 'site_vac'`);
    const shiftCount = await pool.query(`SELECT COUNT(*)::int AS c FROM shifts WHERE site_id = 'site_vac'`);

    expect(planCount.rows[0].c).toBe(0);
    expect(depCount.rows[0].c).toBe(0);
    expect(supSiteCount.rows[0].c).toBe(0);
    expect(shiftCount.rows[0].c).toBe(0);
  });

  it("2. Direct Add Shift loads context & eligible employees (scoped), assigns Day + Overnight under one Reporting Supervisor atomically, and updates all portals", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const today = todayIstStr();
    const yesterday = addDays(today, -1);

    // Step A: Client auto-loads active contract & site context
    const ctxRes = await app.request("/api/deployments/wizard/context?clientId=cl_d", { headers: auth(ADMIN_TOKEN) });
    expect(ctxRes.status).toBe(200);
    const ctxBody = (await ctxRes.json()) as any;
    expect(ctxBody.contract.id).toBe("ctr_d");
    expect(ctxBody.selectedSiteId).toBe("site_d");
    expect(ctxBody.requiredGuards).toBe(3);
    expect(ctxBody.assignedGuards).toBe(0);
    expect(ctxBody.remainingGuardVacancies).toBe(3);

    // Step B: Eligible employees endpoint lists unassigned test employees ONLY (never leaks production emp_prod_d)
    const eligRes = await app.request("/api/rosters/eligible-employees?contractId=ctr_d&siteId=site_d", {
      headers: auth(ADMIN_TOKEN),
    });
    expect(eligRes.status).toBe(200);
    const eligBody = (await eligRes.json()) as any;
    const ids = eligBody.employees.map((e: any) => e.id);
    expect(ids).toContain("emp_amit_d");
    expect(ids).toContain("emp_deepak_d");
    expect(ids).toContain("emp_sup_d");
    expect(ids).not.toContain("emp_prod_d");

    // Step C: Submit unified form directly from Add Shift with duplicate employee in array + Day & Overnight shifts under Rajesh Sharma
    const idemKey = "direct-assign-aarohan-1";
    const payload = {
      contractId: "ctr_d",
      siteId: "site_d",
      reportingSupervisorId: "emp_sup_d",
      assignmentMode: "now",
      idempotencyKey: idemKey,
      groups: [
        {
          name: "Day Shift",
          startTime: "08:00",
          endTime: "20:00",
          effectiveStart: yesterday,
          effectiveEnd: today,
          recurring: true,
          workingDays: [0, 1, 2, 3, 4, 5, 6],
          breakMinutes: 0,
          instructions: "Main lobby coverage",
          employeeIds: ["emp_amit_d", "emp_amit_d"], // duplicate guard entry must be deduplicated cleanly
          supervisorIds: [],
        },
        {
          name: "Night Shift",
          startTime: "20:00",
          endTime: "08:00",
          effectiveStart: yesterday,
          effectiveEnd: today,
          recurring: true,
          workingDays: [0, 1, 2, 3, 4, 5, 6],
          breakMinutes: 0,
          instructions: "Overnight perimeter patrol",
          employeeIds: ["emp_deepak_d"],
          supervisorIds: [],
        },
      ],
    };

    const assignRes = await app.request("/api/rosters/bulk-shifts", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify(payload),
    });
    expect(assignRes.status).toBe(201);
    const assignBody = (await assignRes.json()) as any;
    expect(assignBody.ok).toBe(true);
    expect(assignBody.createdDeploymentCount).toBe(3); // 2 guards (Amit & Deepak) + 1 reporting supervisor (Rajesh)
    expect(assignBody.shiftIds.length).toBe(4); // 2 days * 2 guards (0 personal shifts for supervisor Rajesh)

    const supOwnShifts = await pool.query(`SELECT COUNT(*)::int AS c FROM shifts WHERE employee_id = 'emp_sup_d'`);
    expect(supOwnShifts.rows[0].c).toBe(0);

    // Replaying exact idempotencyKey returns cached result with 0 extra deployments or shifts
    const replayRes = await app.request("/api/rosters/bulk-shifts", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify(payload),
    });
    expect(replayRes.status).toBe(200);
    const totalDeps = await pool.query(`SELECT COUNT(*)::int AS c FROM deployments WHERE contract_id = 'ctr_d'`);
    const totalShifts = await pool.query(`SELECT COUNT(*)::int AS c FROM shifts WHERE site_id = 'site_d'`);
    expect(totalDeps.rows[0].c).toBe(3);
    expect(totalShifts.rows[0].c).toBe(4);

    // Check supervisor oversight was created cleanly WITHOUT creating a personal duty shift for Rajesh
    const supSitesRes = await app.request("/api/supervisor/sites", { headers: auth(SUP_TOKEN) });
    expect(supSitesRes.status).toBe(200);
    const supSitesBody = (await supSitesRes.json()) as any;
    expect(supSitesBody.sites.some((s: any) => s.id === "site_d")).toBe(true);

    const supWorkRes = await app.request("/api/supervisor/workforce?siteId=site_d", { headers: auth(SUP_TOKEN) });
    expect(supWorkRes.status).toBe(200);
    const supWorkBody = (await supWorkRes.json()) as any;
    const amitWork = supWorkBody.workforce.find((w: any) => w.id === "emp_amit_d");
    const deepakWork = supWorkBody.workforce.find((w: any) => w.id === "emp_deepak_d");
    expect(amitWork.shift_start).toBe("08:00");
    expect(amitWork.shift_end).toBe("20:00");
    expect(deepakWork.shift_start).toBe("20:00");
    expect(deepakWork.shift_end).toBe("08:00");

    // Check Supervisor shifts endpoint & Guard portal visibility & Client portal visibility
    const supShiftsRes = await app.request("/api/supervisor/shifts?siteId=site_d", { headers: auth(SUP_TOKEN) });
    expect(supShiftsRes.status).toBe(200);
    const supShiftsBody = (await supShiftsRes.json()) as any;
    expect(supShiftsBody.shifts.length).toBeGreaterThanOrEqual(4);

    const amitHomeRes = await app.request("/api/employee/home", { headers: auth(AMIT_TOKEN) });
    expect(amitHomeRes.status).toBe(200);
    const amitHome = (await amitHomeRes.json()) as any;
    expect(amitHome.duty?.site_name).toBe("Aarohan Corporate Park");
    expect(amitHome.duty?.start_time).toBe("08:00");

    const deepakDutyRes = await app.request("/api/employee/duty", { headers: auth(DEEPAK_TOKEN) });
    expect(deepakDutyRes.status).toBe(200);
    const deepakDuty = (await deepakDutyRes.json()) as any;
    expect(deepakDuty.shifts.some((s: any) => s.start_time === "20:00" && s.end_time === "08:00")).toBe(true);

    const cliWorkRes = await app.request("/api/client/workforce?siteId=site_d", { headers: auth(CLIENT_TOKEN) });
    expect(cliWorkRes.status).toBe(200);
    const cliWork = (await cliWorkRes.json()) as any;
    expect(cliWork.workforce.find((w: any) => w.id === "emp_deepak_d")?.shift_start).toBe("20:00");

    // Notifications were generated for Amit, Deepak, and supervisor Rajesh
    const notifCount = await pool.query(`SELECT COUNT(*)::int AS c FROM notifications WHERE user_id IN ('u_amit_d', 'u_deepak_d', 'u_sup_d')`);
    expect(notifCount.rows[0].c).toBeGreaterThanOrEqual(3);
  });

  it("3. Reuses existing deployment plan & deployments on subsequent Add Shift and updates remaining vacancies", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const futureDay = addDays(todayIstStr(), 3);

    // Assign 1 existing guard (Amit) + 1 brand-new guard (Ravi) on future date
    const res = await app.request("/api/rosters/bulk-shifts", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        contractId: "ctr_d",
        siteId: "site_d",
        reportingSupervisorId: "emp_sup_d",
        groups: [
          {
            name: "Day Shift Extended",
            startTime: "08:00",
            endTime: "20:00",
            effectiveStart: futureDay,
            effectiveEnd: futureDay,
            recurring: false,
            workingDays: [0, 1, 2, 3, 4, 5, 6],
            breakMinutes: 0,
            employeeIds: ["emp_amit_d", "emp_ravi_d"],
            supervisorIds: [],
          },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.reusedDeploymentCount).toBe(2); // Amit + Rajesh reused cleanly
    expect(body.createdDeploymentCount).toBe(1); // Ravi newly added

    const planRows = await pool.query(`SELECT id, status FROM deployment_plans WHERE contract_id = 'ctr_d' AND site_id = 'site_d'`);
    expect(planRows.rows.length).toBe(1); // Reused existing plan, zero duplicates
    expect(planRows.rows[0].status).toBe("active"); // 3 of 3 required guards filled

    const ctxAfter = await (await app.request("/api/deployments/wizard/context?clientId=cl_d", { headers: auth(ADMIN_TOKEN) })).json() as any;
    expect(ctxAfter.assignedGuards).toBe(3);
    expect(ctxAfter.assignedSupervisors).toBe(1);
    expect(ctxAfter.remainingGuardVacancies).toBe(0);
  });

  it("4. Preserves existing attendance verification and daily timesheet computation on directly scheduled shifts", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const today = todayIstStr();
    const shiftRow = await pool.query(
      `SELECT id FROM shifts WHERE employee_id = 'emp_amit_d' AND shift_date = $1 LIMIT 1`,
      [today],
    );
    const shiftId = shiftRow.rows[0].id as string;

    const ci = await performAttendanceCheck("u_amit_d", "emp_amit_d", "check_in", {
      siteId: "site_d",
      latitude: 28.6279,
      longitude: 77.3649,
      accuracyMeters: 15,
      shiftId,
    });
    expect(ci.status).toBe(201);

    const co = await performAttendanceCheck("u_amit_d", "emp_amit_d", "check_out", {
      siteId: "site_d",
      latitude: 28.6279,
      longitude: 77.3649,
      accuracyMeters: 15,
      shiftId,
    });
    expect(co.status).toBe(201);

    // Pin recorded_at timestamps to exact 08:00-20:00 IST so working duration is deterministic regardless of wall-clock test hour
    await pool.query(`UPDATE attendance SET recorded_at = $1 WHERE id = $2`, [ist(today, "08:00"), ci.body.id]);
    await pool.query(`UPDATE attendance SET recorded_at = $1 WHERE id = $2`, [ist(today, "20:00"), co.body.id]);

    // Supervisor verifies today's shift attendance pair
    const verRes = await app.request(`/api/supervisor/attendance/${ci.body.id}/verify`, {
      method: "POST",
      headers: auth(SUP_TOKEN),
      body: JSON.stringify({ decision: "approved", remarks: "Verified full 12h shift" }),
    });
    expect(verRes.status).toBe(200);

    await tsSvc.syncDailyTimesheetsForScope({
      organizationId: "org_d",
      branchId: "br_d",
      dataScope: "test",
      fromDate: today,
      toDate: today,
      employeeIds: ["emp_amit_d"],
    });
    const tsRow = await pool.query(
      `SELECT scheduled_payable_minutes, regular_payable_minutes, payroll_eligible, attendance_status, verification_status, data_scope
       FROM daily_timesheets WHERE employee_id = 'emp_amit_d' AND duty_date = $1`,
      [today],
    );
    expect(tsRow.rows.length).toBe(1);
    expect(tsRow.rows[0].data_scope).toBe("test");
    expect(tsRow.rows[0].scheduled_payable_minutes).toBe(720);
    expect(tsRow.rows[0].regular_payable_minutes).toBe(720);
    expect(tsRow.rows[0].payroll_eligible).toBe(1);
    expect(tsRow.rows[0].verification_status).toBe("verified");
  });
});
