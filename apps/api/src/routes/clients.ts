import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { clientAdminRoutes } from "./clients-admin.js";

export const clientRoutes = new Hono();

clientRoutes.use("*", requireAuth);
clientRoutes.route("/admin", clientAdminRoutes);

clientRoutes.get("/dashboard", (c) => {
  const user = c.get("user");
  const privileged = [
    "super_admin",
    "branch_admin",
    "operations_manager",
    "sales_manager",
    "finance_manager",
  ].includes(user.role);

  if (!user.client_id && !privileged) {
    return c.json({ error: "No client context" }, 403);
  }

  const requestedClientId = c.req.query("clientId");
  const cid = user.client_id
    ? user.client_id
    : privileged
      ? requestedClientId || (db.prepare(`SELECT id FROM clients LIMIT 1`).get() as { id: string }).id
      : null;
  if (!cid) return c.json({ error: "No client context" }, 403);

  const assigned = db
    .prepare(`SELECT COUNT(*) as c FROM deployments WHERE client_id = ? AND status = 'active'`)
    .get(cid) as { c: number };
  const sites = db
    .prepare(`SELECT COUNT(*) as c FROM client_sites WHERE client_id = ?`)
    .get(cid) as { c: number };
  const openIncidents = db
    .prepare(
      `SELECT COUNT(*) as c FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE s.client_id = ? AND i.status NOT IN ('resolved','closed')`,
    )
    .get(cid) as { c: number };
  const today = new Date().toISOString().slice(0, 10);
  const present = db
    .prepare(
      `SELECT COUNT(DISTINCT a.employee_id) as c FROM attendance a
       JOIN client_sites s ON s.id = a.site_id
       WHERE s.client_id = ? AND date(a.recorded_at) = ? AND a.type = 'check_in' AND a.validation_status = 'validated'`,
    )
    .get(cid, today) as { c: number };
  const onLeave = db
    .prepare(
      `SELECT COUNT(*) as c FROM leave_requests lr
       JOIN deployments d ON d.employee_id = lr.employee_id
       WHERE d.client_id = ? AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?`,
    )
    .get(cid, today, today) as { c: number };
  const pendingReplacements = db
    .prepare(
      `SELECT COUNT(*) as c FROM replacement_requests rr
       JOIN client_sites s ON s.id = rr.site_id
       WHERE s.client_id = ? AND rr.status = 'open'`,
    )
    .get(cid) as { c: number };
  const invoices = db
    .prepare(`SELECT * FROM invoices WHERE client_id = ? ORDER BY created_at DESC LIMIT 5`)
    .all(cid);
  const renewals = db
    .prepare(
      `SELECT * FROM contracts WHERE client_id = ? AND status = 'approved' ORDER BY end_date ASC LIMIT 5`,
    )
    .all(cid);

  return c.json({
    clientId: cid,
    metrics: {
      totalAssignedPersonnel: assigned.c,
      currentlyOnDuty: present.c,
      presentEmployees: present.c,
      absentEmployees: Math.max(assigned.c - present.c - onLeave.c, 0),
      onApprovedLeave: onLeave.c,
      pendingReplacements: pendingReplacements.c,
      activeDeploymentLocations: sites.c,
      openIncidents: openIncidents.c,
      attendancePercentage: assigned.c ? Math.round((present.c / assigned.c) * 100) : 0,
    },
    invoices,
    renewals,
  });
});

clientRoutes.get("/workforce", (c) => {
  const user = c.get("user");
  const cid = user.client_id || c.req.query("clientId");
  if (!cid) return c.json({ error: "clientId required" }, 400);

  const rows = db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.training_status,
              e.verification_status, d.site_id, s.name as site_name, d.shift_start, d.shift_end,
              d.start_date, sup.full_name as supervisor_name
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       WHERE d.client_id = ? AND d.status = 'active'`,
    )
    .all(cid);

  // Intentionally omit Aadhaar, bank, private address, salary
  return c.json({ workforce: rows });
});

clientRoutes.get("/attendance", (c) => {
  const user = c.get("user");
  const cid = user.client_id || c.req.query("clientId");
  const from = c.req.query("from") || new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const to = c.req.query("to") || new Date().toISOString().slice(0, 10);
  const rows = db
    .prepare(
      `SELECT a.id, a.type, a.recorded_at, a.validation_status, a.late_minutes, a.overtime_minutes,
              e.full_name, e.employee_code, s.name as site_name
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       JOIN client_sites s ON s.id = a.site_id
       WHERE s.client_id = ? AND date(a.recorded_at) BETWEEN ? AND ?
       ORDER BY a.recorded_at DESC`,
    )
    .all(cid, from, to);
  return c.json({ attendance: rows, from, to });
});

clientRoutes.post("/complaints", async (c) => {
  const user = c.get("user");
  if (!user.client_id) return c.json({ error: "Client role required" }, 403);
  const body = await c.req.json();
  const complaintId = id("cmp_");
  db.prepare(
    `INSERT INTO complaints (id, client_id, site_id, raised_by, subject, description, severity, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
  ).run(
    complaintId,
    user.client_id,
    body.siteId || null,
    user.id,
    body.subject,
    body.description,
    body.severity || "medium",
    nowIso(),
  );
  return c.json({ id: complaintId }, 201);
});

clientRoutes.post("/tickets", async (c) => {
  const user = c.get("user");
  const body = await c.req.json();
  const ticketId = id("tkt_");
  db.prepare(
    `INSERT INTO support_tickets (id, client_id, raised_by, subject, body, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?)`,
  ).run(ticketId, user.client_id, user.id, body.subject, body.body, nowIso());
  return c.json({ id: ticketId }, 201);
});

clientRoutes.get("/sites", (c) => {
  const user = c.get("user");
  const cid = user.client_id || c.req.query("clientId");
  const sites = db.prepare(`SELECT id, name, address, city, state FROM client_sites WHERE client_id = ?`).all(cid);
  return c.json({ sites });
});
