import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const attendanceAdminRoutes = new Hono();

attendanceAdminRoutes.use("*", requireAdmin);

attendanceAdminRoutes.get("/live", requirePermission("attendance", "view"), (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const scheduled = (
    db.prepare(`SELECT COUNT(*) as c FROM shifts WHERE shift_date = ?`).get(today) as { c: number }
  ).c;
  const checkedIn = (
    db
      .prepare(`SELECT COUNT(DISTINCT employee_id) as c FROM attendance WHERE date(recorded_at) = ? AND type = 'check_in'`)
      .get(today) as { c: number }
  ).c;
  const pendingVerification = (
    db
      .prepare(`SELECT COUNT(*) as c FROM attendance WHERE date(recorded_at) = ? AND validation_status = 'pending'`)
      .get(today) as { c: number }
  ).c;
  const manualEntries = (
    db
      .prepare(`SELECT COUNT(*) as c FROM attendance WHERE date(recorded_at) = ? AND source = 'admin_manual'`)
      .get(today) as { c: number }
  ).c;

  const recent = db
    .prepare(
      `SELECT a.*, e.full_name, e.employee_code, s.name as site_name
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       JOIN client_sites s ON s.id = a.site_id
       ORDER BY a.recorded_at DESC LIMIT 50`,
    )
    .all();

  return c.json({
    summary: { scheduled, checkedIn, pendingVerification, manualEntries },
    records: recent,
  });
});

attendanceAdminRoutes.get("/daily", requirePermission("attendance", "view"), (c) => {
  const date = c.req.query("date") || new Date().toISOString().slice(0, 10);
  const records = db
    .prepare(
      `SELECT a.*, e.full_name, e.employee_code, s.name as site_name
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       JOIN client_sites s ON s.id = a.site_id
       WHERE date(a.recorded_at) = ?
       ORDER BY a.recorded_at DESC`,
    )
    .all(date);
  return c.json({ date, records });
});

attendanceAdminRoutes.post("/manual", requirePermission("attendance", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    siteId: string;
    type: "check_in" | "check_out";
    date: string;
    time: string;
    reason: string;
  };
  if (!body.employeeId || !body.siteId || !body.type || !body.date || !body.time || !body.reason?.trim()) {
    return c.json({ error: "employeeId, siteId, type, date, time, and reason are required" }, 400);
  }

  const periodMonth = body.date.slice(0, 7);
  const finalized = db
    .prepare(`SELECT status FROM attendance_periods WHERE period_month = ?`)
    .get(periodMonth) as { status: string } | undefined;
  if (finalized?.status === "finalized") {
    return c.json({ error: `Attendance period ${periodMonth} is finalized and locked.` }, 409);
  }

  const recordedAt = `${body.date}T${body.time}:00.000Z`;
  const attId = id("att_");
  db.prepare(
    `INSERT INTO attendance (
       id, employee_id, site_id, type, recorded_at, server_validated, validation_status,
       qr_verified, source, manual_reason, entered_by
     ) VALUES (?, ?, ?, ?, ?, 1, 'admin_manual_verified', 0, 'admin_manual', ?, ?)`,
  ).run(attId, body.employeeId, body.siteId, body.type, recordedAt, body.reason.trim(), user.id);

  auditExtended({
    actorUserId: user.id,
    action: "manual_attendance_recorded",
    entityType: "attendance",
    entityId: attId,
    organizationId: user.organization_id,
    reason: body.reason.trim(),
    newValue: { source: "admin_manual", employeeId: body.employeeId, siteId: body.siteId, type: body.type },
  });
  return c.json({ id: attId, source: "admin_manual" }, 201);
});

attendanceAdminRoutes.get("/monthly", requirePermission("attendance", "view"), (c) => {
  const month = c.req.query("month") || new Date().toISOString().slice(0, 7);
  const rows = db
    .prepare(
      `SELECT e.id as employee_id, e.employee_code, e.full_name, e.designation,
         COUNT(DISTINCT CASE WHEN a.type = 'check_in' THEN date(a.recorded_at) END) as present_days,
         COALESCE(SUM(a.overtime_minutes), 0) as overtime_minutes
       FROM employees e
       LEFT JOIN attendance a ON a.employee_id = e.id AND substr(a.recorded_at, 1, 7) = ?
       WHERE e.status = 'active'
       GROUP BY e.id
       ORDER BY e.full_name`,
    )
    .all(month);
  return c.json({ month, summary: rows });
});

// Corrections
attendanceAdminRoutes.get("/corrections", requirePermission("attendance", "view"), (c) => {
  const rows = db
    .prepare(
      `SELECT ac.*, e.full_name, e.employee_code
       FROM attendance_corrections ac
       JOIN employees e ON e.id = ac.employee_id
       ORDER BY ac.created_at DESC`,
    )
    .all();
  return c.json({ corrections: rows });
});

attendanceAdminRoutes.post("/corrections", requirePermission("attendance", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    shiftDate: string;
    originalStatus?: string;
    proposedStatus: string;
    reason: string;
  };
  if (!body.employeeId || !body.shiftDate || !body.proposedStatus || !body.reason) {
    return c.json({ error: "employeeId, shiftDate, proposedStatus, and reason are required" }, 400);
  }
  const cId = id("ac_");
  db.prepare(
    `INSERT INTO attendance_corrections (id, employee_id, shift_date, original_status, proposed_status, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(cId, body.employeeId, body.shiftDate, body.originalStatus ?? "absent", body.proposedStatus, body.reason);
  return c.json({ id: cId }, 201);
});

attendanceAdminRoutes.post("/corrections/:id/review", requirePermission("attendance", "approve"), async (c) => {
  const user = c.get("user");
  const cId = c.req.param("id");
  const { status } = (await c.req.json().catch(() => ({}))) as { status: "approved" | "rejected" };
  const corr = db.prepare(`SELECT * FROM attendance_corrections WHERE id = ?`).get(cId) as
    | { shift_date: string }
    | undefined;
  if (!corr) return c.json({ error: "Correction not found" }, 404);

  const periodMonth = corr.shift_date.slice(0, 7);
  const period = db
    .prepare(`SELECT status FROM attendance_periods WHERE period_month = ?`)
    .get(periodMonth) as { status: string } | undefined;
  if (period?.status === "finalized") {
    return c.json({ error: "Cannot approve correction for a finalized attendance period" }, 409);
  }

  db.prepare(`UPDATE attendance_corrections SET status = ?, reviewer_id = ?, reviewed_at = ? WHERE id = ?`).run(
    status,
    user.id,
    nowIso(),
    cId,
  );
  auditExtended({
    actorUserId: user.id,
    action: `attendance_correction_${status}`,
    entityType: "attendance_correction",
    entityId: cId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true });
});

// Overtime
attendanceAdminRoutes.get("/overtime", requirePermission("attendance", "view"), (c) => {
  const rows = db
    .prepare(
      `SELECT o.*, e.full_name, e.employee_code, s.name as site_name
       FROM overtime_requests o
       JOIN employees e ON e.id = o.employee_id
       LEFT JOIN client_sites s ON s.id = o.site_id
       ORDER BY o.created_at DESC`,
    )
    .all();
  return c.json({ overtime: rows });
});

attendanceAdminRoutes.post("/overtime", requirePermission("attendance", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    siteId?: string;
    shiftDate: string;
    requestedHours: number;
    reason?: string;
  };
  if (!body.employeeId || !body.shiftDate || !body.requestedHours) {
    return c.json({ error: "employeeId, shiftDate, and requestedHours are required" }, 400);
  }
  const otId = id("ot_");
  db.prepare(
    `INSERT INTO overtime_requests (id, employee_id, site_id, shift_date, requested_hours, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(otId, body.employeeId, body.siteId ?? null, body.shiftDate, body.requestedHours, body.reason ?? null);
  return c.json({ id: otId }, 201);
});

attendanceAdminRoutes.post("/overtime/:id/review", requirePermission("attendance", "approve"), async (c) => {
  const user = c.get("user");
  const { status, approvedHours } = (await c.req.json().catch(() => ({}))) as {
    status: "approved" | "rejected";
    approvedHours?: number;
  };
  const row = db.prepare(`SELECT requested_hours FROM overtime_requests WHERE id = ?`).get(c.req.param("id")) as
    | { requested_hours: number }
    | undefined;
  if (!row) return c.json({ error: "Overtime request not found" }, 404);
  db.prepare(`UPDATE overtime_requests SET status = ?, approved_hours = ?, approved_by = ? WHERE id = ?`).run(
    status,
    status === "approved" ? (approvedHours ?? row.requested_hours) : 0,
    user.id,
    c.req.param("id"),
  );
  return c.json({ ok: true });
});

// Period Finalization
attendanceAdminRoutes.get("/periods", requirePermission("attendance", "view"), (c) => {
  const periods = db
    .prepare(
      `SELECT ap.*, u.full_name as finalized_by_name
       FROM attendance_periods ap
       LEFT JOIN users u ON u.id = ap.finalized_by
       ORDER BY ap.period_month DESC`,
    )
    .all();
  return c.json({ periods });
});

attendanceAdminRoutes.post("/periods/finalize", requirePermission("attendance", "finalize"), async (c) => {
  const user = c.get("user");
  const { periodMonth } = (await c.req.json().catch(() => ({}))) as { periodMonth?: string };
  if (!periodMonth) return c.json({ error: "periodMonth (YYYY-MM) is required" }, 400);

  db.prepare(
    `INSERT INTO attendance_periods (id, period_month, branch_id, status, finalized_by, finalized_at)
     VALUES (?, ?, ?, 'finalized', ?, ?)
     ON CONFLICT(period_month) DO UPDATE SET status = 'finalized', finalized_by = excluded.finalized_by, finalized_at = excluded.finalized_at`,
  ).run(id("ap_"), periodMonth, user.branch_id ?? null, user.id, nowIso());

  auditExtended({
    actorUserId: user.id,
    action: "attendance_period_finalized",
    entityType: "attendance_period",
    entityId: periodMonth,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true, periodMonth, status: "finalized" });
});

attendanceAdminRoutes.post("/periods/reopen", requirePermission("attendance", "reopen"), async (c) => {
  const user = c.get("user");
  const { periodMonth, reason } = (await c.req.json().catch(() => ({}))) as {
    periodMonth?: string;
    reason?: string;
  };
  if (!periodMonth || !reason?.trim()) {
    return c.json({ error: "periodMonth and reason are required" }, 400);
  }
  db.prepare(`UPDATE attendance_periods SET status = 'reopened', reopen_reason = ? WHERE period_month = ?`).run(
    reason.trim(),
    periodMonth,
  );
  auditExtended({
    actorUserId: user.id,
    action: "attendance_period_reopened",
    entityType: "attendance_period",
    entityId: periodMonth,
    organizationId: user.organization_id,
    reason: reason.trim(),
  });
  return c.json({ ok: true, periodMonth, status: "reopened" });
});
