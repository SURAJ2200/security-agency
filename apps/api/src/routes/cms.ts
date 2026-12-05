import { Hono } from "hono";
import { cmsBlockUpdateSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit } from "../services/audit.js";

export const cmsRoutes = new Hono();

cmsRoutes.get("/blocks", (c) => {
  const key = c.req.query("key");
  if (key) {
    const row = db
      .prepare(`SELECT * FROM cms_blocks WHERE key = ? AND published = 1`)
      .get(key) as { content: string } | undefined;
    return c.json({ block: row ? { ...row, content: JSON.parse(row.content) } : null });
  }
  const rows = db
    .prepare(`SELECT key, content, updated_at FROM cms_blocks WHERE published = 1`)
    .all() as Array<{ key: string; content: string; updated_at: string }>;
  return c.json({
    blocks: Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.content)])),
  });
});

cmsRoutes.get("/services", (c) => {
  const rows = db
    .prepare(`SELECT key, content FROM cms_blocks WHERE key LIKE 'service:%' AND published = 1`)
    .all() as Array<{ key: string; content: string }>;
  return c.json({
    services: rows.map((r) => ({
      slug: r.key.replace("service:", ""),
      ...JSON.parse(r.content),
    })),
  });
});

cmsRoutes.get("/services/:slug", (c) => {
  const slug = c.req.param("slug");
  const row = db
    .prepare(`SELECT content FROM cms_blocks WHERE key = ? AND published = 1`)
    .get(`service:${slug}`) as { content: string } | undefined;
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json({ service: JSON.parse(row.content) });
});

cmsRoutes.get("/posts", (c) => {
  const rows = db
    .prepare(`SELECT key, content FROM cms_blocks WHERE key LIKE 'post:%' AND published = 1`)
    .all() as Array<{ key: string; content: string }>;
  return c.json({
    posts: rows.map((r) => ({
      slug: r.key.replace("post:", ""),
      ...JSON.parse(r.content),
    })),
  });
});

cmsRoutes.get("/posts/:slug", (c) => {
  const slug = c.req.param("slug");
  const row = db
    .prepare(`SELECT content FROM cms_blocks WHERE key = ? AND published = 1`)
    .get(`post:${slug}`) as { content: string } | undefined;
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json({ post: { slug, ...JSON.parse(row.content) } });
});

cmsRoutes.put(
  "/blocks/:key",
  requireAuth,
  requireRoles("super_admin", "branch_admin"),
  async (c) => {
    const key = c.req.param("key");
    const parsed = cmsBlockUpdateSchema.safeParse({
      key,
      ...(await c.req.json()),
    });
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

    const existing = db.prepare(`SELECT id FROM cms_blocks WHERE key = ?`).get(key) as
      | { id: string }
      | undefined;
    if (existing) {
      db.prepare(
        `UPDATE cms_blocks SET content = ?, published = COALESCE(?, published), updated_at = ? WHERE key = ?`,
      ).run(
        JSON.stringify(parsed.data.content),
        parsed.data.published === undefined ? null : parsed.data.published ? 1 : 0,
        nowIso(),
        key,
      );
    } else {
      db.prepare(
        `INSERT INTO cms_blocks (id, page_id, key, content, published, updated_at) VALUES (?, NULL, ?, ?, ?, ?)`,
      ).run(
        id("blk_"),
        key,
        JSON.stringify(parsed.data.content),
        parsed.data.published === false ? 0 : 1,
        nowIso(),
      );
    }
    audit(c.get("user").id, "cms_update", "cms_block", key);
    return c.json({ ok: true });
  },
);
