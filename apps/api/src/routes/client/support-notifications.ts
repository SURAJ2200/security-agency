import { getSoonestAnnouncementBoundary, isAnnouncementLiveAt } from "@sentricore/shared";
import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../../db/index.js";
import { assertSiteAllowed, requireClientPerm, siteFilterSql } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";

export const clientSupportNotificationRoutes = new Hono();

// ─── Module 16: Support, Complaints & Help Center ────────────────────────────

clientSupportNotificationRoutes.get("/support", requireClientPerm("client.support.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const filter = siteFilterSql(ctx, "c.site_id");

  const result = await db.prepare(`
    SELECT
      (
        SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json)
        FROM (
          SELECT c.*, s.name AS site_name,
            u.full_name AS raised_by_name
          FROM complaints c
          LEFT JOIN client_sites s ON s.id = c.site_id
          LEFT JOIN users u ON u.id = c.raised_by
          WHERE c.client_id = ?${filter.clause}
        ) q
      ) AS complaints,
      (
        SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json)
        FROM (
          SELECT t.*, u.full_name AS raised_by_name
          FROM support_tickets t
          LEFT JOIN users u ON u.id = t.raised_by
          WHERE t.client_id = ?
        ) q
      ) AS tickets
  `).get(ctx.clientId, ...filter.params, ctx.clientId) as any;

  const complaints = result?.complaints ?? [];
  const tickets = result?.tickets ?? [];

  return c.json({ complaints, tickets });
});

const complaintSchema = z.object({
  siteId: z.string().optional().nullable(),
  subject: z.string().min(3).max(200),
  description: z.string().min(4).max(2000),
  severity: z.enum(["low", "medium", "high", "critical"]).default("medium"),
});

clientSupportNotificationRoutes.post("/complaints", requireClientPerm("client.support.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = complaintSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (d.siteId && !await assertSiteAllowed(ctx, d.siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const cmpId = id("cmp_");
  await db.prepare(
    `INSERT INTO complaints (id, client_id, site_id, raised_by, subject, description, severity, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
  ).run(cmpId, ctx.clientId, d.siteId || null, actor.id, d.subject.trim(), d.description.trim(), d.severity);

  await auditExtended({
    actorUserId: actor.id,
    action: "client_complaint_created",
    entityType: "complaint",
    entityId: cmpId,
    newValue: { clientId: ctx.clientId, subject: d.subject },
  });

  return c.json({ id: cmpId, status: "open" }, 201);
});

const ticketSchema = z.object({
  subject: z.string().min(3).max(200),
  body: z.string().min(4).max(2000),
});

clientSupportNotificationRoutes.post("/tickets", requireClientPerm("client.support.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = ticketSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const tktId = id("tkt_");
  await db.prepare(
    `INSERT INTO support_tickets (id, client_id, raised_by, subject, body, status)
     VALUES (?, ?, ?, ?, ?, 'open')`,
  ).run(tktId, ctx.clientId, actor.id, parsed.data.subject.trim(), parsed.data.body.trim());

  return c.json({ id: tktId, status: "open" }, 201);
});

clientSupportNotificationRoutes.get("/tickets/:id/messages", requireClientPerm("client.support.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const ticketId = c.req.param("id") ?? "";
  const ticket = await db
    .prepare(`SELECT * FROM support_tickets WHERE id = ? AND client_id = ?`)
    .get(ticketId, ctx.clientId);
  if (!ticket) return c.json({ error: "Ticket not found" }, 404);

  // Strictly exclude internal SentriCore staff notes (is_internal = 1)
  const messages = await db
    .prepare(
      `SELECT tm.id, tm.ticket_id, tm.sender_user_id, tm.message, tm.created_at,
              u.full_name as sender_name, u.role as sender_role
       FROM ticket_messages tm
       LEFT JOIN users u ON u.id = tm.sender_user_id
       WHERE tm.ticket_id = ? AND COALESCE(tm.is_internal, 0) = 0
       ORDER BY tm.created_at ASC`,
    )
    .all(ticketId);

  return c.json({ ticket, messages });
});

const ticketMsgSchema = z.object({
  message: z.string().min(1).max(2000),
});

clientSupportNotificationRoutes.post("/tickets/:id/messages", requireClientPerm("client.support.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const ticketId = c.req.param("id") ?? "";
  const parsed = ticketMsgSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const ticket = await db
    .prepare(`SELECT id FROM support_tickets WHERE id = ? AND client_id = ?`)
    .get(ticketId, ctx.clientId);
  if (!ticket) return c.json({ error: "Ticket not found" }, 404);

  const msgId = id("tm_");
  await db.prepare(
    `INSERT INTO ticket_messages (id, ticket_id, sender_user_id, message, is_internal)
     VALUES (?, ?, ?, ?, 0)`,
  ).run(msgId, ticketId, actor.id, parsed.data.message.trim());

  return c.json({ id: msgId }, 201);
});

// ─── Module 19: Notifications & Announcements ────────────────────────────────

clientSupportNotificationRoutes.get("/notifications", requireClientPerm("client.notifications.manage"), async (c) => {
  const user = c.get("user");
  const notifications = await db
    .prepare(
      `SELECT * FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
    )
    .all(user.id);

  const allPublished = (await db
    .prepare(
      `SELECT id, title, message, announcement_type, audience_role, target_location,
              priority, cta_label, cta_url, image_url, starts_at, ends_at, expires_at,
              status, is_enabled, published_at, created_at
       FROM announcements
       WHERE status = 'published'
         AND COALESCE(is_enabled, 1) = 1
         AND audience_role IN ('all', 'client', 'client_org_admin', 'client_site_manager')
         AND COALESCE(target_location, 'all') IN ('all', 'client_portal')
       ORDER BY COALESCE(starts_at, published_at, created_at) DESC
       LIMIT 40`,
    )
    .all()) as Array<Record<string, any>>;

  const nowMs = Date.now();
  const announcements = allPublished.filter((a) => isAnnouncementLiveAt(a, nowMs)).slice(0, 30);
  const nextBoundaryAt = getSoonestAnnouncementBoundary(allPublished, nowMs);
  const unreadCount = (notifications as any[]).filter((n) => !n.read_at).length;

  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({ notifications, announcements, unreadCount, nextBoundaryAt });
});

clientSupportNotificationRoutes.post("/notifications/:id/read", requireClientPerm("client.notifications.manage"), async (c) => {
  const user = c.get("user");
  const nid = c.req.param("id") ?? "";
  if (nid === "all") {
    await db.prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE user_id = ?`).run(nowIso(), user.id);
    return c.json({ ok: true });
  }
  const res = await db
    .prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?`)
    .run(nowIso(), nid, user.id);
  if (res.changes === 0) return c.json({ error: "Notification not found" }, 404);
  return c.json({ ok: true });
});
