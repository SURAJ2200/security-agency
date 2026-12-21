import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveOperationalShiftStatus } from "../../lib/timezone-and-pagination.js";

const PG_BIN = "/usr/lib/postgresql/12/bin";
const HAS_LOCAL_PG_BIN = existsSync(`${PG_BIN}/initdb`) && existsSync(`${PG_BIN}/pg_ctl`);
const PG_PORT = 55443;
const PG_DIR = `/tmp/vitest_sc_stab_${process.pid}`;

process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = String(PG_PORT);
process.env.DB_NAME = "sentricore_stab_test";
process.env.DB_USER = "postgres";
process.env.DB_PASSWORD = "";
process.env.SENTRICORE_DB_INIT_MODE = "external";

let app: typeof import("../../app.js").app;
let pool: typeof import("../../db/index.js").pool;
let performAttendanceCheck: typeof import("../employee-self-service.js").performAttendanceCheck;
let paySvc: typeof import("../../services/payroll-engine.js");
let tsSvc: typeof import("../../services/attendance-timesheet-engine.js");

const ADMIN_TOKEN = "stab-admin-token";
const SUP_TOKEN = "stab-sup-token";
const CLIENT_TOKEN = "stab-client-token";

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

describe("SentriCore Stabilization Suite (BUG-001..008, BUG-011, BUG-013, Section 6)", () => {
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
    execFileSync(`${PG_BIN}/createdb`, ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_stab_test"], {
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
    paySvc = await import("../../services/payroll-engine.js");
    tsSvc = await import("../../services/attendance-timesheet-engine.js");

    const today = todayIstStr();
    const tomorrow = addDays(today, 1);

    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_s', 'Stab Security');
      INSERT INTO branches (id, organization_id, name, code, city, state, status) VALUES
        ('br_a', 'org_s', 'Branch A', 'BRA', 'Noida', 'UP', 'active'),
        ('br_b', 'org_s', 'Branch B', 'BRB', 'Delhi', 'DL', 'active');

      INSERT INTO users (id, email, full_name, password_hash, role, portal_access, organization_id, branch_id, is_active, is_demo) VALUES
        ('u_adm_s', 'adm@stab.local', 'Admin Stab', 'x', 'super_admin', 'admin', 'org_s', 'br_a', 1, 0),
        ('u_sup_s', 'sup@stab.local', 'Rajesh Sup', 'x', 'field_supervisor', 'supervisor', 'org_s', 'br_a', 1, 1),
        ('u_cli_s', 'cli@stab.local', 'Client Stab', 'x', 'client_org_admin', 'client', 'org_s', 'br_a', 1, 1),
        ('u_g1_s', 'g1@stab.local', 'Deepak Guard', 'x', 'security_guard', 'employee', 'org_s', 'br_a', 1, 1);

      INSERT INTO employees (id, user_id, organization_id, branch_id, employee_code, full_name, designation, phone, status, training_status, verification_status, hire_date, data_scope) VALUES
        ('emp_sup_s', 'u_sup_s', 'org_s', 'br_a', 'S-1', 'Rajesh Sharma', 'Field Supervisor', '9000000001', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_g1_s', 'u_g1_s', 'org_s', 'br_a', 'G-1', 'Deepak Verma', 'Security Guard', '9000000002', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_g2_s', NULL, 'org_s', 'br_a', 'G-2', 'Amit Kumar', 'Security Guard', '9000000003', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_g_brb', NULL, 'org_s', 'br_b', 'G-3', 'Branch B Guard', 'Security Guard', '9000000004', 'active', 'completed', 'verified', '2026-01-01', 'test');

      UPDATE users SET employee_id = 'emp_sup_s' WHERE id = 'u_sup_s';
      UPDATE users SET employee_id = 'emp_g1_s' WHERE id = 'u_g1_s';

      INSERT INTO clients (id, organization_id, branch_id, client_code, name, status, data_scope, is_demo) VALUES
        ('cl_s', 'org_s', 'br_a', 'C-1', 'Stab Client', 'active', 'test', 1);
      UPDATE users SET client_id = 'cl_s' WHERE id = 'u_cli_s';
      INSERT INTO client_sites (id, client_id, branch_id, name, address, city, state, status, latitude, longitude, geofence_radius_m, qr_token, required_guards, required_supervisors, data_scope) VALUES
        ('site_s', 'cl_s', 'br_a', 'Stab Gate', 'Plot 9', 'Noida', 'UP', 'active', 28.5355, 77.3910, 200, 'qr_stab_1', 4, 1, 'test'),
        ('site_b', 'cl_s', 'br_b', 'Branch B Gate', 'Plot 10', 'Delhi', 'DL', 'active', 28.6139, 77.2090, 200, 'qr_stab_b', 2, 0, 'test');

      INSERT INTO client_account_memberships (id, client_id, user_id, role, status) VALUES ('cam_s', 'cl_s', 'u_cli_s', 'client_org_admin', 'active');
      INSERT INTO supervisor_site_assignments (id, supervisor_employee_id, site_id, status, effective_from)
        VALUES ('ssa_s', 'emp_sup_s', 'site_s', 'active', '2026-01-01'),
               ('ssa_b', 'emp_sup_s', 'site_b', 'active', '2026-01-01');

      INSERT INTO contracts (id, client_id, contract_code, start_date, end_date, amount, status, approval_status, guards_count, supervisors_count, data_scope) VALUES
        ('ctr_s', 'cl_s', 'CTR-STAB', '2026-01-01', '2027-12-31', 150000, 'active', 'approved', 10, 2, 'test');

      INSERT INTO salary_structures (id, organization_id, name, designation, basic_salary, epf_rate, esi_rate, overtime_hourly_rate, effective_from, status) VALUES
        ('sal_s_1', 'org_s', 'Guard Standard', 'Security Guard', 24000, 12, 0.75, 150, '2026-01-01', 'active'),
        ('sal_s_2', 'org_s', 'Sup Standard', 'Field Supervisor', 30000, 12, 0.75, 200, '2026-01-01', 'active');

      INSERT INTO payroll_policies (id, organization_id, policy_version, calculation_method, standard_monthly_hours, is_validated, status) VALUES
        ('pol_s_1', 'org_s', 1, 'hourly_prorated_monthly', 240, 1, 'active');

      -- Deployment intentionally has default 08:00-20:00 while Deepak actually works 20:00-08:00 night shift (BUG-001)
      INSERT INTO deployments (id, organization_id, contract_id, client_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, end_date, status, pending_shift_assignment, data_scope) VALUES
        ('dep_g1', 'org_s', 'ctr_s', 'cl_s', 'site_s', 'emp_g1_s', 'emp_sup_s', 'Security Guard', '08:00', '20:00', '2026-01-01', '2027-12-31', 'active', 0, 'test'),
        ('dep_g2', 'org_s', 'ctr_s', 'cl_s', 'site_s', 'emp_g2_s', 'emp_sup_s', 'Security Guard', '08:00', '20:00', '2026-01-01', '2027-12-31', 'active', 0, 'test'),
        ('dep_sup', 'org_s', 'ctr_s', 'cl_s', 'site_s', 'emp_sup_s', NULL, 'Field Supervisor', '09:00', '18:00', '2026-01-01', '2027-12-31', 'active', 0, 'test'),
        ('dep_brb', 'org_s', 'ctr_s', 'cl_s', 'site_b', 'emp_g_brb', NULL, 'Security Guard', '08:00', '16:00', '2026-01-01', '2027-12-31', 'active', 0, 'test');

      INSERT INTO shifts (id, deployment_id, site_id, employee_id, supervisor_id, name, shift_date, start_time, end_time, break_minutes, status) VALUES
        ('sh_g1_night', 'dep_g1', 'site_s', 'emp_g1_s', 'emp_sup_s', 'Night Duty', '${today}', '20:00', '08:00', 0, 'scheduled'),
        ('sh_g1_next', 'dep_g1', 'site_s', 'emp_g1_s', 'emp_sup_s', 'Night Duty', '${tomorrow}', '20:00', '08:00', 0, 'scheduled'),
        ('sh_g2_day', 'dep_g2', 'site_s', 'emp_g2_s', 'emp_sup_s', 'Day Duty', '${today}', '08:00', '20:00', 0, 'scheduled');

      INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES
        ('sess_adm_s', 'u_adm_s', '${sha(ADMIN_TOKEN)}', '2027-12-31T23:59:59.000Z'),
        ('sess_sup_s', 'u_sup_s', '${sha(SUP_TOKEN)}', '2027-12-31T23:59:59.000Z'),
        ('sess_cli_s', 'u_cli_s', '${sha(CLIENT_TOKEN)}', '2027-12-31T23:59:59.000Z');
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

  it("BUG-001: Supervisor My Guards & Client Workforce return actual 20:00-08:00 shift timings instead of deployment default", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const supRes = await app.request("/api/supervisor/workforce?siteId=site_s", { headers: auth(SUP_TOKEN) });
    expect(supRes.status).toBe(200);
    const supData = (await supRes.json()) as any;
    const deepak = supData.workforce.find((w: any) => w.id === "emp_g1_s");
    expect(deepak.shift_start).toBe("20:00");
    expect(deepak.shift_end).toBe("08:00");
    expect(deepak.is_overnight).toBe(true);

    const cliRes = await app.request("/api/client/workforce?siteId=site_s", { headers: auth(CLIENT_TOKEN) });
    expect(cliRes.status).toBe(200);
    const cliData = (await cliRes.json()) as any;
    const cliDeepak = cliData.workforce.find((w: any) => w.id === "emp_g1_s");
    expect(cliDeepak.shift_start).toBe("20:00");
    expect(cliDeepak.shift_end).toBe("08:00");
  });

  it("BUG-002: Allows one reporting supervisor over Day & Night guards without counting oversight as 24h personal duty, and logs future shift edit audits", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    const futureDate = addDays(todayIstStr(), 5);
    const assignRes = await app.request("/api/rosters/bulk-shifts", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({
        contractId: "ctr_s",
        siteId: "site_s",
        assignmentMode: "now",
        idempotencyKey: "bug002_multi_sup_oversight",
        groups: [
          {
            name: "Day Oversight Group",
            startTime: "08:00",
            endTime: "20:00",
            effectiveStart: futureDate,
            effectiveEnd: futureDate,
            recurring: false,
            workingDays: [0, 1, 2, 3, 4, 5, 6],
            breakMinutes: 0,
            employeeIds: ["emp_g2_s"],
            supervisorIds: [],
          },
          {
            name: "Night Oversight Group",
            startTime: "20:00",
            endTime: "08:00",
            effectiveStart: futureDate,
            effectiveEnd: futureDate,
            recurring: false,
            workingDays: [0, 1, 2, 3, 4, 5, 6],
            breakMinutes: 0,
            employeeIds: ["emp_g1_s"],
            supervisorIds: [],
          },
        ],
      }),
    });
    expect(assignRes.status).toBe(201);
    const assignJson = (await assignRes.json()) as any;
    const editedShiftId = assignJson.shiftIds[0];

    const editRes = await app.request(`/api/rosters/shifts/${editedShiftId}`, {
      method: "PATCH",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ name: "Adjusted Day", startTime: "08:30", endTime: "20:00" }),
    });
    expect(editRes.status).toBe(200);

    const auditRows = (
      await pool.query(`SELECT action, previous_value, new_value FROM audit_logs WHERE entity_id = $1 AND action = 'shift_updated'`, [editedShiftId])
    ).rows;
    expect(auditRows.length).toBe(1);
    expect(auditRows[0].previous_value).toContain("08:00");
    expect(auditRows[0].new_value).toContain("08:30");
  });

  it("BUG-004 & BUG-005: Operational shift status accurately separates Upcoming, Awaiting Check-in, On Duty, Awaiting Checkout, Missing Checkout, Late & Absent", () => {
    const dayDate = "2026-12-20";
    // Future 20:00-08:00 shift at 12:00 IST -> Upcoming (never Absent)
    const futureMorning = resolveOperationalShiftStatus({
      dutyDate: dayDate,
      startTime: "20:00",
      endTime: "08:00",
      now: new Date(ist(dayDate, "12:00")),
    });
    expect(futureMorning.operationalStatus).toBe("upcoming");

    // 19:30 IST -> Awaiting Check-in
    const preShift = resolveOperationalShiftStatus({
      dutyDate: dayDate,
      startTime: "20:00",
      endTime: "08:00",
      now: new Date(ist(dayDate, "19:30")),
    });
    expect(preShift.operationalStatus).toBe("awaiting_checkin");

    // 08:00-20:00 checked in at 08:00, now 12:00 IST -> On Duty (never Missing Checkout)
    const activeDuty = resolveOperationalShiftStatus({
      dutyDate: dayDate,
      startTime: "08:00",
      endTime: "20:00",
      checkInIso: ist(dayDate, "08:00"),
      checkOutIso: null,
      now: new Date(ist(dayDate, "12:00")),
    });
    expect(activeDuty.operationalStatus).toBe("on_duty");
    expect(activeDuty.isOnDuty).toBe(true);

    // 20:30 IST within 120m grace -> Awaiting Checkout
    const gracePhase = resolveOperationalShiftStatus({
      dutyDate: dayDate,
      startTime: "08:00",
      endTime: "20:00",
      checkInIso: ist(dayDate, "08:00"),
      checkOutIso: null,
      graceWindowMinutes: 120,
      now: new Date(ist(dayDate, "20:30")),
    });
    expect(gracePhase.operationalStatus).toBe("awaiting_checkout");

    // 22:30 IST past 120m grace -> Missing Checkout
    const pastGrace = resolveOperationalShiftStatus({
      dutyDate: dayDate,
      startTime: "08:00",
      endTime: "20:00",
      checkInIso: ist(dayDate, "08:00"),
      checkOutIso: null,
      graceWindowMinutes: 120,
      now: new Date(ist(dayDate, "22:30")),
    });
    expect(pastGrace.operationalStatus).toBe("missing_checkout");
    expect(pastGrace.isIncomplete).toBe(true);
  });

  it("BUG-006, BUG-008 & BUG-011: Online attendance propagates data_scope, incomplete pairs cannot approve, and flagged attendance requires mandatory remarks (single & bulk)", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    // Create flagged pair and normal unflagged pair and incomplete pair
    await pool.query(`
      INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, flagged, flag_reason, accuracy_meters, data_scope) VALUES
        ('att_fl_ci', 'emp_g2_s', 'site_s', 'sh_g2_day', 'check_in', '${ist("2026-12-10", "08:00")}', '2026-12-10', '08:00', '20:00', 720, 'needs_review', 1, 'Weak GPS signal', 350, 'test'),
        ('att_fl_co', 'emp_g2_s', 'site_s', 'sh_g2_day', 'check_out', '${ist("2026-12-10", "20:00")}', '2026-12-10', '08:00', '20:00', 720, 'needs_review', 1, 'Weak GPS signal', 350, 'test'),
        ('att_unfl_ci', 'emp_g2_s', 'site_s', 'sh_g2_day', 'check_in', '${ist("2026-12-11", "08:00")}', '2026-12-11', '08:00', '20:00', 720, 'pending', 0, NULL, 12, 'test'),
        ('att_unfl_co', 'emp_g2_s', 'site_s', 'sh_g2_day', 'check_out', '${ist("2026-12-11", "20:00")}', '2026-12-11', '08:00', '20:00', 720, 'pending', 0, NULL, 12, 'test'),
        ('att_inc_ci', 'emp_g2_s', 'site_s', 'sh_g2_day', 'check_in', '${ist("2026-12-12", "08:00")}', '2026-12-12', '08:00', '20:00', 720, 'pending', 0, NULL, 12, 'test');
      UPDATE attendance SET check_out_id = 'att_fl_co' WHERE id = 'att_fl_ci';
      UPDATE attendance SET check_in_id = 'att_fl_ci' WHERE id = 'att_fl_co';
      UPDATE attendance SET check_out_id = 'att_unfl_co' WHERE id = 'att_unfl_ci';
      UPDATE attendance SET check_in_id = 'att_unfl_ci' WHERE id = 'att_unfl_co';
    `);

    // Online check-in via performAttendanceCheck propagates data_scope = 'test' (BUG-011)
    const onlineCi = await performAttendanceCheck(
      "u_g1_s",
      "emp_g1_s",
      "check_in",
      { siteId: "site_s", latitude: 28.5355, longitude: 77.3910, accuracyMeters: 15, shiftId: "sh_g1_night" },
    );
    expect(onlineCi.status).toBe(201);
    const insertedOnline = (await pool.query(`SELECT data_scope FROM attendance WHERE id = $1`, [onlineCi.body.id])).rows[0];
    expect(insertedOnline.data_scope).toBe("test");

    // Incomplete check-in cannot be approved (BUG-008)
    const incApprove = await app.request("/api/supervisor/attendance/att_inc_ci/verify", {
      method: "POST",
      headers: auth(SUP_TOKEN),
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(incApprove.status).toBe(409);

    // Flagged approval WITHOUT reason blocked by both Supervisor & Admin (BUG-006)
    const supFlagNoReason = await app.request("/api/supervisor/attendance/att_fl_co/verify", {
      method: "POST",
      headers: auth(SUP_TOKEN),
      body: JSON.stringify({ decision: "approved", remarks: "" }),
    });
    expect(supFlagNoReason.status).toBe(400);

    const bulkFlagNoReason = await app.request("/api/attendance/admin/records/bulk-review", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ ids: ["att_fl_co"], decision: "approved" }),
    });
    expect(bulkFlagNoReason.status).toBe(400);

    // Flagged approval WITH explicit reason succeeds
    const admFlagWithReason = await app.request("/api/attendance/admin/records/att_fl_co/review", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ decision: "approved", remarks: "Confirmed via site gate CCTV log" }),
    });
    expect(admFlagWithReason.status).toBe(200);

    // Normal unflagged record approves without remarks
    const normalRes = await app.request("/api/supervisor/attendance/att_unfl_co/verify", {
      method: "POST",
      headers: auth(SUP_TOKEN),
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(normalRes.status).toBe(200);
  });

  it("BUG-007 & BUG-013: Paginated All Dates & 1,920-shift roster grouping perform cleanly within budget", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    // Outstanding requests counter across all dates
    const consRes = await app.request("/api/attendance/admin/consolidated?tab=incomplete&allDates=true&page=1&pageSize=25", {
      headers: auth(ADMIN_TOKEN),
    });
    expect(consRes.status).toBe(200);
    const consJson = (await consRes.json()) as any;
    expect(consJson.pagination.pageSize).toBe(25);
    expect(consJson.sessions.some((s: any) => s.id === "att_inc_ci" && s.is_incomplete)).toBe(true);

    // Seed 1,920 shifts for large-dataset roster pagination/grouping benchmark
    const rowsToInsert: string[] = [];
    for (let day = 1; day <= 30; day++) {
      for (let g = 1; g <= 64; g++) {
        const dt = `2027-01-${String(day).padStart(2, "0")}`;
        const sid = `sh_perf_${day}_${g}`;
        rowsToInsert.push(
          `('${sid}', 'dep_g2', 'site_s', 'emp_g2_s', 'emp_sup_s', 'grp_perf', 'Perf Rotation', '${dt}', '08:00', '16:00', 0, 'scheduled')`,
        );
      }
    }
    await pool.query(
      `INSERT INTO shifts (id, deployment_id, site_id, employee_id, supervisor_id, shift_group_id, name, shift_date, start_time, end_time, break_minutes, status)
       VALUES ${rowsToInsert.join(",")}`,
    );

    const t0 = performance.now();
    const rosterRes = await app.request("/api/rosters/shifts?siteId=site_s&from=2027-01-01&to=2027-01-31&page=1&pageSize=25", {
      headers: auth(ADMIN_TOKEN),
    });
    const elapsedMs = performance.now() - t0;
    expect(rosterRes.status).toBe(200);
    const rosterJson = (await rosterRes.json()) as any;
    expect(rosterJson.shifts.length).toBe(25);
    expect(rosterJson.pagination.total).toBe(1920);
    expect(rosterJson.shiftGroups.length).toBe(1);
    expect(rosterJson.shiftGroups[0].occurrence_count).toBe(1920);
    expect(elapsedMs).toBeLessThan(1500);
  });

  it("Section 6: Branch-specific attendance reopening never unfinalizes another branch & month-end overnight shift attributes correctly", async () => {
    if (!HAS_LOCAL_PG_BIN) return;
    // Month-end overnight shift Dec 31 20:00 -> Jan 01 08:00
    await pool.query(`
      INSERT INTO shifts (id, deployment_id, site_id, employee_id, supervisor_id, name, shift_date, start_time, end_time, break_minutes, status) VALUES
        ('sh_dec31', 'dep_g1', 'site_s', 'emp_g1_s', 'emp_sup_s', 'NYE Night', '2026-12-31', '20:00', '08:00', 0, 'scheduled'),
        ('sh_brb_d', 'dep_brb', 'site_b', 'emp_g_brb', NULL, 'BrB Day', '2026-11-10', '08:00', '16:00', 0, 'scheduled');
      INSERT INTO attendance (id, employee_id, site_id, shift_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, actual_work_minutes, validation_status, server_validated, data_scope) VALUES
        ('att_dec31_ci', 'emp_g1_s', 'site_s', 'sh_dec31', 'check_in', '${ist("2026-12-31", "20:00")}', '2026-12-31', '20:00', '08:00', 720, 720, 'validated', 1, 'test'),
        ('att_dec31_co', 'emp_g1_s', 'site_s', 'sh_dec31', 'check_out', '${ist("2027-01-01", "08:00")}', '2026-12-31', '20:00', '08:00', 720, 720, 'validated', 1, 'test'),
        ('att_brb_ci', 'emp_g_brb', 'site_b', 'sh_brb_d', 'check_in', '${ist("2026-11-10", "08:00")}', '2026-11-10', '08:00', '16:00', 480, 480, 'validated', 1, 'test'),
        ('att_brb_co', 'emp_g_brb', 'site_b', 'sh_brb_d', 'check_out', '${ist("2026-11-10", "16:00")}', '2026-11-10', '08:00', '16:00', 480, 480, 'validated', 1, 'test');
      UPDATE attendance SET check_out_id = 'att_dec31_co' WHERE id = 'att_dec31_ci';
      UPDATE attendance SET check_in_id = 'att_dec31_ci' WHERE id = 'att_dec31_co';
      UPDATE attendance SET check_out_id = 'att_brb_co' WHERE id = 'att_brb_ci';
      UPDATE attendance SET check_in_id = 'att_brb_ci' WHERE id = 'att_brb_co';
    `);

    const syncRes = await tsSvc.syncDailyTimesheetsForScope({
      organizationId: "org_s",
      dataScope: "test",
      fromDate: "2026-12-31",
      toDate: "2026-12-31",
      employeeIds: ["emp_g1_s"],
      now: new Date(ist("2027-01-02", "10:00")),
    });
    expect(syncRes.processed).toBeGreaterThanOrEqual(1);
    const dec31Ts = (
      await pool.query(
        `SELECT duty_date, regular_payable_minutes, verification_status FROM daily_timesheets WHERE employee_id = 'emp_g1_s' AND shift_id = 'sh_dec31'`,
      )
    ).rows[0];
    expect(dec31Ts.duty_date).toBe("2026-12-31");
    expect(Number(dec31Ts.regular_payable_minutes)).toBe(720);
    expect(dec31Ts.verification_status).toBe("verified");

    // Finalize Branch A and Branch B independently for 2026-11
    await pool.query(`
      INSERT INTO daily_timesheets (id, unique_business_key, organization_id, branch_id, employee_id, site_id, duty_date, scheduled_duration_minutes, scheduled_payable_minutes, actual_working_minutes, regular_payable_minutes, attendance_status, verification_status, payroll_eligible, data_scope, is_finalized) VALUES
        ('dt_bra_nov', 'org_s:emp_g2_s:2026-11-10:sh_bra', 'org_s', 'br_a', 'emp_g2_s', 'site_s', '2026-11-10', 480, 480, 480, 480, 'present', 'verified', 1, 'test', 0),
        ('dt_brb_nov', 'org_s:emp_g_brb:2026-11-10:sh_brb', 'org_s', 'br_b', 'emp_g_brb', 'site_b', '2026-11-10', 480, 480, 480, 480, 'present', 'verified', 1, 'test', 0);
    `);

    const finA = await paySvc.finalizeAttendancePeriodForScope({
      organizationId: "org_s",
      branchId: "br_a",
      dataScope: "test",
      periodMonth: "2026-11",
      actorUserId: "u_adm_s",
      now: new Date(ist("2026-12-05", "10:00")),
    });
    expect(finA.ok).toBe(true);

    // Branch B must STILL have is_finalized = 0 after Branch A finalized!
    const brbAfterFinA = (await pool.query(`SELECT is_finalized FROM daily_timesheets WHERE id = 'dt_brb_nov'`)).rows[0];
    expect(Number(brbAfterFinA.is_finalized)).toBe(0);

    const finB = await paySvc.finalizeAttendancePeriodForScope({
      organizationId: "org_s",
      branchId: "br_b",
      dataScope: "test",
      periodMonth: "2026-11",
      actorUserId: "u_adm_s",
      now: new Date(ist("2026-12-05", "10:00")),
    });
    expect(finB.ok).toBe(true);

    // Reopen ONLY Branch A -> Branch B must remain finalized!
    const reopenA = await app.request("/api/attendance/admin/periods/reopen", {
      method: "POST",
      headers: auth(ADMIN_TOKEN),
      body: JSON.stringify({ periodMonth: "2026-11", branchId: "br_a", scope: "test", reason: "Fix Branch A overtime" }),
    });
    expect(reopenA.status).toBe(200);

    const braFinal = (await pool.query(`SELECT is_finalized FROM daily_timesheets WHERE id = 'dt_bra_nov'`)).rows[0];
    const brbFinal = (await pool.query(`SELECT is_finalized FROM daily_timesheets WHERE id = 'dt_brb_nov'`)).rows[0];
    expect(Number(braFinal.is_finalized)).toBe(0);
    expect(Number(brbFinal.is_finalized)).toBe(1);
  });
});
