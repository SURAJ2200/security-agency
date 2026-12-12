import { createClient } from "@supabase/supabase-js";
import { Hono } from "hono";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOCAL_MEDIA_DIR = resolve(__dirname, "../../uploads/public-media");
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const cmsAdminRoutes = new Hono();
export const commAdminRoutes = new Hono();

function sanitizeRichText(input: string): string {
  return input
    .replaceAll(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replaceAll(/on\w+\s*=\s*(['"]).*?\1/gi, "")
    .replaceAll(/javascript:/gi, "");
}

function detectImageType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

function getSupabaseStorageClient() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

// Public-ready published-only CMS retrieval (still behind auth unless explicitly opened on /api/public)
cmsAdminRoutes.get("/published", requireAuth, async (c) => {
  const section = c.req.query("section");
  let sql = `SELECT id, section_type, slug, title, summary, body_json, is_demo, COALESCE(display_order, 0) as display_order, version_number, published_at FROM cms_items WHERE status = 'published'`;
  const params: unknown[] = [];
  if (section) {
    sql += ` AND section_type = ?`;
    params.push(section);
  }
  sql += ` ORDER BY COALESCE(display_order, 0) ASC, updated_at DESC`;
  return c.json({ items: await db.prepare(sql).all(...params) });
});

cmsAdminRoutes.use("*", requireAuth, requireAdmin);
commAdminRoutes.use("*", requireAuth, requireAdmin);

cmsAdminRoutes.get("/overview", requirePermission("cms", "view"), async (c) => {
  const counts = (await db
    .prepare(
      `SELECT section_type, status, COUNT(*) as count
       FROM cms_items
       GROUP BY section_type, status`,
    )
    .all()) as Array<{ section_type: string; status: string; count: number }>;

  const recentHistory = await db
    .prepare(
      `SELECT id, action, entity_id, new_value, created_at
       FROM audit_logs
       WHERE entity_type = 'cms_item'
       ORDER BY created_at DESC
       LIMIT 15`,
    )
    .all();

  return c.json({ counts, recentHistory });
});

cmsAdminRoutes.get("/items", requirePermission("cms", "view"), async (c) => {
  const section = c.req.query("section");
  const status = c.req.query("status");
  const q = c.req.query("q")?.trim();
  let sql = `SELECT * FROM cms_items WHERE 1=1`;
  const params: unknown[] = [];
  if (section) {
    sql += ` AND section_type = ?`;
    params.push(section);
  }
  if (status && status !== "all") {
    sql += ` AND status = ?`;
    params.push(status);
  }
  if (q) {
    sql += ` AND (LOWER(title) LIKE LOWER(?) OR LOWER(slug) LIKE LOWER(?) OR LOWER(COALESCE(summary, '')) LIKE LOWER(?))`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY COALESCE(display_order, 0) ASC, updated_at DESC`;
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
    displayOrder?: number;
  };
  if (!body.sectionType || !body.slug || !body.title) {
    return c.json({ error: "sectionType, slug, and title are required" }, 400);
  }
  const cleanSlug = body.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleanSlug) {
    return c.json({ error: "Valid slug is required" }, 400);
  }

  const itemId = id("cms_");
  const safeTitle = sanitizeRichText(body.title.trim());
  const safeSummary = body.summary ? sanitizeRichText(body.summary.trim()) : null;
  const safeJson = sanitizeRichText(JSON.stringify(body.bodyJson || {}));
  const displayOrder = Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 0;

  await db.prepare(
    `INSERT INTO cms_items (id, section_type, slug, title, summary, body_json, is_demo, display_order, status, version_number, created_by, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?, ?)
     ON CONFLICT(section_type, slug) DO UPDATE SET
       title = excluded.title,
       summary = excluded.summary,
       body_json = excluded.body_json,
       is_demo = excluded.is_demo,
       display_order = excluded.display_order,
       updated_by = excluded.updated_by,
       version_number = cms_items.version_number + 1,
       updated_at = excluded.updated_at`,
  ).run(
    itemId,
    body.sectionType,
    cleanSlug,
    safeTitle,
    safeSummary,
    safeJson,
    body.isDemo ? 1 : 0,
    displayOrder,
    user.id,
    user.id,
    nowIso(),
  );

  const saved = (await db
    .prepare(`SELECT id, status FROM cms_items WHERE section_type = ? AND slug = ?`)
    .get(body.sectionType, cleanSlug)) as { id: string; status: string } | undefined;

  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_saved",
    entityType: "cms_item",
    entityId: saved?.id || itemId,
    organizationId: user.organization_id,
    newValue: { sectionType: body.sectionType, slug: cleanSlug },
  });
  return c.json({ id: saved?.id || itemId, status: saved?.status || "draft" }, 201);
});

cmsAdminRoutes.put("/items/:id", requirePermission("cms", "edit"), async (c) => {
  const user = c.get("user");
  const itemId = c.req.param("id");
  const existing = (await db.prepare(`SELECT * FROM cms_items WHERE id = ?`).get(itemId)) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "CMS item not found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    title?: string;
    summary?: string;
    bodyJson?: Record<string, unknown>;
    isDemo?: boolean;
    displayOrder?: number;
  };

  const safeTitle = body.title ? sanitizeRichText(body.title.trim()) : existing.title;
  const safeSummary = body.summary !== undefined ? sanitizeRichText(String(body.summary).trim()) : existing.summary;
  const safeJson = body.bodyJson !== undefined ? sanitizeRichText(JSON.stringify(body.bodyJson)) : existing.body_json;
  const displayOrder = body.displayOrder !== undefined ? Number(body.displayOrder) : Number(existing.display_order || 0);
  const isDemo = body.isDemo !== undefined ? (body.isDemo ? 1 : 0) : Number(existing.is_demo || 0);

  await db.prepare(
    `UPDATE cms_items
     SET title = ?, summary = ?, body_json = ?, is_demo = ?, display_order = ?,
         updated_by = ?, version_number = version_number + 1, updated_at = ?
     WHERE id = ?`,
  ).run(safeTitle, safeSummary, safeJson, isDemo, displayOrder, user.id, nowIso(), itemId);

  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_updated",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
    newValue: { sectionType: existing.section_type, slug: existing.slug },
  });

  return c.json({ ok: true, id: itemId });
});

cmsAdminRoutes.post("/items/reorder", requirePermission("cms", "edit"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    items?: Array<{ id: string; displayOrder: number }>;
  };
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return c.json({ error: "items array required" }, 400);
  }
  await db.transaction(async () => {
    for (const entry of body.items!) {
      await db
        .prepare(`UPDATE cms_items SET display_order = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
        .run(Number(entry.displayOrder) || 0, user.id, nowIso(), entry.id);
    }
  })();
  return c.json({ ok: true });
});

cmsAdminRoutes.post("/items/:id/publish", requirePermission("cms", "publish"), async (c) => {
  const user = c.get("user");
  const itemId = c.req.param("id");
  const item = await db.prepare(`SELECT id, section_type, slug FROM cms_items WHERE id = ?`).get(itemId);
  if (!item) return c.json({ error: "CMS item not found" }, 404);
  await db
    .prepare(`UPDATE cms_items SET status = 'published', published_at = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
    .run(nowIso(), user.id, nowIso(), itemId);
  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_published",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
    newValue: item as Record<string, unknown>,
  });
  return c.json({ ok: true, status: "published" });
});

cmsAdminRoutes.post("/items/:id/unpublish", requirePermission("cms", "publish"), async (c) => {
  const user = c.get("user");
  const itemId = c.req.param("id");
  await db
    .prepare(`UPDATE cms_items SET status = 'draft', updated_by = ?, updated_at = ? WHERE id = ?`)
    .run(user.id, nowIso(), itemId);
  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_unpublished",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true, status: "draft" });
});

cmsAdminRoutes.post("/items/:id/archive", requirePermission("cms", "edit"), async (c) => {
  const user = c.get("user");
  const itemId = c.req.param("id");
  await db
    .prepare(`UPDATE cms_items SET status = 'archived', updated_by = ?, updated_at = ? WHERE id = ?`)
    .run(user.id, nowIso(), itemId);
  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_archived",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true, status: "archived" });
});

cmsAdminRoutes.post("/items/:id/restore", requirePermission("cms", "edit"), async (c) => {
  const user = c.get("user");
  const itemId = c.req.param("id");
  await db
    .prepare(`UPDATE cms_items SET status = 'draft', updated_by = ?, updated_at = ? WHERE id = ?`)
    .run(user.id, nowIso(), itemId);
  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_restored",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true, status: "draft" });
});

cmsAdminRoutes.delete("/items/:id", requirePermission("cms", "archive"), async (c) => {
  const user = c.get("user");
  const itemId = c.req.param("id");
  const item = (await db.prepare(`SELECT * FROM cms_items WHERE id = ?`).get(itemId)) as Record<string, any> | undefined;
  if (!item) return c.json({ error: "CMS item not found" }, 404);

  if (item.section_type === "media") {
    let mediaUrl = "";
    try {
      mediaUrl = JSON.parse(String(item.body_json || "{}")).url || "";
    } catch {
      mediaUrl = "";
    }
    if (mediaUrl) {
      const refCount = (await db
        .prepare(
          `SELECT COUNT(*) as cnt FROM cms_items WHERE status = 'published' AND id != ? AND body_json LIKE ?`,
        )
        .get(itemId, `%${mediaUrl}%`)) as { cnt: number } | undefined;
      if (Number(refCount?.cnt || 0) > 0) {
        return c.json({ error: "Cannot delete media referenced by published website content" }, 409);
      }
    }
  }

  await db.prepare(`DELETE FROM cms_items WHERE id = ?`).run(itemId);
  await auditExtended({
    actorUserId: user.id,
    action: "cms_item_deleted",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
    newValue: { sectionType: item.section_type, slug: item.slug },
  });
  return c.json({ ok: true });
});

cmsAdminRoutes.get("/history", requirePermission("cms", "view"), async (c) => {
  const logs = await db
    .prepare(
      `SELECT id, actor_user_id, action, entity_id, new_value, created_at
       FROM audit_logs
       WHERE entity_type = 'cms_item'
       ORDER BY created_at DESC
       LIMIT 100`,
    )
    .all();
  return c.json({ history: logs });
});

cmsAdminRoutes.post("/media/upload", requirePermission("cms", "create"), async (c) => {
  const user = c.get("user");
  const formData = await c.req.formData().catch(() => null);
  if (!formData) return c.json({ error: "multipart/form-data required" }, 400);

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return c.json({ error: "Image file is required" }, 400);
  }
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    return c.json({ error: "Only JPEG, PNG, and WebP images are permitted" }, 400);
  }
  if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
    return c.json({ error: "Image size must be between 1 byte and 5 MB" }, 400);
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const detected = detectImageType(buf);
  if (!detected || detected.mime !== file.type) {
    return c.json({ error: "File signature does not match declared image type" }, 400);
  }

  const alt = sanitizeRichText(String(formData.get("alt") || file.name).trim());
  const category = sanitizeRichText(String(formData.get("category") || "general").trim());
  const caption = sanitizeRichText(String(formData.get("caption") || "").trim());

  const safeFilename = `media_${Date.now()}_${randomBytes(6).toString("hex")}.${detected.ext}`;
  let publicUrl = `/api/public/media/${safeFilename}`;
  let provider = "local_public_media";

  const supabase = getSupabaseStorageClient();
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
  if (isProd && supabase) {
    const bucket = process.env.SUPABASE_PUBLIC_BUCKET || process.env.SUPABASE_STORAGE_BUCKET || "sentricore-evidence";
    const key = `public-media/${safeFilename}`;
    const { error } = await supabase.storage.from(bucket).upload(key, buf, {
      contentType: detected.mime,
      upsert: false,
    });
    if (!error) {
      const pub = supabase.storage.from(bucket).getPublicUrl(key);
      if (pub?.data?.publicUrl) {
        publicUrl = pub.data.publicUrl;
        provider = "supabase_public";
      }
    }
  } else {
    await mkdir(LOCAL_MEDIA_DIR, { recursive: true });
    await writeFile(join(LOCAL_MEDIA_DIR, safeFilename), buf);
  }

  const itemId = id("cms_");
  const slug = safeFilename.replace(/\.[^.]+$/, "");
  const bodyJson = {
    url: publicUrl,
    alt,
    caption,
    category,
    mimeType: detected.mime,
    sizeBytes: file.size,
    provider,
  };

  await db.prepare(
    `INSERT INTO cms_items (id, section_type, slug, title, summary, body_json, is_demo, display_order, status, version_number, created_by, updated_by, published_at, updated_at)
     VALUES (?, 'media', ?, ?, ?, ?, 0, 0, 'published', 1, ?, ?, ?, ?)`,
  ).run(itemId, slug, alt || safeFilename, caption || null, JSON.stringify(bodyJson), user.id, user.id, nowIso(), nowIso());

  await auditExtended({
    actorUserId: user.id,
    action: "cms_media_uploaded",
    entityType: "cms_item",
    entityId: itemId,
    organizationId: user.organization_id,
    newValue: { filename: safeFilename, provider, sizeBytes: file.size },
  });

  return c.json({ id: itemId, slug, ...bodyJson }, 201);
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
