import { PORTAL_BY_ROLE } from "@sentricore/shared";
import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { emailService } from "../services/email/email-service.js";
import { dispatchNotifications } from "../services/notifications.js";

export const siteUpdateRoutes = new Hono();

const siteUpdateInputSchema = z.object({
  title: z.string().min(3).max(200),
  summary: z.string().max(400).optional().nullable(),
  body: z.string().min(5).max(10000),
  category: z.enum(["feature", "security", "policy", "maintenance", "operational", "general"]).default("feature"),
  priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
  audienceMode: z.enum(["all", "roles", "portal"]).default("all"),
  targetRoles: z.array(z.string()).default([]),
  sendEmail: z.boolean().default(false),
  publishNow: z.boolean().default(false),
});

interface SiteUpdateRow {
  id: string;
  organization_id: string;
  title: string;
  summary: string | null;
  body: string;
  category: string;
  priority: string;
  audience_mode: string;
  target_roles_json: string;
  send_email: number;
  email_sent_at: string | null;
  status: string;
  published_at: string | null;
  published_by: string | null;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

function parseTargetList(json: string): string[] {
  try {
    const arr = JSON.parse(json || "[]");
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

function formatSiteUpdate(row: SiteUpdateRow) {
  return {
    id: row.id,
    organizationId: row.organization_id,
    title: row.title,
    summary: row.summary,
    body: row.body,
    category: row.category,
    priority: row.priority,
    audienceMode: row.audience_mode,
    targetRoles: parseTargetList(row.target_roles_json),
    sendEmail: Number(row.send_email) === 1,
    emailSentAt: row.email_sent_at,
    status: row.status,
    publishedAt: row.published_at,
    publishedBy: row.published_by,
    archivedAt: row.archived_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function matchesAudience(user: { role: string; portal_access?: string | null }, row: SiteUpdateRow): boolean {
  if (row.audience_mode === "all") return true;
  const targets = parseTargetList(row.target_roles_json);
  if (targets.length === 0) return false;

  if (row.audience_mode === "portal") {
    const portal = (PORTAL_BY_ROLE as Record<string, string>)[user.role] || user.portal_access || "employee";
    return targets.includes(portal);
  }
  return targets.includes(user.role);
}

async function resolveTargetUsers(update: SiteUpdateRow) {
  const activeUsers = (await db
    .prepare(
      `SELECT id, email, full_name, role, portal_access, is_demo
       FROM users
       WHERE organization_id = ? AND is_active = 1`,
    )
    .all(update.organization_id)) as Array<{
    id: string;
    email: string;
    full_name: string;
    role: string;
    portal_access: string | null;
    is_demo: number;
  }>;

  return activeUsers.filter((u) => matchesAudience(u, update));
}

async function publishSiteUpdateInternal(input: {
  update: SiteUpdateRow;
  actor: { id: string; organization_id: string | null };
  overrideSendEmail?: boolean;
}) {
  const now = nowIso();
  const update = input.update;
  const shouldSendEmail =
    input.overrideSendEmail !== undefined ? input.overrideSendEmail : Number(update.send_email) === 1;

  const recipients = await resolveTargetUsers(update);

  await db
    .prepare(
      `UPDATE site_updates
       SET status = 'published',
           published_at = COALESCE(published_at, ?),
           published_by = COALESCE(published_by, ?),
           send_email = CASE WHEN ? = 1 THEN 1 ELSE send_email END,
           updated_at = ?
       WHERE id = ?`,
    )
    .run(now, input.actor.id, shouldSendEmail ? 1 : 0, now, update.id);

  // Deduplicated in-app notifications into the unified notifications bell
  if (recipients.length > 0) {
    await dispatchNotifications(
      recipients.map((u) => ({
        userId: u.id,
        title: update.title,
        body: update.summary?.trim() || update.body.slice(0, 180),
        category: "site_update",
        dedupeKey: `site_update:${update.id}:user:${u.id}`,
        meta: {
          siteUpdateId: update.id,
          category: update.category,
          priority: update.priority,
        },
      })),
    );
  }

  let emailSummary = { sent: 0, suppressed: 0, unconfigured: 0, failed: 0, alreadySent: Boolean(update.email_sent_at) };

  // Optional explicit email opt-in only once per update unless never sent
  if (shouldSendEmail && !update.email_sent_at) {
    const appBaseUrl = await emailService.getAppBaseUrl(update.organization_id);
    for (const u of recipients) {
      const portal = (PORTAL_BY_ROLE as Record<string, string>)[u.role] || u.portal_access || "employee";
      const portalUrl =
        portal === "admin"
          ? `${appBaseUrl}/app/admin/dashboard`
          : portal === "client"
            ? `${appBaseUrl}/app/client/dashboard`
            : portal === "supervisor"
              ? `${appBaseUrl}/app/supervisor/dashboard`
              : `${appBaseUrl}/app/employee/dashboard`;

      const res = await emailService.sendTemplatedEmail({
        organizationId: update.organization_id,
        userId: u.id,
        category: "site_update",
        templateKey: "site_update",
        to: u.email,
        recipientName: u.full_name,
        idempotencyKey: `site_update:${update.id}:email:${u.id}`,
        createdBy: input.actor.id,
        dataScope: u.is_demo === 1 ? "test" : "production",
        metadata: { siteUpdateId: update.id },
        variables: {
          recipientName: u.full_name,
          updateTitle: update.title,
          updateSummary: update.summary?.trim() || "",
          updateBody: update.body,
          updateCategory: update.category,
          updatePriority: update.priority,
          publishedAt: new Date(now).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST",
          portalUrl,
        },
      });
      if (res.ok) emailSummary.sent++;
      else if (res.status === "suppressed") emailSummary.suppressed++;
      else if (res.status === "unconfigured") emailSummary.unconfigured++;
      else emailSummary.failed++;
    }

    await db
      .prepare(`UPDATE site_updates SET email_sent_at = ?, updated_at = ? WHERE id = ?`)
      .run(now, now, update.id);
  }

  await auditExtended({
    actorUserId: input.actor.id,
    action: "site_update_published",
    entityType: "site_update",
    entityId: update.id,
    organizationId: update.organization_id,
    newValue: {
      inAppRecipients: recipients.length,
      sendEmail: shouldSendEmail,
      emailSummary,
    },
  });

  const refreshed = (await db
    .prepare(`SELECT * FROM site_updates WHERE id = ?`)
    .get(update.id)) as SiteUpdateRow;

  return {
    update: formatSiteUpdate(refreshed),
    notificationsDispatched: recipients.length,
    emailSummary,
  };
}

// =========================================================================
// Admin Site Updates Management (RBAC: communications module)
// =========================================================================

siteUpdateRoutes.get("/admin", requirePermission("communications", "view"), async (c) => {
  const actor = c.get("user");
  const status = c.req.query("status") || "all";
  const category = c.req.query("category") || "all";
  const search = (c.req.query("search") || "").trim().toLowerCase();
  const page = Math.max(1, Number(c.req.query("page") || 1));
  const pageSize = Math.min(100, Math.max(1, Number(c.req.query("pageSize") || 25)));
  const offset = (page - 1) * pageSize;

  const where = ["s.organization_id = ?"];
  const params: unknown[] = [actor.organization_id];
  if (status !== "all") {
    where.push("s.status = ?");
    params.push(status);
  }
  if (category !== "all") {
    where.push("s.category = ?");
    params.push(category);
  }
  if (search) {
    where.push("(LOWER(s.title) LIKE ? OR LOWER(COALESCE(s.summary, '')) LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereSql = where.join(" AND ");
  const countRow = (await db
    .prepare(`SELECT COUNT(*)::int AS total FROM site_updates s WHERE ${whereSql}`)
    .get(...params)) as { total: number } | undefined;

  const rows = (await db
    .prepare(
      `SELECT s.*,
              (SELECT COUNT(*)::int FROM site_update_reads r WHERE r.site_update_id = s.id AND r.read_at IS NOT NULL) AS read_count
       FROM site_updates s
       WHERE ${whereSql}
       ORDER BY COALESCE(s.published_at, s.created_at) DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pageSize, offset)) as Array<SiteUpdateRow & { read_count?: number }>;

  return c.json({
    items: rows.map((r) => ({ ...formatSiteUpdate(r), readCount: Number(r.read_count || 0) })),
    total: Number(countRow?.total || 0),
    page,
    pageSize,
  });
});

siteUpdateRoutes.post("/admin", requirePermission("communications", "create"), async (c) => {
  const actor = c.get("user");
  const parsed = siteUpdateInputSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const d = parsed.data;
  const updateId = id("supd_");
  const now = nowIso();

  await db
    .prepare(
      `INSERT INTO site_updates
       (id, organization_id, title, summary, body, category, priority, audience_mode, target_roles_json,
        send_email, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
    )
    .run(
      updateId,
      actor.organization_id,
      d.title.trim(),
      d.summary?.trim() || null,
      d.body.trim(),
      d.category,
      d.priority,
      d.audienceMode,
      JSON.stringify(d.targetRoles),
      d.sendEmail ? 1 : 0,
      actor.id,
      now,
      now,
    );

  const created = (await db.prepare(`SELECT * FROM site_updates WHERE id = ?`).get(updateId)) as SiteUpdateRow;
  if (d.publishNow) {
    const pub = await publishSiteUpdateInternal({ update: created, actor, overrideSendEmail: d.sendEmail });
    return c.json(pub, 201);
  }

  return c.json({ update: formatSiteUpdate(created) }, 201);
});

siteUpdateRoutes.put("/admin/:id", requirePermission("communications", "edit"), async (c) => {
  const actor = c.get("user");
  const updateId = c.req.param("id");
  const existing = (await db
    .prepare(`SELECT * FROM site_updates WHERE id = ? AND organization_id = ? LIMIT 1`)
    .get(updateId, actor.organization_id)) as SiteUpdateRow | undefined;
  if (!existing) return c.json({ error: "Site update not found" }, 404);

  const parsed = siteUpdateInputSchema.partial().safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const d = parsed.data;
  const now = nowIso();
  await db
    .prepare(
      `UPDATE site_updates
       SET title = ?, summary = ?, body = ?, category = ?, priority = ?,
           audience_mode = ?, target_roles_json = ?, send_email = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?`,
    )
    .run(
      d.title?.trim() || existing.title,
      d.summary !== undefined ? d.summary?.trim() || null : existing.summary,
      d.body?.trim() || existing.body,
      d.category || existing.category,
      d.priority || existing.priority,
      d.audienceMode || existing.audience_mode,
      d.targetRoles ? JSON.stringify(d.targetRoles) : existing.target_roles_json,
      d.sendEmail !== undefined ? (d.sendEmail ? 1 : 0) : existing.send_email,
      now,
      existing.id,
      actor.organization_id,
    );

  const updated = (await db.prepare(`SELECT * FROM site_updates WHERE id = ?`).get(existing.id)) as SiteUpdateRow;
  return c.json({ update: formatSiteUpdate(updated) });
});

siteUpdateRoutes.post("/admin/:id/publish", requirePermission("communications", "publish"), async (c) => {
  const actor = c.get("user");
  const updateId = c.req.param("id");
  const existing = (await db
    .prepare(`SELECT * FROM site_updates WHERE id = ? AND organization_id = ? LIMIT 1`)
    .get(updateId, actor.organization_id)) as SiteUpdateRow | undefined;
  if (!existing) return c.json({ error: "Site update not found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as { sendEmail?: boolean };
  const result = await publishSiteUpdateInternal({
    update: existing,
    actor,
    overrideSendEmail: body.sendEmail,
  });
  return c.json(result);
});

siteUpdateRoutes.post("/admin/:id/archive", requirePermission("communications", "edit"), async (c) => {
  const actor = c.get("user");
  const updateId = c.req.param("id");
  const now = nowIso();
  const updated = await db
    .prepare(
      `UPDATE site_updates
       SET status = 'archived', archived_at = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?
       RETURNING *`,
    )
    .get(now, now, updateId, actor.organization_id) as SiteUpdateRow | undefined;
  if (!updated) return c.json({ error: "Site update not found" }, 404);

  await auditExtended({
    actorUserId: actor.id,
    action: "site_update_archived",
    entityType: "site_update",
    entityId: updated.id,
    organizationId: actor.organization_id,
  });
  return c.json({ update: formatSiteUpdate(updated) });
});

// =========================================================================
// Authenticated User Endpoints (All portals: Admin, Client, Supervisor, Employee)
// =========================================================================

siteUpdateRoutes.get("/", requireAuth, async (c) => {
  const user = c.get("user");
  const rows = (await db
    .prepare(
      `SELECT s.*, r.read_at, r.acknowledged_at
       FROM site_updates s
       LEFT JOIN site_update_reads r ON r.site_update_id = s.id AND r.user_id = ?
       WHERE s.organization_id = ? AND s.status = 'published'
       ORDER BY COALESCE(s.published_at, s.created_at) DESC
       LIMIT 50`,
    )
    .all(user.id, user.organization_id)) as Array<
    SiteUpdateRow & { read_at: string | null; acknowledged_at: string | null }
  >;

  const visible = rows.filter((r) => matchesAudience(user, r));
  const items = visible.map((r) => ({
    ...formatSiteUpdate(r),
    readAt: r.read_at,
    acknowledgedAt: r.acknowledged_at,
  }));

  return c.json({
    items,
    unreadCount: items.filter((i) => !i.readAt).length,
  });
});

siteUpdateRoutes.post("/:id/read", requireAuth, async (c) => {
  const user = c.get("user");
  const updateId = c.req.param("id");
  const update = (await db
    .prepare(`SELECT * FROM site_updates WHERE id = ? AND organization_id = ? AND status = 'published' LIMIT 1`)
    .get(updateId, user.organization_id)) as SiteUpdateRow | undefined;

  if (!update || !matchesAudience(user, update)) {
    return c.json({ error: "Site update not found" }, 404);
  }

  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO site_update_reads (id, site_update_id, user_id, read_at, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (site_update_id, user_id) DO UPDATE SET
         read_at = COALESCE(site_update_reads.read_at, EXCLUDED.read_at)`,
    )
    .run(id("sur_"), update.id, user.id, now, now);

  await db
    .prepare(
      `UPDATE notifications
       SET read_at = COALESCE(read_at, ?)
       WHERE user_id = ? AND dedupe_key = ?`,
    )
    .run(now, user.id, `site_update:${update.id}:user:${user.id}`);

  return c.json({ ok: true, readAt: now });
});

siteUpdateRoutes.post("/:id/acknowledge", requireAuth, async (c) => {
  const user = c.get("user");
  const updateId = c.req.param("id");
  const update = (await db
    .prepare(`SELECT * FROM site_updates WHERE id = ? AND organization_id = ? AND status = 'published' LIMIT 1`)
    .get(updateId, user.organization_id)) as SiteUpdateRow | undefined;

  if (!update || !matchesAudience(user, update)) {
    return c.json({ error: "Site update not found" }, 404);
  }

  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO site_update_reads (id, site_update_id, user_id, read_at, acknowledged_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (site_update_id, user_id) DO UPDATE SET
         read_at = COALESCE(site_update_reads.read_at, EXCLUDED.read_at),
         acknowledged_at = COALESCE(site_update_reads.acknowledged_at, EXCLUDED.acknowledged_at)`,
    )
    .run(id("sur_"), update.id, user.id, now, now, now);

  await db
    .prepare(
      `UPDATE notifications
       SET read_at = COALESCE(read_at, ?),
           acknowledged_at = COALESCE(acknowledged_at, ?)
       WHERE user_id = ? AND dedupe_key = ?`,
    )
    .run(now, now, user.id, `site_update:${update.id}:user:${user.id}`);

  return c.json({ ok: true, acknowledgedAt: now });
});
