import { Hono } from "hono";
import { z } from "zod";
import { db, id } from "../../db/index.js";
import { assertSiteAllowed, requireClientPerm, siteFilterSql } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";

export const clientOperationsIncidentRoutes = new Hono();

// ─── Module 13: Patrols & Inspections ────────────────────────────────────────

clientOperationsIncidentRoutes.get("/operations/patrols", requireClientPerm("client.operations.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  if (siteId && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const filter = siteFilterSql(ctx, "pc.site_id");
  const siteClause = siteId ? " AND pc.site_id = ?" : "";
  const params: any[] = [ctx.clientId, ...filter.params];
  if (siteId) params.push(siteId);

  // Strictly omit pc.qr_token
  const checkpoints = await db
    .prepare(
      `SELECT pc.id, pc.site_id, s.name as site_name, pc.name, pc.sequence_no
       FROM patrol_checkpoints pc
       JOIN client_sites s ON s.id = pc.site_id
       WHERE s.client_id = ?${filter.clause}${siteClause}
       ORDER BY s.name ASC, pc.sequence_no ASC`,
    )
    .all(...params);

  const logs = await db
    .prepare(
      `SELECT pl.id, pl.checkpoint_id, pc.name as checkpoint_name, pc.site_id, s.name as site_name,
              pl.employee_id, e.full_name as employee_name, e.employee_code, pl.scanned_at, pl.notes
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       JOIN client_sites s ON s.id = pc.site_id
       JOIN employees e ON e.id = pl.employee_id
       WHERE s.client_id = ?${filter.clause}${siteClause}
       ORDER BY pl.scanned_at DESC
       LIMIT 200`,
    )
    .all(...params);

  return c.json({ checkpoints, logs });
});

clientOperationsIncidentRoutes.get("/operations/inspections", requireClientPerm("client.operations.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  if (siteId && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const filter = siteFilterSql(ctx, "si.site_id");
  const siteClause = siteId ? " AND si.site_id = ?" : "";
  const params: any[] = [ctx.clientId, ...filter.params];
  if (siteId) params.push(siteId);

  const inspections = await db
    .prepare(
      `SELECT si.id, si.site_id, s.name as site_name, si.findings,
              si.uniform_compliant, si.equipment_compliant, si.created_at,
              sup.full_name as supervisor_name
       FROM site_inspections si
       JOIN client_sites s ON s.id = si.site_id
       LEFT JOIN employees sup ON sup.id = si.supervisor_id
       WHERE s.client_id = ? AND COALESCE(si.status, 'submitted') = 'submitted' AND COALESCE(si.client_visible, 1) = 1${filter.clause}${siteClause}
       ORDER BY si.created_at DESC
       LIMIT 100`,
    )
    .all(...params);

  const caFilter = siteFilterSql(ctx, "ca.site_id");
  const correctiveActions = await db
    .prepare(
      `SELECT ca.id, ca.action_code, ca.site_id, s.name as site_name, ca.issue,
              ca.priority, ca.due_date, ca.resolution_notes, ca.status, ca.created_at
       FROM corrective_actions ca
       JOIN client_sites s ON s.id = ca.site_id
       WHERE s.client_id = ?${caFilter.clause}
       ORDER BY ca.created_at DESC
       LIMIT 100`,
    )
    .all(ctx.clientId, ...caFilter.params);

  const reqFilter = siteFilterSql(ctx, "cir.site_id");
  const inspectionRequests = await db
    .prepare(
      `SELECT cir.*, s.name as site_name
       FROM client_inspection_requests cir
       JOIN client_sites s ON s.id = cir.site_id
       WHERE cir.client_id = ?${reqFilter.clause}
       ORDER BY cir.created_at DESC`,
    )
    .all(ctx.clientId, ...reqFilter.params);

  return c.json({ inspections, correctiveActions, inspectionRequests });
});

const inspectionReqSchema = z.object({
  siteId: z.string().min(1),
  reason: z.string().min(4).max(500),
  preferredDate: z.string().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

clientOperationsIncidentRoutes.post("/operations/inspections/request", requireClientPerm("client.requests.create"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = inspectionReqSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
  const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  const reqId = id("cir_");
  await db.prepare(
    `INSERT INTO client_inspection_requests (id, client_id, site_id, requested_by, reason, preferred_date, notes, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted')`,
  ).run(reqId, ctx.clientId, d.siteId, actor.id, d.reason.trim(), d.preferredDate || null, d.notes?.trim() || null);

  await auditExtended({
    actorUserId: actor.id,
    action: "client_inspection_requested",
    entityType: "client_inspection_request",
    entityId: reqId,
    newValue: { clientId: ctx.clientId, siteId: d.siteId },
  });

  return c.json({ id: reqId, status: "submitted" }, 201);
});

// ─── Module 14: Incidents & Emergencies ──────────────────────────────────────

clientOperationsIncidentRoutes.get("/incidents", requireClientPerm("client.incidents.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  if (siteId && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const filter = siteFilterSql(ctx, "i.site_id");
  const siteClause = siteId ? " AND i.site_id = ?" : "";
  const params: any[] = [ctx.clientId, ...filter.params];
  if (siteId) params.push(siteId);

  const incidents = await db
    .prepare(
      `SELECT i.id, i.incident_code, i.site_id, s.name as site_name, i.category, i.severity,
              i.description, i.status, i.is_emergency, i.resolution_notes, i.delivery_status,
              i.created_at, i.updated_at
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE s.client_id = ? AND COALESCE(i.client_visible, 1) = 1${filter.clause}${siteClause}
       ORDER BY i.created_at DESC
       LIMIT 200`,
    )
    .all(...params);

  return c.json({ incidents });
});

const incidentCreateSchema = z.object({
  siteId: z.string().min(1),
  category: z.string().min(2).max(80),
  severity: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  description: z.string().min(4).max(2000),
  isEmergency: z.boolean().optional().default(false),
});

clientOperationsIncidentRoutes.post("/incidents", requireClientPerm("client.incidents.create"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = incidentCreateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
  const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  const incId = id("inc_");
  const incCode = `${d.isEmergency ? "EMG" : "INC"}-${Date.now().toString(36).toUpperCase().slice(-6)}`;

  await db.prepare(
    `INSERT INTO incidents (
       id, incident_code, site_id, reporter_user_id, category, severity, description,
       status, is_emergency, delivery_status, client_visible
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'reported', ?, 'queued', 1)`,
  ).run(incId, incCode, d.siteId, actor.id, d.category.trim(), d.isEmergency ? "critical" : d.severity, d.description.trim(), d.isEmergency ? 1 : 0);

  await auditExtended({
    actorUserId: actor.id,
    action: d.isEmergency ? "client_emergency_alert_triggered" : "client_incident_reported",
    entityType: "incident",
    entityId: incId,
    newValue: { incident_code: incCode, siteId: d.siteId, isEmergency: d.isEmergency },
  });

  return c.json({ id: incId, incident_code: incCode, status: "reported", delivery_status: "queued" }, 201);
});
