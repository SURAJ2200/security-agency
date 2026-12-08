import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const cmsAdminRoutes = new Hono();
export const commAdminRoutes = new Hono();

function sanitizeRichText(input: string): string {
  return input
    .replaceAll(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replaceAll(/on\w+\s*=\s*(['"]).*?\1/gi, "")
    .replaceAll(/javascript:/gi, "");
}

// Public-ready published-only CMS retrieval (still behind auth unless explicitly opened on /api/public)
cmsAdminRoutes.get("/published", requireAuth, async (c) => {
  const section = c.req.query("section");
  let sql = `SELECT id, section_type, slug, title, summary, body_json, is_demo, version_number, published_at FROM cms_items WHERE status = 'published'`;
  const params: unknown[] = [];
  if (section) {
    sql += ` AND section_type = ?`;
    params.push(section);
  }
  sql += ` ORDER BY updated_at DESC`;
  return c.json({ items: await db.prepare(sql).all(...params) });
});

cmsAdminRoutes.use("*", requireAuth, requireAdmin);
commAdminRoutes.use("*", requireAuth, requireAdmin);

cmsAdminRoutes.get("/items", requirePermission("cms", "view"), async (c) => {
  const section = c.req.query("section");
  let sql = `SELECT * FROM cms_items WHERE 1=1`;
  const params: unknown[] = [];
  if (section) {
    sql += ` AND section_type = ?`;
    params.push(section);
  }
  sql += ` ORDER BY updated_at DESC`;
  return c.json({ items: await db.prepare(sql).all(...params) });
});

cmsAdminRoutes.post("/items", requirePermission("cms", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    sectionType: string;
    slug: string;
    title: string;
    summary?: string;
    bodyJson?: Record<string, unknown>;
    isDemo?: boolean;
  };
  if (!body.sectionType || !body.slug || !body.title) {
    return c.json({ error: "sectionType, slug, and title are required" }, 400);
  }
  const itemId = id("cms_");
  const safeTitle = sanitizeRichText(body.title);
  const safeSummary = body.summary ? sanitizeRichText(body.summary) : null;
  const safeJson = sanitizeRichText(JSON.stringify(body.bodyJson || {}));

  await db.prepare(
    `INSERT INTO cms_items (id, section_type, slug, title, summary, body_json, is_demo, status, version_number, created_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?)
     ON CONFLICT(section_type, slug) DO UPDATE SET
       title = excluded.title,
       summary = excluded.summary,
       body_json = excluded.body_json,
       version_number = cms_items.version_number + 1,
       updated_at = excluded.updated_at`,
  ).run(
    itemId,
    body.sectionType,
    body.slug.toLowerCase(),
    safeTitle,
    safeSummary,
    safeJson,
    body.isDemo ? 1 : 0,
    user.id,
    nowIso(),
  );

  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_saved",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
    newValue: { sectionType: body.sectionType, slug: body.slug },
  });
  return c.json({ id: itemId, status: "draft" }, 201);
});

cmsAdminRoutes.post("/items/:id/publish", requirePermission("cms", "publish"), async (c) => {
  const user = c.get("user");
  const itemId = c.req.param("id");
  const item = await db.prepare(`SELECT id FROM cms_items WHERE id = ?`).get(itemId);
  if (!item) return c.json({ error: "CMS item not found" }, 404);
  await db.prepare(`UPDATE cms_items SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?`).run(
    nowIso(),
    nowIso(),
    itemId,
  );
  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_published",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true, status: "published" });
});

cmsAdminRoutes.post("/items/:id/unpublish", requirePermission("cms", "publish"), async (c) => {
  await db.prepare(`UPDATE cms_items SET status = 'draft', updated_at = ? WHERE id = ?`).run(nowIso(), c.req.param("id"));
  return c.json({ ok: true, status: "draft" });
});

// --- Communications ---
commAdminRoutes.get("/announcements", requirePermission("communications", "view"), async (c) => {
  const user = c.get("user");
  return c.json({
    announcements: await db
      .prepare(`SELECT * FROM announcements WHERE organization_id = ? ORDER BY created_at DESC`)
      .all(user.organization_id),
  });
});

commAdminRoutes.post("/announcements", requirePermission("communications", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    title: string;
    message: string;
    audienceRole?: string;
    priority?: string;
  };
  if (!body.title || !body.message) return c.json({ error: "title and message required" }, 400);
  const aId = id("ann_");
  await db.prepare(
    `INSERT INTO announcements (id, organization_id, title, message, audience_role, priority, status)
     VALUES (?, ?, ?, ?, ?, ?, 'draft')`,
  ).run(aId, user.organization_id, body.title, body.message, body.audienceRole || "all", body.priority || "normal");
  return c.json({ id: aId }, 201);
});

commAdminRoutes.post("/announcements/:id/publish", requirePermission("communications", "publish"), async (c) => {
  await db.prepare(`UPDATE announcements SET status = 'published', published_at = ? WHERE id = ?`).run(nowIso(), c.req.param("id"));
  return c.json({ ok: true });
});

commAdminRoutes.get("/templates", requirePermission("communications", "view"), async (c) => {
  return c.json({ templates: await db.prepare(`SELECT * FROM message_templates ORDER BY name`).all() });
});

commAdminRoutes.post("/templates", requirePermission("communications", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    code: string;
    channel: "email" | "sms" | "whatsapp" | "in_app";
    name: string;
    subject?: string;
    body: string;
  };
  if (!body.code || !body.channel || !body.name || !body.body) {
    return c.json({ error: "code, channel, name, and body required" }, 400);
  }
  const tId = id("tpl_");
  await db.prepare(
    `INSERT INTO message_templates (id, code, channel, name, subject, body) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(tId, body.code.toUpperCase(), body.channel, body.name, body.subject ?? null, body.body);
  return c.json({ id: tId }, 201);
});

commAdminRoutes.get("/delivery-logs", requirePermission("communications", "view"), async (c) => {
  const logs = await db.prepare(`SELECT * FROM notification_deliveries ORDER BY created_at DESC LIMIT 100`).all();
  return c.json({
    logs,
    notice: "Development adapters log delivery attempts honestly without claiming live carrier delivery.",
  });
});
