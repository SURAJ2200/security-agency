import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const operationsAdminRoutes = new Hono();

operationsAdminRoutes.use("*", requireAuth, requireAdmin);

// --- Field Operations ---
operationsAdminRoutes.get("/supervisors", requirePermission("operations", "view"), (c) => {
  const supervisors = db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.phone, e.status, b.name as branch_name,
         (SELECT COUNT(DISTINCT d.site_id) FROM deployments d WHERE d.supervisor_id = e.id AND d.status = 'active') as assigned_sites,
         (SELECT COUNT(*) FROM site_inspections si WHERE si.supervisor_id = e.id) as total_inspections
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE lower(e.designation) LIKE '%supervisor%' AND e.status = 'active'
       ORDER BY e.full_name`,
    )
    .all();
  return c.json({ supervisors });
});

operationsAdminRoutes.get("/checkpoints", requirePermission("operations", "view"), (c) => {
  const checkpoints = db
    .prepare(
      `SELECT pc.*, s.name as site_name
       FROM patrol_checkpoints pc
       JOIN client_sites s ON s.id = pc.site_id
       ORDER BY s.name, pc.name`,
    )
    .all();
  return c.json({ checkpoints });
});

operationsAdminRoutes.post("/checkpoints", requirePermission("operations", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { siteId: string; name: string; qrToken?: string };
  if (!body.siteId || !body.name) return c.json({ error: "siteId and name required" }, 400);
  const cpId = id("cp_");
  const qr = body.qrToken?.trim() || `CP-${id("").slice(0, 8).toUpperCase()}`;
  db.prepare(`INSERT INTO patrol_checkpoints (id, site_id, name, qr_token) VALUES (?, ?, ?, ?)`).run(
    cpId,
    body.siteId,
    body.name,
    qr,
  );
  return c.json({ id: cpId, qrToken: qr }, 201);
});

operationsAdminRoutes.get("/patrols", requirePermission("operations", "view"), (c) => {
  const logs = db
    .prepare(
      `SELECT pl.*, pc.name as checkpoint_name, s.name as site_name, e.full_name as guard_name
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       JOIN client_sites s ON s.id = pc.site_id
       JOIN employees e ON e.id = pl.employee_id
       ORDER BY pl.scanned_at DESC LIMIT 100`,
    )
    .all();
  return c.json({ logs });
});

operationsAdminRoutes.get("/inspections", requirePermission("operations", "view"), (c) => {
  const inspections = db
    .prepare(
      `SELECT si.*, si.uniform_compliant as uniform_ok, si.equipment_compliant as equipment_ok,
              si.findings as notes, si.created_at as inspected_at,
              s.name as site_name, e.full_name as supervisor_name
       FROM site_inspections si
       JOIN client_sites s ON s.id = si.site_id
       LEFT JOIN employees e ON e.id = si.supervisor_id
       ORDER BY si.created_at DESC`,
    )
    .all();
  return c.json({ inspections });
});

operationsAdminRoutes.post("/inspections", requirePermission("operations", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    siteId: string;
    supervisorId?: string;
    uniformOk?: boolean;
    equipmentOk?: boolean;
    notes?: string;
    generateCorrectiveAction?: boolean;
    issueText?: string;
  };
  if (!body.siteId) return c.json({ error: "siteId required" }, 400);

  const fallbackSup =
    body.supervisorId ||
    (db.prepare(`SELECT id FROM employees LIMIT 1`).get() as { id: string } | undefined)?.id ||
    user.employee_id;
  if (!fallbackSup) return c.json({ error: "supervisorId required" }, 400);

  const inspId = id("insp_");
  let actionId: string | null = null;
  db.transaction(() => {
    db.prepare(
      `INSERT INTO site_inspections (id, site_id, supervisor_id, findings, uniform_compliant, equipment_compliant, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      inspId,
      body.siteId,
      fallbackSup,
      body.notes || "Routine site inspection",
      body.uniformOk === false ? 0 : 1,
      body.equipmentOk === false ? 0 : 1,
      nowIso(),
    );

    if (body.generateCorrectiveAction || body.uniformOk === false || body.equipmentOk === false) {
      actionId = id("ca_");
      const code = `CA-${id("").slice(0, 6).toUpperCase()}`;
      db.prepare(
        `INSERT INTO corrective_actions (id, action_code, source_type, source_id, site_id, issue, priority, status)
         VALUES (?, ?, 'inspection', ?, ?, ?, 'high', 'open')`,
      ).run(
        actionId,
        code,
        inspId,
        body.siteId,
        body.issueText || body.notes || "Inspection compliance finding requires remediation",
      );
    }
  })();

  return c.json({ id: inspId, correctiveActionId: actionId }, 201);
});

operationsAdminRoutes.get("/corrective-actions", requirePermission("operations", "view"), (c) => {
  const actions = db
    .prepare(
      `SELECT ca.*, s.name as site_name, e.full_name as assigned_name
       FROM corrective_actions ca
       LEFT JOIN client_sites s ON s.id = ca.site_id
       LEFT JOIN employees e ON e.id = ca.assigned_to
       ORDER BY ca.created_at DESC`,
    )
    .all();
  return c.json({ actions });
});

operationsAdminRoutes.post("/corrective-actions/:id/close", requirePermission("operations", "approve"), async (c) => {
  const user = c.get("user");
  const { resolutionNotes } = (await c.req.json().catch(() => ({}))) as { resolutionNotes?: string };
  db.prepare(
    `UPDATE corrective_actions SET status = 'verified_closed', resolution_notes = ?, verified_by = ? WHERE id = ?`,
  ).run(resolutionNotes ?? "Verified and closed", user.id, c.req.param("id"));
  return c.json({ ok: true });
});

// --- Incidents, Emergencies, Complaints, Tickets, Escalation Rules ---
operationsAdminRoutes.get("/incidents", requirePermission("incidents", "view"), (c) => {
  const rows = db
    .prepare(
      `SELECT i.*, s.name as site_name, u.full_name as reporter_name
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       LEFT JOIN users u ON u.id = i.reporter_user_id
       ORDER BY i.created_at DESC`,
    )
    .all();
  return c.json({ incidents: rows });
});

operationsAdminRoutes.post("/incidents/:id/status", requirePermission("incidents", "edit"), async (c) => {
  const user = c.get("user");
  const incId = c.req.param("id");
  const { status, resolution } = (await c.req.json().catch(() => ({}))) as {
    status: string;
    resolution?: string;
  };
  db.prepare(
    `UPDATE incidents SET status = ?, resolution_notes = COALESCE(?, resolution_notes), updated_at = ? WHERE id = ?`,
  ).run(status, resolution ?? null, nowIso(), incId);
  auditExtended({
    actorUserId: user.id,
    action: `incident_${status}`,
    entityType: "incident",
    entityId: incId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true });
});

operationsAdminRoutes.get("/emergencies", requirePermission("incidents", "view"), (c) => {
  const emergencies = db
    .prepare(
      `SELECT i.*, s.name as site_name
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE i.is_emergency = 1
       ORDER BY i.created_at DESC`,
    )
    .all();
  const deliveries = db
    .prepare(
      `SELECT nd.* FROM notification_deliveries nd
       ORDER BY nd.created_at DESC LIMIT 50`,
    )
    .all();
  return c.json({
    emergencies,
    deliveries,
    notice: "Delivery statuses reflect actual adapter execution (development adapter or live gateway). No unverified external dispatch claims are made.",
  });
});

operationsAdminRoutes.get("/complaints", requirePermission("incidents", "view"), (c) => {
  const complaints = db
    .prepare(
      `SELECT cmp.*, cl.name as client_name, s.name as site_name
       FROM complaints cmp
       JOIN clients cl ON cl.id = cmp.client_id
       LEFT JOIN client_sites s ON s.id = cmp.site_id
       ORDER BY cmp.created_at DESC`,
    )
    .all();
  return c.json({ complaints });
});

operationsAdminRoutes.post("/complaints/:id/resolve", requirePermission("incidents", "edit"), async (c) => {
  db.prepare(`UPDATE complaints SET status = 'resolved' WHERE id = ?`).run(c.req.param("id"));
  return c.json({ ok: true });
});

operationsAdminRoutes.get("/tickets", requirePermission("incidents", "view"), (c) => {
  const tickets = db
    .prepare(
      `SELECT t.*, cl.name as client_name, u.full_name as requester_name
       FROM support_tickets t
       JOIN clients cl ON cl.id = t.client_id
       LEFT JOIN users u ON u.id = t.raised_by
       ORDER BY t.created_at DESC`,
    )
    .all();
  return c.json({ tickets });
});

operationsAdminRoutes.post("/tickets/:id/reply", requirePermission("incidents", "edit"), async (c) => {
  const user = c.get("user");
  const ticketId = c.req.param("id");
  const { message, closeTicket } = (await c.req.json().catch(() => ({}))) as {
    message: string;
    closeTicket?: boolean;
  };
  if (!message?.trim()) return c.json({ error: "message is required" }, 400);
  db.prepare(
    `INSERT INTO ticket_messages (id, ticket_id, sender_user_id, message) VALUES (?, ?, ?, ?)`,
  ).run(id("tmsg_"), ticketId, user.id, message.trim());
  if (closeTicket) {
    db.prepare(`UPDATE support_tickets SET status = 'closed' WHERE id = ?`).run(ticketId);
  }
  return c.json({ ok: true }, 201);
});

operationsAdminRoutes.get("/escalation-rules", requirePermission("incidents", "view"), (c) => {
  return c.json({ rules: db.prepare(`SELECT * FROM escalation_rules ORDER BY severity`).all() });
});

operationsAdminRoutes.post("/escalation-rules", requirePermission("incidents", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    eventType: string;
    severity: string;
    responsibleRole: string;
    responseDeadlineMinutes: number;
    escalationTargetRole: string;
  };
  if (!body.eventType || !body.severity || !body.responsibleRole || !body.escalationTargetRole) {
    return c.json({ error: "All fields are required" }, 400);
  }
  const rId = id("esc_");
  db.prepare(
    `INSERT INTO escalation_rules (id, event_type, severity, responsible_role, response_deadline_minutes, escalation_target_role)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(rId, body.eventType, body.severity, body.responsibleRole, body.responseDeadlineMinutes ?? 30, body.escalationTargetRole);
  return c.json({ id: rId }, 201);
});
