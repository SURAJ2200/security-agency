import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PG_BIN = "/usr/lib/postgresql/12/bin";
const HAS_LOCAL_PG_BIN = existsSync(`${PG_BIN}/initdb`) && existsSync(`${PG_BIN}/pg_ctl`);
const PG_PORT = 55445;
const PG_DIR = `/tmp/vitest_sc_cal_${process.pid}`;

process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = String(PG_PORT);
process.env.DB_NAME = "sentricore_cal_test";
process.env.DB_USER = "postgres";
process.env.DB_PASSWORD = "";
process.env.SENTRICORE_DB_INIT_MODE = "external";

let app: typeof import("../../app.js").app;
let pool: typeof import("../../db/index.js").pool;

const ADMIN_TOKEN = "cal-admin-token";
const SUP_TOKEN = "cal-sup-token";

function auth(token = ADMIN_TOKEN) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function sha(t: string) {
  return createHash("sha256").update(t).digest("hex");
}

function todayIstStr(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

describe("SentriCore Calendar-Based Duty Roster (Real PostgreSQL)", () => {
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
    execFileSync(`${PG_BIN}/createdb`, ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_cal_test"], {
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

    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_c', 'Cal Security');
      INSERT INTO branches (id, organization_id, name, code, city, state, status) VALUES
        ('br_c', 'org_c', 'Main Branch', 'MB', 'Noida', 'UP', 'active');

      INSERT INTO users (id, email, full_name, password_hash, role, portal_access, organization_id, branch_id, is_active, is_demo) VALUES
        ('u_adm_c', 'adm@cal.local', 'Admin Cal', 'x', 'super_admin', 'admin', 'org_c', 'br_c', 1, 0),
        ('u_sup_c', 'sup@cal.local', 'Rajesh Sup', 'x', 'field_supervisor', 'supervisor', 'org_c', 'br_c', 1, 1);

      INSERT INTO employees (id, user_id, organization_id, branch_id, employee_code, full_name, designation, phone, status, training_status, verification_status, hire_date, data_scope) VALUES
        ('emp_sup_c', 'u_sup_c', 'org_c', 'br_c', 'S-1', 'Rajesh Sharma', 'Field Supervisor', '9200000001', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_g1_c', NULL, 'org_c', 'br_c', 'G-1', 'Amit Kumar', 'Security Guard', '9200000002', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_g2_c', NULL, 'org_c', 'br_c', 'G-2', 'Deepak Verma', 'Security Guard', '9200000003', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_g3_c', NULL, 'org_c', 'br_c', 'G-3', 'Ravi Chauhan', 'Security Guard', '9200000004', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_sup_prod', NULL, 'org_c', 'br_c', 'S-2', 'Prod Supervisor', 'Field Supervisor', '9200000005', 'active', 'completed', 'verified', '2026-01-01', 'production');

      UPDATE users SET employee_id = 'emp_sup_c' WHERE id = 'u_sup_c';

      INSERT INTO clients (id, organization_id, branch_id, client_code, name, status, data_scope, is_demo) VALUES
        ('cl_c1', 'org_c', 'br_c', 'C-1', 'Alpha Corp', 'active', 'test', 1),
        ('cl_c2', 'org_c', 'br_c', 'C-2', 'Beta Logistics', 'active', 'test', 1);

      INSERT INTO client_sites (id, client_id, branch_id, name, address, city, state, status, latitude, longitude, geofence_radius_m, qr_token, required_guards, required_supervisors, data_scope) VALUES
        ('site_c1', 'cl_c1', 'br_c', 'Alpha Tower', 'Sector 1', 'Noida', 'UP', 'active', 28.62, 77.36, 200, 'qr_c1', 3, 1, 'test'),
        ('site_c2', 'cl_c2', 'br_c', 'Beta Hub', 'Sector 2', 'Noida', 'UP', 'active', 28.63, 77.37, 200, 'qr_c2', 2, 1, 'test');

      INSERT INTO contracts (id, client_id, contract_code, start_date, end_date, amount, status, approval_status, guards_count, supervisors_count, data_scope) VALUES
        ('ctr_c1', 'cl_c1', 'CTR-ALPHA', '2026-01-01', '2027-12-31', 150000, 'active', 'approved', 3, 1, 'test'),
        ('ctr_c2', 'cl_c2', 'CTR-BETA', '2026-01-01', '2027-12-31', 100000, 'active', 'approved', 2, 1, 'test');

      -- Deploy 2 guards at Alpha Tower initially with NO reporting supervisor yet, plus Ravi also deployed for replacement testing
      INSERT INTO deployments (id, organization_id, contract_id, client_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, end_date, status, pending_shift_assignment, data_scope) VALUES
        ('dep_c1', 'org_c', 'ctr_c1', 'cl_c1', 'site_c1', 'emp_g1_c', NULL, 'Security Guard', '08:00', '20:00', '2026-01-01', '2027-12-31', 'active', 0, 'test'),
        ('dep_c2', 'org_c', 'ctr_c1', 'cl_c1', 'site_c1', 'emp_g2_c', NULL, 'Security Guard', '20:00', '08:00', '2026-01-01', '2027-12-31', 'active', 0, 'test'),
        ('dep_c3', 'org_c', 'ctr_c1', 'cl_c1', 'site_c1', 'emp_g3_c', NULL, 'Security Guard', '08:00', '20:00', '2026-01-01', '2027-12-31', 'active', 1, 'test');

      INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES
        ('sess_adm_c', 'u_adm_c', '${sha(ADMIN_TOKEN)}', '2027-12-31T23:59:59.000Z'),
        ('sess_sup_c', 'u_sup_c', '${sha(SUP_TOKEN)}', '2027-12-31T23:59:59.000Z');
    `);

    const today = todayIstStr();
    const tomorrow = addDays(today, 1);

    // Insert Day Shift (08:00-20:00) + Overnight Night Shift (20:00-08:00) on today + next-day shifts for filtering check
    await pool.query(`
      INSERT INTO shifts (id, deployment_id, site_id, employee_id, supervisor_id, shift_group_id, name, shift_date, start_time, end_time, break_minutes, status, data_scope) VALUES
        ('sh_c_day', 'dep_c1', 'site_c1', 'emp_g1_c', NULL, 'grp_day', 'Day Shift', '${today}', '08:00', '20:00', 0, 'scheduled', 'test'),
        ('sh_c_night', 'dep_c2', 'site_c1', 'emp_g2_c', NULL, 'grp_night', 'Night Shift', '${today}', '20:00', '08:00', 0, 'scheduled', 'test'),
        ('sh_c_next', 'dep_c1', 'site_c1', 'emp_g1_c', NULL, 'grp_day', 'Day Shift Next', '${tomorrow}', '08:00', '20:00', 0, 'scheduled', 'test');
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

  it("1. Returns accurate client/site staffing coverage, vacancies, and aggregated monthly calendar day counts", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const today = todayIstStr();
    const month = today.slice(0, 7);

    const res = await app.request(`/api/rosters/calendar-summary?month=${month}`, { headers: auth(ADMIN_TOKEN) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.month).toBe(month);
    expect(body.totals.requiredGuards).toBe(5); // Alpha 3 + Beta 2
    expect(body.totals.assignedGuards).toBe(3); // 3 guards deployed at Alpha
    expect(body.totals.guardVacancies).toBe(2);
    expect(body.totals.requiredSupervisors).toBe(2); // Alpha 1 + Beta 1
    expect(body.totals.assignedSupervisors).toBe(0);
    expect(body.totals.supervisorVacancies).toBe(2);
    expect(body.totals.pendingShiftCount).toBe(1); // dep_c3

    const alphaSummary = body.siteSummaries.find((s: any) => s.site_id === "site_c1");
    expect(alphaSummary.assigned_guards).toBe(3);
    expect(alphaSummary.required_guards).toBe(3);
    expect(alphaSummary.guard_vacancies).toBe(0);
    expect(alphaSummary.supervisor_vacancies).toBe(1);

    const todaySummary = body.days.find((d: any) => d.date === today);
    expect(todaySummary).toBeDefined();
    expect(todaySummary.total_shifts).toBe(2);
    expect(todaySummary.day_shifts).toBe(1);
    expect(todaySummary.night_shifts).toBe(1);
    expect(todaySummary.overnight_shifts).toBe(1);

    // Client filter narrows both siteSummaries & calendar days accurately
    const betaRes = await app.request(`/api/rosters/calendar-summary?month=${month}&clientId=cl_c2`, { headers: auth(ADMIN_TOKEN) });
    expect(betaRes.status).toBe(200);
    const betaBody = (await betaRes.json()) as any;
    expect(betaBody.siteSummaries.length).toBe(1);
    expect(betaBody.siteSummaries[0].site_id).toBe("site_c2");
    expect(betaBody.days.length).toBe(0);
  });

  it("2. Filters single-date modal shifts by IST duty date, Day/Night tabs, and tracks overnight midnight crossing", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const today = todayIstStr();
    const tomorrow = addDays(today, 1);

    const allRes = await app.request(`/api/rosters/shifts?date=${today}&pageSize=100`, { headers: auth(ADMIN_TOKEN) });
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as any;
    expect(allBody.shifts.length).toBe(2);

    const dayShift = allBody.shifts.find((s: any) => s.id === "sh_c_day");
    const nightShift = allBody.shifts.find((s: any) => s.id === "sh_c_night");
    expect(dayShift.is_overnight).toBe(false);
    expect(dayShift.is_night_shift).toBe(false);
    expect(dayShift.ends_on_date).toBe(today);
    expect(dayShift.duty_status).toBeTruthy();

    expect(nightShift.is_overnight).toBe(true);
    expect(nightShift.is_night_shift).toBe(true);
    expect(nightShift.ends_on_date).toBe(tomorrow); // Overnight duty attributed to today, ending tomorrow morning

    // Server-side Day Shift / Night Shift filtering
    const dayOnlyRes = await app.request(`/api/rosters/shifts?date=${today}&shiftType=day`, { headers: auth(ADMIN_TOKEN) });
    expect(((await dayOnlyRes.json()) as any).shifts.map((s: any) => s.id)).toEqual(["sh_c_day"]);

    const nightOnlyRes = await app.request(`/api/rosters/shifts?date=${today}&shiftType=night`, { headers: auth(ADMIN_TOKEN) });
    expect(((await nightOnlyRes.json()) as any).shifts.map((s: any) => s.id)).toEqual(["sh_c_night"]);

    // Tomorrow shows 1 scheduled shift (sh_c_next) plus incomingOvernightCount = 1 from today's 20:00-08:00 shift
    if (tomorrow.slice(0, 7) === today.slice(0, 7)) {
      const tomRes = await app.request(`/api/rosters/shifts?date=${tomorrow}&pageSize=100`, { headers: auth(ADMIN_TOKEN) });
      const tomBody = (await tomRes.json()) as any;
      expect(tomBody.shifts.map((s: any) => s.id)).toEqual(["sh_c_next"]);
      expect(tomBody.incomingOvernightCount).toBe(1);
    }
  });

  it("3. Supports Assign Supervisor, Edit Shift, and Replace Guard inside Selected Date view while retaining validations and scope isolation", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const today = todayIstStr();
    const month = today.slice(0, 7);

    // Reject cross-scope production supervisor on test site shift
    const crossScopeRes = await app.request("/api/rosters/shifts/sh_c_night/assign-supervisor", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ supervisorId: "emp_sup_prod" }),
    });
    expect(crossScopeRes.status).toBe(409);

    // Assign Rajesh Sharma (test scope) as Reporting Supervisor on Night Shift inside selected date view
    const supAssignRes = await app.request("/api/rosters/shifts/sh_c_night/assign-supervisor", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ supervisorId: "emp_sup_c", applyToDeploymentShifts: true }),
    });
    expect(supAssignRes.status).toBe(200);
    const supAssignBody = (await supAssignRes.json()) as any;
    expect(supAssignBody.supervisorName).toBe("Rajesh Sharma");

    // Verify Supervisor My Guards & Calendar Summary coverage counts updated, with 0 personal duty shifts created for Rajesh
    const calAfter = (await (await app.request(`/api/rosters/calendar-summary?month=${month}`, { headers: auth(ADMIN_TOKEN) })).json()) as any;
    const alphaAfter = calAfter.siteSummaries.find((s: any) => s.site_id === "site_c1");
    expect(alphaAfter.assigned_supervisors).toBe(1);
    expect(alphaAfter.supervisor_vacancies).toBe(0);
    expect(calAfter.totals.assignedSupervisors).toBe(1);
    expect(calAfter.totals.supervisorVacancies).toBe(1);

    const supWorkforce = (await (await app.request("/api/supervisor/workforce?siteId=site_c1", { headers: auth(SUP_TOKEN) })).json()) as any;
    expect(supWorkforce.workforce.some((w: any) => w.id === "emp_g2_c")).toBe(true);
    const supOwnShifts = await pool.query(`SELECT COUNT(*)::int as c FROM shifts WHERE employee_id = 'emp_sup_c'`);
    expect(supOwnShifts.rows[0].c).toBe(0);

    // Edit Day Shift timing inside Selected Date view (also reject overlap if edited to 19:00-02:00 against same guard? Check valid edit 07:00-19:00)
    const editRes = await app.request("/api/rosters/shifts/sh_c_day", {
      method: "PATCH",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ name: "Adjusted Day Shift", startTime: "07:00", endTime: "19:00", breakMinutes: 30 }),
    });
    expect(editRes.status).toBe(200);

    // Replace Guard on sh_c_day with Ravi Chauhan (emp_g3_c, actively deployed at site_c1)
    const repRes = await app.request("/api/rosters/shifts/sh_c_day/replace-guard", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ employeeId: "emp_g3_c" }),
    });
    expect(repRes.status).toBe(200);

    const updatedDateView = (await (await app.request(`/api/rosters/shifts?date=${today}`, { headers: auth(ADMIN_TOKEN) })).json()) as any;
    const updatedDay = updatedDateView.shifts.find((s: any) => s.id === "sh_c_day");
    const updatedNight = updatedDateView.shifts.find((s: any) => s.id === "sh_c_night");
    expect(updatedDay.employee_id).toBe("emp_g3_c");
    expect(updatedDay.start_time).toBe("07:00");
    expect(updatedDay.end_time).toBe("19:00");
    expect(updatedNight.supervisor_id).toBe("emp_sup_c");
    expect(updatedNight.supervisor_name).toBe("Rajesh Sharma");
  });
});
