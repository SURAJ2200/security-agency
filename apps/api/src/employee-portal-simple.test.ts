import { beforeAll, describe, expect, it } from "vitest";
import app from "./app.js";
import { db, hashPassword, id } from "./db/index.js";

async function loginAs(email: string, password = "Demo@12345") {
  const res = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { token: string; user: any };
}

describe("Simple Employee Portal — All 10 Modules & End-to-End Workflows", () => {
  let guardToken = "";
  let guardEmpId = "";
  let guardUserId = "";
  let siteId = "";
  let taskId = "";
  let cpId = "";

  beforeAll(async () => {
    const org = db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
    const site = db.prepare(`SELECT id, client_id FROM client_sites LIMIT 1`).get() as { id: string; client_id: string };
    siteId = site.id;

    // Set site coordinates for geofence testing
    db.prepare(`UPDATE client_sites SET latitude = 28.6139, longitude = 77.2090, geofence_radius_m = 200, qr_token = 'SITE_QR_OK' WHERE id = ?`).run(siteId);

    guardEmpId = id("emp_");
    db.prepare(
      `INSERT INTO employees (id, organization_id, employee_code, full_name, designation, status)
       VALUES (?, ?, ?, 'Vikram Singh', 'Security Guard', 'active')`,
    ).run(guardEmpId, org.id, `EMP-G-${Date.now()}`);

    const guardEmail = `guard.simple.${Date.now()}@demo.sentricore.local`;
    guardUserId = id("usr_");
    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, organization_id, employee_id, portal_access, locale, is_active)
       VALUES (?, ?, ?, 'Vikram Singh', 'security_guard', ?, ?, 'employee', 'hi', 1)`,
    ).run(guardUserId, guardEmail, hashPassword("Demo@12345"), org.id, guardEmpId);

    db.prepare(
      `INSERT INTO deployments (id, client_id, site_id, employee_id, designation, shift_start, shift_end, start_date, status)
       VALUES (?, ?, ?, ?, 'Security Guard', '08:00', '20:00', '2026-12-01', 'active')`,
    ).run(id("dep_"), site.client_id, siteId, guardEmpId);

    taskId = id("tsk_");
    db.prepare(`INSERT INTO employee_tasks (id, employee_id, site_id, title, status) VALUES (?, ?, ?, 'Main Gate Check', 'pending')`).run(
      taskId,
      guardEmpId,
      siteId,
    );

    cpId = id("cp_");
    db.prepare(`INSERT INTO patrol_checkpoints (id, site_id, name, sequence_no, qr_token) VALUES (?, ?, 'Tower Gate CP', 1, ?)`).run(
      cpId,
      siteId,
      `CP_QR_${Date.now()}`,
    );

    guardToken = (await loginAs(guardEmail)).token;
  });

  it("loads home screen in Hindi by default, updates preferences, and blocks admin/client APIs", async () => {
    const homeRes = await app.request("/api/employee/home", { headers: { Authorization: `Bearer ${guardToken}` } });
    expect(homeRes.status).toBe(200);
    const home = (await homeRes.json()) as any;
    expect(home.locale).toBe("hi");
    expect(home.employee.id).toBe(guardEmpId);
    expect(home.dutyState).toBe("not_started");
    expect(home.hasAssignedTasks).toBe(true);

    const prefRes = await app.request("/api/employee/preferences", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ locale: "en", audioAssist: false }),
    });
    expect(prefRes.status).toBe(200);

    // Guard cannot access Admin or Client financial APIs
    expect((await app.request("/api/admin/rbac/roles", { headers: { Authorization: `Bearer ${guardToken}` } })).status).toBe(403);
    expect((await app.request("/api/client/billing", { headers: { Authorization: `Bearer ${guardToken}` } })).status).toBe(403);
  });

  it("validates geofence, prevents duplicate check-in, supports check-out and idempotent offline sync", async () => {
    // Out of geofence -> 422
    const far = await app.request("/api/employee/attendance/check-in", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, latitude: 19.076, longitude: 72.8777, accuracyMeters: 10 }),
    });
    expect(far.status).toBe(422);

    // Invalid QR -> 400
    const badQr = await app.request("/api/employee/attendance/check-in", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, latitude: 28.6139, longitude: 77.209, qrToken: "WRONG_QR" }),
    });
    expect(badQr.status).toBe(400);

    // Valid check-in -> 201
    const okIn = await app.request("/api/employee/attendance/check-in", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, latitude: 28.6139, longitude: 77.209, accuracyMeters: 15, qrToken: "SITE_QR_OK" }),
    });
    expect(okIn.status).toBe(201);

    // Duplicate check-in -> 409
    const dupIn = await app.request("/api/employee/attendance/check-in", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, latitude: 28.6139, longitude: 77.209 }),
    });
    expect(dupIn.status).toBe(409);

    // Valid check-out -> 201
    const okOut = await app.request("/api/employee/attendance/check-out", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, latitude: 28.6139, longitude: 77.209 }),
    });
    expect(okOut.status).toBe(201);

    // Offline sync idempotency
    const syncId = `sync_${Date.now()}`;
    const s1 = await app.request("/api/employee/attendance/sync", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ clientSyncId: syncId, siteId, type: "check_in", offlineRecordedAt: "2026-12-07T08:00:00Z" }),
    });
    expect(s1.status).toBe(201);
    const s2 = await app.request("/api/employee/attendance/sync", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ clientSyncId: syncId, siteId, type: "check_in", offlineRecordedAt: "2026-12-07T08:00:00Z" }),
    });
    expect(s2.status).toBe(200);
    expect(((await s2.json()) as any).duplicate).toBe(true);
  });

  it("handles leave workflow, released vs draft payroll, and private digital ID card", async () => {
    const lv = await app.request("/api/employee/leave", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: "2027-01-10", endDate: "2027-01-11", reasonCategory: "family", notes: "Wedding" }),
    });
    expect(lv.status).toBe(201);
    const lvId = ((await lv.json()) as { id: string }).id;

    // Overlapping leave -> 409
    const overlap = await app.request("/api/employee/leave", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: "2027-01-10", endDate: "2027-01-10", reasonCategory: "sick" }),
    });
    expect(overlap.status).toBe(409);

    // Withdraw pending leave -> 200
    const withdraw = await app.request(`/api/employee/leave/${lvId}/withdraw`, {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}` },
    });
    expect(withdraw.status).toBe(200);

    // Seed draft + released payroll runs
    const org = db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
    const draftRun = id("pr_");
    const relRun = id("pr_");
    db.prepare(`INSERT INTO payroll_runs (id, organization_id, period_month, status, total_amount) VALUES (?, ?, '2026-11', 'draft', 18000)`).run(draftRun, org.id);
    db.prepare(`INSERT INTO payroll_runs (id, organization_id, period_month, status, total_amount) VALUES (?, ?, '2026-10', 'released', 18500)`).run(relRun, org.id);
    db.prepare(`INSERT INTO payslips (id, payroll_run_id, employee_id, gross, deductions, net) VALUES (?, ?, ?, 20000, 2000, 18000)`).run(id("ps_"), draftRun, guardEmpId);
    db.prepare(`INSERT INTO payslips (id, payroll_run_id, employee_id, gross, deductions, net) VALUES (?, ?, ?, 20500, 2000, 18500)`).run(id("ps_"), relRun, guardEmpId);

    const salRes = await app.request("/api/employee/salary", { headers: { Authorization: `Bearer ${guardToken}` } });
    expect(salRes.status).toBe(200);
    const payslips = ((await salRes.json()) as { payslips: any[] }).payslips;
    expect(payslips.some((p) => p.period_month === "2026-10")).toBe(true);
    expect(payslips.some((p) => p.period_month === "2026-11")).toBe(false);

    // ID Card omits confidential Aadhaar/bank/salary
    const idRes = await app.request("/api/employee/id-card", { headers: { Authorization: `Bearer ${guardToken}` } });
    expect(idRes.status).toBe(200);
    const idData = (await idRes.json()) as any;
    expect(idData.qrReference).toContain("SENTRICORE-ID:");
    expect(idData.employee.aadhaar_number).toBeUndefined();
    expect(idData.employee.bank_account_number).toBeUndefined();
  });

  it("completes assigned tasks, verifies patrol checkpoints, protects sensitive grievances, and queues SOS", async () => {
    const t1 = await app.request(`/api/employee/tasks/${taskId}/complete`, {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ notes: "Gate locked" }),
    });
    expect(t1.status).toBe(200);
    const tDup = await app.request(`/api/employee/tasks/${taskId}/complete`, {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(tDup.status).toBe(409);

    const pat = await app.request("/api/employee/patrols/checkpoint", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ checkpointId: cpId }),
    });
    expect(pat.status).toBe(201);

    const grv = await app.request("/api/employee/grievances", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ category: "harassment", description: "Verbal harassment by contractor" }),
    });
    expect(grv.status).toBe(201);
    expect(((await grv.json()) as any).isSensitive).toBe(true);

    const sos = await app.request("/api/employee/emergencies", {
      method: "POST",
      headers: { Authorization: `Bearer ${guardToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ category: "Fire", description: "Electrical spark in basement" }),
    });
    expect(sos.status).toBe(201);
    expect(((await sos.json()) as any).delivery_status).toBe("queued");
  });
});
