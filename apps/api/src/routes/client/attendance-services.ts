import { Hono } from "hono";
import { z } from "zod";
import { db, id } from "../../db/index.js";
import { assertSiteAllowed, requireClientPerm, siteFilterSql } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";

export const clientAttendanceServiceRoutes = new Hono();

// ─── Module 10: Attendance & Discrepancies ────────────────────────────────────

clientAttendanceServiceRoutes.get("/attendance", requireClientPerm("client.attendance.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  if (siteId && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const from = c.req.query("from") || new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const to = c.req.query("to") || new Date().toISOString().slice(0, 10);

  const filter = siteFilterSql(ctx, "a.site_id");
  const siteClause = siteId ? " AND a.site_id = ?" : "";
  const params: any[] = [ctx.clientId, from, to, ...filter.params];
  if (siteId) params.push(siteId);

  const records = await db
    .prepare(
      `SELECT a.id, a.employee_id, e.full_name, e.employee_code, e.designation,
              a.site_id, s.name as site_name, a.type, a.recorded_at,
              a.validation_status, a.qr_verified, a.late_minutes, a.overtime_minutes
       FROM attendance a
       JOIN client_sites s ON s.id = a.site_id
       JOIN employees e ON e.id = a.employee_id
       WHERE s.client_id = ? AND substr(a.recorded_at, 1, 10) BETWEEN ? AND ?${filter.clause}${siteClause}
       ORDER BY a.recorded_at DESC
       LIMIT 300`,
    )
    .all(...params) as any[];

  const dFilter = siteFilterSql(ctx, "cad.site_id");
  const disputes = await db
    .prepare(
      `SELECT cad.*, s.name as site_name, e.full_name as employee_name, e.employee_code
       FROM client_attendance_disputes cad
       JOIN client_sites s ON s.id = cad.site_id
       JOIN employees e ON e.id = cad.employee_id
       WHERE cad.client_id = ?${dFilter.clause}
       ORDER BY cad.created_at DESC
       LIMIT 100`,
    )
    .all(ctx.clientId, ...dFilter.params);

  const today = new Date().toISOString().slice(0, 10);
  const presentToday = new Set(
    records
      .filter((r) => String(r.recorded_at).startsWith(today) && r.type === "check_in" && r.validation_status === "validated")
      .map((r) => r.employee_id),
  ).size;
  const lateToday = records.filter((r) => String(r.recorded_at).startsWith(today) && (r.late_minutes || 0) > 0).length;

  return c.json({
    records,
    disputes,
    summary: {
      totalRecords: records.length,
      presentToday,
      lateToday,
      openDisputes: (disputes as any[]).filter((d) => d.status === "open").length,
    },
  });
});

const disputeSchema = z.object({
  siteId: z.string().min(1),
  attendanceId: z.string().optional().nullable(),
  employeeId: z.string().min(1),
  shiftDate: z.string().min(4),
  discrepancyType: z.enum(["missing_checkin", "wrong_time", "early_departure", "absent_marked", "other"]).default("wrong_time"),
  description: z.string().min(4).max(1000),
  evidenceUrl: z.string().max(400).optional().nullable(),
});

clientAttendanceServiceRoutes.post("/attendance/disputes", requireClientPerm("client.attendance.dispute"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = disputeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
  const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  const disputeId = id("cad_");
  await db.prepare(
    `INSERT INTO client_attendance_disputes (
       id, client_id, site_id, attendance_id, employee_id, shift_date,
       discrepancy_type, description, evidence_url, reported_by, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
  ).run(
    disputeId,
    ctx.clientId,
    d.siteId,
    d.attendanceId || null,
    d.employeeId,
    d.shiftDate,
    d.discrepancyType,
    d.description.trim(),
    d.evidenceUrl?.trim() || null,
    actor.id,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: "client_attendance_dispute_created",
    entityType: "client_attendance_dispute",
    entityId: disputeId,
    newValue: { clientId: ctx.clientId, siteId: d.siteId, discrepancyType: d.discrepancyType },
  });

  return c.json({ id: disputeId, status: "open" }, 201);
});

// ─── Module 11: Service Requests ─────────────────────────────────────────────

clientAttendanceServiceRoutes.get("/service-requests", requireClientPerm("client.requests.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const filter = siteFilterSql(ctx, "sr.site_id");
  const requests = await db
    .prepare(
      `SELECT sr.*, s.name as site_name, u.full_name as created_by_name
       FROM service_requests sr
       LEFT JOIN client_sites s ON s.id = sr.site_id
       LEFT JOIN users u ON u.id = sr.created_by
       WHERE sr.client_id = ?${filter.clause}
       ORDER BY sr.created_at DESC`,
    )
    .all(ctx.clientId, ...filter.params);

  return c.json({ requests });
});

const serviceRequestSchema = z.object({
  siteId: z.string().optional().nullable(),
  requestType: z.string().min(2).max(80),
  description: z.string().min(4).max(1000),
  effectiveDate: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
});

clientAttendanceServiceRoutes.post("/service-requests", requireClientPerm("client.services.request"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = serviceRequestSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (d.siteId) {
    if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
    const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
    if (!site) return c.json({ error: "Site not found" }, 404);
  }

  const srId = id("sr_");
  const requestCode = `SR-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO service_requests (
       id, request_code, client_id, site_id, request_type, description,
       effective_date, priority, approval_status, created_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
  ).run(
    srId,
    requestCode,
    ctx.clientId,
    d.siteId || null,
    d.requestType.trim(),
    d.description.trim(),
    d.effectiveDate || null,
    d.priority,
    actor.id,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: "client_service_request_created",
    entityType: "service_request",
    entityId: srId,
    newValue: { requestCode, clientId: ctx.clientId, requestType: d.requestType },
  });

  return c.json({ id: srId, request_code: requestCode, approval_status: "pending" }, 201);
});

// ─── Module 12: Replacements ─────────────────────────────────────────────────

clientAttendanceServiceRoutes.get("/replacements", requireClientPerm("client.attendance.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const filter = siteFilterSql(ctx, "rr.site_id");
  const replacements = await db
    .prepare(
      `SELECT rr.*, s.name as site_name,
              ae.full_name as assigned_employee_name, ae.employee_code as assigned_employee_code
       FROM replacement_requests rr
       JOIN client_sites s ON s.id = rr.site_id
       LEFT JOIN employees ae ON ae.id = rr.assigned_employee_id
       WHERE s.client_id = ?${filter.clause}
       ORDER BY rr.created_at DESC`,
    )
    .all(ctx.clientId, ...filter.params);

  return c.json({ replacements });
});

const replacementSchema = z.object({
  siteId: z.string().min(1),
  shiftId: z.string().optional().nullable(),
  reason: z.string().min(4).max(1000),
});

clientAttendanceServiceRoutes.post("/replacements", requireClientPerm("client.replacements.request"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = replacementSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
  const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  if (d.shiftId) {
    const dup = await db
      .prepare(`SELECT id FROM replacement_requests WHERE site_id = ? AND shift_id = ? AND status = 'open'`)
      .get(d.siteId, d.shiftId);
    if (dup) {
      return c.json({ error: "An open replacement request already exists for this shift" }, 409);
    }
  }

  const rrId = id("rr_");
  await db.prepare(
    `INSERT INTO replacement_requests (id, site_id, shift_id, reason, status) VALUES (?, ?, ?, ?, 'open')`,
  ).run(rrId, d.siteId, d.shiftId || null, d.reason.trim());

  await auditExtended({
    actorUserId: actor.id,
    action: "client_replacement_requested",
    entityType: "replacement_request",
    entityId: rrId,
    newValue: { clientId: ctx.clientId, siteId: d.siteId, shiftId: d.shiftId },
  });

  return c.json({ id: rrId, status: "open" }, 201);
});
