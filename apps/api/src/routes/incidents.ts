import { Hono } from "hono";
import { incidentSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";

export const incidentRoutes = new Hono();

function incidentCode() {
  return `INC-${id("").slice(0, 8).toUpperCase()}`;
}

incidentRoutes.post("/", requireAuth, async (c) => {
  const user = c.get("user");
  const parsed = incidentSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const rowId = id("inc_");
  const code = incidentCode();
  const deliveryStatus = "queued";
  await db.prepare(
    `INSERT INTO incidents (
      id, incident_code, site_id, reporter_user_id, category, severity, description, status,
      is_emergency, delivery_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'reported', ?, ?, ?, ?)`,
  ).run(
    rowId,
    code,
    parsed.data.siteId,
    user.id,
    parsed.data.category,
    parsed.data.severity,
    parsed.data.description,
    parsed.data.isEmergency ? 1 : 0,
    deliveryStatus,
    nowIso(),
    nowIso(),
  );

  await notifyRole("operations_manager", {
    title: parsed.data.isEmergency ? "EMERGENCY incident" : "Incident reported",
    body: `${code}: ${parsed.data.category}`,
    category: "incident",
    meta: { id: rowId, emergency: parsed.data.isEmergency },
    channels: parsed.data.isEmergency
      ? ["in_app", "email", "sms", "whatsapp"]
      : ["in_app", "email"],
  }, c.get("user").organization_id);
  await notifyRole("field_supervisor", {
    title: "Incident alert",
    body: `${code} requires attention`,
    category: "incident",
    meta: { id: rowId },
  }, c.get("user").organization_id);

  await audit(user.id, "report", "incident", rowId);
  return c.json({
    id: rowId,
    incidentCode: code,
    deliveryStatus,
    disclaimer:
      "Alert delivery notifies designated supervisors/operations via configured channels. This does not automatically contact public emergency services unless an authorized integration exists.",
  }, 201);
});

incidentRoutes.get("/", requireAuth, async (c) => {
  const user = c.get("user");
  let rows;
  if (user.client_id) {
    rows = await db
      .prepare(
        `SELECT i.*, s.name as site_name FROM incidents i
         JOIN client_sites s ON s.id = i.site_id
         WHERE s.client_id = ? ORDER BY i.created_at DESC`,
      )
      .all(user.client_id);
  } else {
    rows = await db
      .prepare(
        `SELECT i.*, s.name as site_name FROM incidents i
         JOIN client_sites s ON s.id = i.site_id
         ORDER BY i.created_at DESC`,
      )
      .all();
  }
  return c.json({ incidents: rows });
});

incidentRoutes.patch("/:id", requireAuth, async (c) => {
  const user = c.get("user");
  if (
    ![
      "super_admin",
      "operations_manager",
      "field_supervisor",
      "branch_admin",
    ].includes(user.role)
  ) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const body = await c.req.json();
  await db.prepare(
    `UPDATE incidents SET status = COALESCE(?, status), assigned_responder = COALESCE(?, assigned_responder),
     resolution_notes = COALESCE(?, resolution_notes), updated_at = ? WHERE id = ?`,
  ).run(
    body.status || null,
    body.assignedResponder || user.id,
    body.resolutionNotes || null,
    nowIso(),
    c.req.param("id"),
  );

  const incident = await db
    .prepare(
      `SELECT i.*, s.client_id FROM incidents i JOIN client_sites s ON s.id = i.site_id WHERE i.id = ?`,
    )
    .get(c.req.param("id")) as { id: string; incident_code: string; client_id: string; status: string };

  const clients = await db
    .prepare(`SELECT id FROM users WHERE client_id = ?`)
    .all(incident.client_id) as Array<{ id: string }>;
  for (const u of clients) {
    await notify({
      userId: u.id,
      title: "Incident status update",
      body: `${incident.incident_code} is now ${body.status || incident.status}`,
      category: "incident",
      meta: { id: incident.id },
    });
  }
  return c.json({ ok: true });
});
