import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const windows = process.platform === "win32";
const PG_BIN = process.env.PG_BIN || (windows ? "C:/Program Files/PostgreSQL/17/bin" : "/usr/lib/postgresql/12/bin");
const pgTool = (name: string) => resolve(PG_BIN, name + (windows ? ".exe" : ""));
const HAS_LOCAL_PG_BIN = ["initdb", "pg_ctl", "createdb"].every(name => existsSync(pgTool(name)));
const PG_PORT = 55444;
let PG_DIR: string;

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

describe.skipIf(!HAS_LOCAL_PG_BIN)("SentriCore Direct Shift Assignment Workflow (Real PostgreSQL)", () => {
  beforeAll(async () => {
    PG_DIR = mkdtempSync(resolve(tmpdir(), "vitest_sc_direct_"));
    execFileSync(pgTool("initdb"), ["-D", `${PG_DIR}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"], {
      stdio: "ignore",
    });
    execFileSync(
      pgTool("pg_ctl"),
      ["-D", `${PG_DIR}/data`, "-l", `${PG_DIR}/logfile`, "-o", `-p ${PG_PORT} -h 127.0.0.1${windows ? "" : " -k " + PG_DIR}`, "start"],
      { stdio: "ignore" },
    );
    execFileSync(pgTool("createdb"), ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_direct_test"], {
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

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T00:30:00+05:30"));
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
        ('emp_fifth_d', NULL, 'org_d', 'br_d', 'G-6', 'Fifth Guard', 'Security Guard', '9100000007', 'active', 'completed', 'verified', '2026-01-01', 'test'),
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
    vi.useRealTimers();
    if (pool) await pool.end().catch(() => {});
    if (PG_DIR && existsSync(`${PG_DIR}/data`)) {
      try {
        execFileSync(pgTool("pg_ctl"), ["-D", `${PG_DIR}/data`, "-m", "immediate", "stop"], { stdio: "ignore" });
      } catch {
        // ignore
      }
      rmSync(PG_DIR, { recursive: true, force: true });
    }
  });

  it("1. Rolls back entire transaction atomically on vacancy limit or overlap failure (no partial plan, deployment, or shift)", async () => {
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
    expect(eligBody.employees).toContainEqual(expect.objectContaining({ id: "emp_sup_d", is_supervisor: true }));
    expect(ids).not.toContain("emp_prod_d");

    // Step C: Submit unified form directly from Add Shift with duplicate employee in array + Day & Overnight shifts under Rajesh Sharma
    const idemKey = "direct-assign-aarohan-1";
    const payload = {
      contractId: "ctr_d",
      siteId: "site_d",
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
          reportingSupervisorId: "emp_sup_d",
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
          reportingSupervisorId: "emp_sup_d",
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
    expect((await pool.query("SELECT id FROM supervisor_site_assignments WHERE site_id = 'site_d'")).rowCount).toBe(1);
    expect((await pool.query(`SELECT sh.id FROM shifts sh JOIN deployments d ON d.id = sh.deployment_id
      WHERE sh.site_id = 'site_d' AND sh.supervisor_id = 'emp_sup_d' AND d.supervisor_id = sh.supervisor_id`)).rowCount).toBe(4);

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
            supervisorIds: ["emp_sup_d"],
          },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.reusedDeploymentCount).toBe(2); // Amit + Rajesh reused cleanly
    expect(body.createdDeploymentCount).toBe(1); // Ravi newly added

    const duties = await pool.query(
      `SELECT sh.employee_id, sh.supervisor_id, sh.management_mode, d.employee_id AS deployed
       FROM shifts sh JOIN deployments d ON d.id = sh.deployment_id
       WHERE sh.site_id = 'site_d' AND sh.shift_date = $1 ORDER BY sh.employee_id`,
      [futureDay],
    );
    expect(duties.rows).toEqual([
      ...["emp_amit_d", "emp_ravi_d"].map(employee_id => ({
        employee_id, deployed: employee_id, supervisor_id: "emp_sup_d", management_mode: "supervisor",
      })),
      { employee_id: "emp_sup_d", deployed: "emp_sup_d", supervisor_id: null, management_mode: "admin_managed" },
    ]);

    const planRows = await pool.query(`SELECT id, status FROM deployment_plans WHERE contract_id = 'ctr_d' AND site_id = 'site_d'`);
    expect(planRows.rows.length).toBe(1); // Reused existing plan, zero duplicates
    expect(planRows.rows[0].status).toBe("active"); // 3 of 3 required guards filled

    const ctxAfter = await (await app.request("/api/deployments/wizard/context?clientId=cl_d", { headers: auth(ADMIN_TOKEN) })).json() as any;
    expect(ctxAfter.assignedGuards).toBe(3);
    expect(ctxAfter.assignedSupervisors).toBe(1);
    expect(ctxAfter.remainingGuardVacancies).toBe(0);
  });

  it("4. Preserves existing attendance verification and daily timesheet computation on directly scheduled shifts", async () => {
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

    vi.setSystemTime(new Date("2026-12-23T00:31:00+05:30"));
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

  it("inherits one supervisor across three day and two night guards, preserving overlap and edit rules", async () => {
    const date = addDays(todayIstStr(), 5);
    await pool.query("UPDATE contracts SET guards_count = 5 WHERE id = 'ctr_d'");
    const wizard = await app.request("/api/deployments/wizard/assign", {
      method: "POST", headers: auth(), body: JSON.stringify({
        contractId: "ctr_d", siteId: "site_d", guardIds: ["emp_fifth_d"], withSupervisor: true,
        assignmentMode: "later", startDate: date, endDate: date,
      }),
    });
    const pending = await wizard.json() as any;
    expect(wizard.status, JSON.stringify(pending)).toBe(201);
    expect(pending.pendingEmployeeIds).toEqual(["emp_fifth_d"]);
    expect((await pool.query("SELECT supervisor_id FROM deployments WHERE employee_id = 'emp_fifth_d'")).rows[0].supervisor_id).toBe("emp_sup_d");
    const group = (employeeIds: string[], startTime: string, endTime: string) => ({
      name: startTime, employeeIds, startTime, endTime, effectiveStart: date, effectiveEnd: date, recurring: false,
    });
    const day = group(["emp_amit_d", "emp_ravi_d", "emp_sandeep_d"], "08:00", "20:00");
    const night = group(["emp_deepak_d", "emp_fifth_d"], "20:00", "08:00");
    const save = (groups: typeof day[]) => app.request("/api/rosters/bulk-shifts", {
      method: "POST", headers: auth(), body: JSON.stringify({ contractId: "ctr_d", siteId: "site_d", groups }),
    });
    const res = await save([day, night]);
    const body = await res.json() as any;
    expect(res.status, JSON.stringify(body)).toBe(201);
    expect(body.reportingSupervisorId).toBe("emp_sup_d");
    expect(body.shiftIds).toHaveLength(5);
    const rows = (await pool.query(`SELECT sh.id, sh.employee_id, sh.supervisor_id, d.supervisor_id AS manager
      FROM shifts sh JOIN deployments d ON d.id = sh.deployment_id WHERE sh.shift_date = $1`, [date])).rows;
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row.employee_id).not.toBe("emp_sup_d");
      expect(row.supervisor_id).toBe("emp_sup_d");
      expect(row.manager).toBe("emp_sup_d");
    }
    expect((await pool.query("SELECT id FROM deployments WHERE employee_id = 'emp_sup_d'")).rowCount).toBe(1);
    expect((await save([group(["emp_amit_d"], "09:00", "12:00")])).status).toBe(409);
    const edit = await app.request("/api/rosters/shifts/" + rows[0].id, {
      method: "PATCH", headers: auth(), body: JSON.stringify({ name: "Edited guard shift" }),
    });
    expect(edit.status).toBe(200);
    expect((await pool.query("SELECT supervisor_id FROM shifts WHERE id=$1", [rows[0].id])).rows[0].supervisor_id).toBe("emp_sup_d");
    const context = await (await app.request("/api/deployments/wizard/context?clientId=cl_d", { headers: auth() })).json() as any;
    expect(context.assignedSupervisors).toBe(1);
    expect(context.siteSupervisor.id).toBe("emp_sup_d");
    const release = await app.request("/api/rosters/shifts/" + rows[0].id + "/assign-supervisor", {
      method: "POST", headers: auth(), body: JSON.stringify({ mode: "admin_managed", applyToDeploymentShifts: false }),
    });
    expect(release.status).toBe(200);
    const edited = await pool.query(`SELECT sh.supervisor_id, sh.management_mode, d.supervisor_id AS manager
      FROM shifts sh JOIN deployments d ON d.id = sh.deployment_id WHERE sh.id = $1`, [rows[0].id]);
    expect(edited.rows[0]).toMatchObject({ supervisor_id: null, management_mode: "admin_managed", manager: "emp_sup_d" });
    const portal = await app.request("/api/supervisor/shifts?siteId=site_d&from=" + date + "&to=" + date, { headers: auth(SUP_TOKEN) });
    expect(portal.status).toBe(200);
    const visible = (await portal.json() as any).shifts.map((sh: any) => sh.id);
    expect(visible).toHaveLength(4);
    expect(visible).not.toContain(rows[0].id);
    expect(visible).toContain(rows[1].id);
    for (const route of ["rosters/eligible-employees", "deployments/wizard/eligible"]) {
      const list = await app.request("/api/" + route + "?contractId=ctr_d&siteId=site_d&type=supervisor", { headers: auth() });
      expect((await list.json() as any).employees).toContainEqual(
        expect.objectContaining({ id: "emp_sup_d", already_assigned: true }),
      );
    }
  });

  it("pays only the supervisor's personal duty and prevents self approval", async () => {
    const date = todayIstStr();
    const res = await app.request("/api/deployments/wizard/assign", {
      method: "POST", headers: auth(), body: JSON.stringify({
        contractId: "ctr_d", siteId: "site_d", supervisorIds: ["emp_sup_d"], startDate: date, endDate: date,
        groups: [{ name: "Personal duty", supervisorIds: ["emp_sup_d"], employeeIds: [],
          effectiveStart: date, effectiveEnd: date, startTime: "09:00", endTime: "17:00", recurring: false }],
      }),
    });
    const body = await res.json() as any;
    expect(res.status, JSON.stringify(body)).toBe(201);
    expect(body.shiftIds).toHaveLength(1);
    const overlap = await app.request("/api/rosters/bulk-shifts", {
      method: "POST", headers: auth(), body: JSON.stringify({
        contractId: "ctr_d", siteId: "site_d",
        groups: [{ name: "Conflicting personal duty", supervisorIds: ["emp_sup_d"], employeeIds: [],
          effectiveStart: date, effectiveEnd: date, startTime: "10:00", endTime: "12:00", recurring: false }],
      }),
    });
    expect(overlap.status).toBe(409);
    const counts = await pool.query(`SELECT
      (SELECT COUNT(*)::int FROM deployments WHERE employee_id = 'emp_sup_d') AS deployments,
      (SELECT COUNT(*)::int FROM shifts WHERE employee_id = 'emp_sup_d' AND shift_date = $1) AS duties,
      (SELECT COUNT(*)::int FROM attendance WHERE employee_id = 'emp_sup_d') AS punches`, [date]);
    expect(counts.rows[0]).toEqual({ deployments: 1, duties: 1, punches: 0 });
    const punch = { siteId: "site_d", latitude: 28.6279, longitude: 77.3649, accuracyMeters: 15, shiftId: body.shiftIds[0] };
    const ci = await performAttendanceCheck("u_sup_d", "emp_sup_d", "check_in", punch);
    expect(ci.status, JSON.stringify(ci.body)).toBe(201);
    vi.setSystemTime(new Date("2026-12-23T00:32:00+05:30"));
    const co = await performAttendanceCheck("u_sup_d", "emp_sup_d", "check_out", punch);
    expect(co.status).toBe(201);
    await pool.query("UPDATE attendance SET recorded_at = $1 WHERE id = $2", [ist(date, "09:00"), ci.body.id]);
    await pool.query("UPDATE attendance SET recorded_at = $1 WHERE id = $2", [ist(date, "17:00"), co.body.id]);
    const verify = (token: string) => app.request("/api/supervisor/attendance/" + ci.body.id + "/verify", {
      method: "POST", headers: auth(token), body: JSON.stringify({ decision: "approved", remarks: "Personal duty verified" }),
    });
    expect((await verify(SUP_TOKEN)).status).toBe(403);
    const approved = await verify(ADMIN_TOKEN);
    expect(approved.status, await approved.text()).toBe(200);
  });

  let recurringId = "";
  const range = { effectiveStart: "2026-12-23", effectiveEnd: "2026-12-31", startTime: "07:00",
    endTime: "15:00", workingDays: [0, 1, 2, 3, 4, 5, 6] };
  function editGroup(id: string, patch = {}, token = ADMIN_TOKEN) {
    return app.request("/api/rosters/shift-groups/" + id, {
      method: "PATCH", headers: auth(token), body: JSON.stringify({ ...range, ...patch }),
    });
  }

  it("edits 23–31 Dec inclusive, keeps both guards and supervisor, and rolls back conflicts", async () => {
    await pool.query(`UPDATE contracts SET guards_count = 2 WHERE id = 'ctr_vac';
      INSERT INTO employees (id, organization_id, branch_id, employee_code, full_name, designation, phone,
        status, training_status, verification_status, hire_date, data_scope)
      VALUES ('edit_a','org_d','br_d','E1','Guard One','Security Guard','9200000001','active','completed','verified','2026-01-01','test'),
             ('edit_b','org_d','br_d','E2','Guard Two','Security Guard','9200000002','active','completed','verified','2026-01-01','test')`);
    const create = await app.request("/api/rosters/bulk-shifts", {
      method: "POST", headers: auth(), body: JSON.stringify({
        contractId: "ctr_vac", siteId: "site_vac", groups: [
          { ...range, effectiveEnd: "2026-12-26", name: "Gate", employeeIds: ["edit_a","edit_b"],
            reportingSupervisorId: "emp_sup_d", recurring: true },
          { effectiveStart: "2026-12-30", recurring: false, startTime: "18:00", endTime: "22:00", employeeIds: ["edit_a"] },
        ],
      }),
    });
    const created = await create.json() as any;
    expect(create.status, JSON.stringify(created)).toBe(201);
    recurringId = created.shiftGroupIds[0];
    const rows = async () => (await pool.query(`SELECT id, shift_date, employee_id, supervisor_id, start_time, end_time
      FROM shifts WHERE shift_group_id=$1 AND status='scheduled' ORDER BY shift_date, employee_id`, [recurringId])).rows;
    expect((await editGroup(recurringId, {}, SUP_TOKEN)).status).toBe(403);
    expect((await editGroup(recurringId, { workingDays: [] })).status).toBe(400);
    const result = await editGroup(recurringId, { startTime: "08:00", endTime: "16:00" });
    expect(result.status, await result.text()).toBe(200);
    const expanded = await rows();
    expect(expanded).toHaveLength(18);
    expect(new Set(expanded.map(r => r.employee_id + r.shift_date)).size).toBe(18);
    expect(expanded[0].shift_date).toBe("2026-12-23");
    expect(expanded[17].shift_date).toBe("2026-12-31");
    expect(expanded.every(r => r.supervisor_id === "emp_sup_d" && r.start_time === "08:00" && r.end_time === "16:00")).toBe(true);
    expect((await editGroup(recurringId, { startTime: "15:00", endTime: "21:00" })).status).toBe(409);
    expect(await rows()).toEqual(expanded);
    const reduced = { effectiveStart: "2026-12-24", effectiveEnd: "2026-12-30", workingDays: [1,2,3,4,5] };
    expect((await editGroup(recurringId, reduced)).status).toBe(200);
    const weekdays = await rows();
    expect(weekdays).toHaveLength(10);
    expect(weekdays.some(r => ["2026-12-26","2026-12-27"].includes(r.shift_date))).toBe(false);
    expect((await editGroup(recurringId, reduced)).status).toBe(200);
    expect(await rows()).toEqual(weekdays);
    expect((await editGroup(recurringId)).status).toBe(200);
    expect((await rows()).map(r => r.id)).toEqual(expanded.map(r => r.id));
    const verified = (await pool.query("SELECT shift_group_id FROM shifts WHERE employee_id='emp_amit_d' AND shift_date='2026-12-23'")).rows[0];
    expect((await editGroup(verified.shift_group_id)).status).toBe(409);
  });

  it("finalizes attendance and generates only one payslip per employee on retry", async () => {
    const scope = { organizationId: "org_d", branchId: "br_d", dataScope: "test" as const,
      periodMonth: todayIstStr().slice(0, 7), actorUserId: "u_adm_d" };
    const final = await paySvc.finalizeAttendancePeriodForScope({ ...scope, now: new Date(addDays(todayIstStr(), 40)) });
    expect(final.ok, JSON.stringify(final)).toBe(true);
    const draft = () => paySvc.generateDraftPayrollRunForScope({ ...scope, generationSource: "manual" });
    const run = await draft();
    if (!run.ok) throw Error(run.error);
    const locked = await editGroup(recurringId, { endTime: "13:00" });
    expect(locked.status).toBe(409);
    expect((await pool.query("SELECT COUNT(*)::int AS n FROM shifts WHERE shift_group_id=$1 AND end_time='15:00'", [recurringId])).rows[0].n).toBe(18);
    expect(await draft()).toMatchObject({ ok: true, runId: run.runId, alreadyExisted: true });
    const slips = (await pool.query("SELECT employee_id, gross FROM payslips WHERE payroll_run_id = $1", [run.runId])).rows;
    expect(new Set(slips.map(s => s.employee_id)).size).toBe(slips.length);
    expect(Number(slips.find(s => s.employee_id === "emp_amit_d")?.gross)).toBeGreaterThan(0);
    const minutes = await pool.query(`SELECT SUM(regular_payable_minutes)::int AS total FROM daily_timesheets
      WHERE employee_id = 'emp_sup_d' AND payroll_eligible = 1`);
    expect(minutes.rows[0].total).toBe(480);
    expect(Number(slips.find(s => s.employee_id === "emp_sup_d")?.gross)).toBe(1000);
  });
});
