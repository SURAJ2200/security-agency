import { Hono } from "hono";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { db, id, nowIso } from "../db/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOCAL_MEDIA_DIR = resolve(__dirname, "../../uploads/public-media");
const SAFE_MEDIA_FILE_RE = /^[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/;

function parseJsonSafe(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string") return (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function sanitizePublicUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return trimmed;
    return null;
  } catch {
    return null;
  }
}

export const publicRoutes = new Hono();

// Published CMS content must remain fresh across browsers and CDN instances.
// Preserve the existing media caching policy.
publicRoutes.use("*", async (c, next) => {
  await next();

  if (
    c.req.method === "GET" &&
    !c.req.path.includes("/media/")
  ) {
    c.header("Cache-Control", "no-store, max-age=0");
    c.header("CDN-Cache-Control", "no-store");
    c.header("Vercel-CDN-Cache-Control", "no-store");
  }
});


publicRoutes.get("/website", async (c) => {
  const section = c.req.query("section");
  let sql = `
    SELECT id, section_type, slug, title, summary, body_json, is_demo,
           COALESCE(display_order, 0) as display_order, published_at, updated_at
    FROM cms_items
    WHERE status = 'published'
  `;
  const params: unknown[] = [];
  if (section) {
    sql += ` AND section_type = ?`;
    params.push(section);
  }
  sql += ` ORDER BY COALESCE(display_order, 0) ASC, updated_at DESC`;

  const rows = (await db.prepare(sql).all(...params)) as Array<Record<string, any>>;
  const items = rows.map((r) => ({
    id: r.id,
    sectionType: r.section_type,
    slug: r.slug,
    title: r.title,
    summary: r.summary,
    isDemo: Boolean(r.is_demo),
    displayOrder: Number(r.display_order || 0),
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
    data: parseJsonSafe(r.body_json),
  }));

  if (section) {
    return c.json({ items });
  }

  const grouped: Record<string, typeof items> = {};
  for (const item of items) {
    if (!grouped[item.sectionType]) grouped[item.sectionType] = [];
    grouped[item.sectionType].push(item);
  }
  return c.json({ sections: grouped });
});

publicRoutes.get("/services", async (c) => {
  const itemRows = (await db
    .prepare(
      `SELECT id, slug, title, summary, body_json, is_demo, COALESCE(display_order, 0) as display_order
       FROM cms_items
       WHERE section_type = 'service' AND status = 'published'
       ORDER BY COALESCE(display_order, 0) ASC, updated_at DESC`,
    )
    .all()) as Array<Record<string, any>>;

  if (itemRows.length > 0) {
    return c.json({
      services: itemRows.map((r) => {
        const data = parseJsonSafe(r.body_json);
        return {
          id: r.id,
          slug: r.slug,
          title: r.title,
          summary: r.summary,
          isDemo: Boolean(r.is_demo),
          ...data,
        };
      }),
    });
  }

  const blockRows = (await db
    .prepare(`SELECT key, content FROM cms_blocks WHERE key LIKE 'service:%' AND published = 1`)
    .all()) as Array<{ key: string; content: string }>;
  return c.json({
    services: blockRows.map((r) => ({
      slug: r.key.replace("service:", ""),
      ...parseJsonSafe(r.content),
    })),
  });
});

publicRoutes.get("/services/:slug", async (c) => {
  const slug = c.req.param("slug");
  const itemRow = (await db
    .prepare(
      `SELECT id, slug, title, summary, body_json, is_demo
       FROM cms_items
       WHERE section_type = 'service' AND slug = ? AND status = 'published'`,
    )
    .get(slug)) as Record<string, any> | undefined;

  if (itemRow) {
    const data = parseJsonSafe(itemRow.body_json);
    return c.json({
      service: {
        id: itemRow.id,
        slug: itemRow.slug,
        title: itemRow.title,
        overview: itemRow.summary || (data.overview as string) || "",
        isDemo: Boolean(itemRow.is_demo),
        ...data,
      },
    });
  }

  const blockRow = (await db
    .prepare(`SELECT content FROM cms_blocks WHERE key = ? AND published = 1`)
    .get(`service:${slug}`)) as { content: string } | undefined;
  if (!blockRow) return c.json({ error: "Service not found" }, 404);
  return c.json({ service: { slug, ...parseJsonSafe(blockRow.content) } });
});

publicRoutes.get("/industries/:slug", async (c) => {
  const slug = c.req.param("slug");
  const row = (await db
    .prepare(
      `SELECT id, slug, title, summary, body_json, is_demo
       FROM cms_items
       WHERE section_type = 'industry' AND slug = ? AND status = 'published'`,
    )
    .get(slug)) as Record<string, any> | undefined;
  if (!row) return c.json({ error: "Industry not found" }, 404);
  return c.json({
    industry: {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      isDemo: Boolean(row.is_demo),
      ...parseJsonSafe(row.body_json),
    },
  });
});

publicRoutes.get("/pages/:slug", async (c) => {
  const slug = c.req.param("slug");
  const row = (await db
    .prepare(
      `SELECT id, slug, title, summary, body_json, is_demo, published_at, updated_at
       FROM cms_items
       WHERE section_type = 'company_page' AND slug = ? AND status = 'published'`,
    )
    .get(slug)) as Record<string, any> | undefined;
  if (!row) return c.json({ error: "Page not found" }, 404);
  return c.json({
    page: {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      isDemo: Boolean(row.is_demo),
      publishedAt: row.published_at,
      updatedAt: row.updated_at,
      ...parseJsonSafe(row.body_json),
    },
  });
});

publicRoutes.get("/posts", async (c) => {
  const rows = (await db
    .prepare(
      `SELECT id, slug, title, summary, body_json, is_demo, published_at
       FROM cms_items
       WHERE section_type = 'blog' AND status = 'published'
       ORDER BY COALESCE(display_order, 0) ASC, published_at DESC, updated_at DESC`,
    )
    .all()) as Array<Record<string, any>>;

  if (rows.length > 0) {
    return c.json({
      posts: rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        excerpt: r.summary,
        publishedAt: r.published_at,
        isDemo: Boolean(r.is_demo),
        ...parseJsonSafe(r.body_json),
      })),
    });
  }

  const blockRows = (await db
    .prepare(`SELECT key, content FROM cms_blocks WHERE key LIKE 'post:%' AND published = 1`)
    .all()) as Array<{ key: string; content: string }>;
  return c.json({
    posts: blockRows.map((r) => ({
      slug: r.key.replace("post:", ""),
      ...parseJsonSafe(r.content),
    })),
  });
});

publicRoutes.get("/posts/:slug", async (c) => {
  const slug = c.req.param("slug");
  const row = (await db
    .prepare(
      `SELECT id, slug, title, summary, body_json, is_demo, published_at
       FROM cms_items
       WHERE section_type = 'blog' AND slug = ? AND status = 'published'`,
    )
    .get(slug)) as Record<string, any> | undefined;

  if (row) {
    return c.json({
      post: {
        id: row.id,
        slug: row.slug,
        title: row.title,
        excerpt: row.summary,
        publishedAt: row.published_at,
        isDemo: Boolean(row.is_demo),
        ...parseJsonSafe(row.body_json),
      },
    });
  }

  const blockRow = (await db
    .prepare(`SELECT content FROM cms_blocks WHERE key = ? AND published = 1`)
    .get(`post:${slug}`)) as { content: string } | undefined;
  if (!blockRow) return c.json({ error: "Article not found" }, 404);
  return c.json({ post: { slug, ...parseJsonSafe(blockRow.content) } });
});

publicRoutes.get("/media/:filename", async (c) => {
  const filename = c.req.param("filename");
  if (!SAFE_MEDIA_FILE_RE.test(filename)) {
    return c.json({ error: "Invalid media filename" }, 400);
  }
  const fullPath = join(LOCAL_MEDIA_DIR, filename);
  if (!fullPath.startsWith(LOCAL_MEDIA_DIR) || !existsSync(fullPath)) {
    return c.json({ error: "Media not found" }, 404);
  }
  const bytes = await readFile(fullPath);
  const ext = filename.split(".").pop()?.toLowerCase();
  const mime =
    ext === "png"
      ? "image/png"
      : ext === "webp"
        ? "image/webp"
        : "image/jpeg";
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=86400",
    },
  });
});

publicRoutes.get("/jobs", async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const jobs = await db
    .prepare(
      `SELECT id, title, designation, location, vacancies,
              salary_range, qualifications,
              closing_date AS deadline, description, created_at
       FROM job_listings
       WHERE status = 'open' AND published = 1
         AND (closing_date IS NULL OR closing_date = '' OR closing_date >= ?)
       ORDER BY created_at DESC`,
    )
    .all(today);
  return c.json({ jobs });
});

publicRoutes.post("/jobs/:id/apply", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const applicantName = String(body.applicantName || "").trim();
  const email = String(body.email || "").trim();
  const phone = String(body.phone || "").trim();
  if (!applicantName || !email || !phone) {
    return c.json({ error: "applicantName, email, and phone are required" }, 400);
  }

  const today = new Date().toISOString().slice(0, 10);
  const job = (await db
    .prepare(`SELECT id, status, closing_date AS deadline FROM job_listings WHERE id = ? AND published = 1`)
    .get(c.req.param("id"))) as { id: string; status: string; deadline?: string | null } | undefined;
  if (!job || job.status !== "open") {
    return c.json({ error: "Job opening is closed or not found" }, 404);
  }
  if (job.deadline && job.deadline < today) {
    return c.json({ error: "Application deadline has passed for this position" }, 400);
  }

  const appId = id("app_");
  await db.prepare(
    `INSERT INTO job_applications (id, job_listing_id, applicant_name, email, phone, status, notes, created_at)
     VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)`,
  ).run(
    appId,
    c.req.param("id"),
    applicantName,
    email,
    phone,
    body.notes ? String(body.notes).slice(0, 1000) : null,
    nowIso(),
  );
  return c.json({ id: appId }, 201);
});

publicRoutes.get("/settings/branding", async (c) => {
  const org = (await db
    .prepare(
      `SELECT id, name, legal_name, display_name, tagline, email, phone, website, logo_url
       FROM organizations LIMIT 1`,
    )
    .get()) as
    | {
        id: string;
        name: string;
        legal_name: string | null;
        display_name: string | null;
        tagline: string | null;
        email: string | null;
        phone: string | null;
        website: string | null;
        logo_url: string | null;
      }
    | undefined;
  const row = (await db.prepare(`SELECT value FROM system_settings WHERE key = 'branding'`).get()) as
    | { value: string }
    | undefined;
  const fallback = row ? parseJsonSafe(row.value) : {};

  const siteSettingRow = (await db
    .prepare(
      `SELECT body_json FROM cms_items WHERE section_type = 'website_setting' AND slug = 'site-settings' AND status = 'published'`,
    )
    .get()) as { body_json: string } | undefined;
  const siteSettings = siteSettingRow ? parseJsonSafe(siteSettingRow.body_json) : {};

  return c.json({
    branding: {
      ...fallback,
      name: (siteSettings.companyName as string) || org?.display_name || org?.name || (fallback.name as string) || "RajForce Security Services",
      legalName: (siteSettings.legalName as string) || org?.legal_name || org?.name || (fallback.legalName as string) || "RajForce Security Services",
      tagline: (siteSettings.tagline as string) || org?.tagline || (fallback.tagline as string) || "Protection. Discipline. Trust.",
      email: (siteSettings.contactEmail as string) || org?.email || (fallback.email as string) || null,
      phone: (siteSettings.contactPhone as string) || org?.phone || (fallback.phone as string) || null,
      whatsapp: (siteSettings.whatsappNumber as string) || null,
      address: (siteSettings.officeAddress as string) || null,
      workingHours: (siteSettings.workingHours as string) || null,
      mapUrl: sanitizePublicUrl(siteSettings.mapUrl),
      website: sanitizePublicUrl(siteSettings.websiteUrl) || org?.website || (fallback.website as string) || null,
      logoUrl: sanitizePublicUrl(siteSettings.logoUrl) || org?.logo_url || (fallback.logoUrl as string) || null,
      headerCtaLabel: (siteSettings.headerCtaLabel as string) || "Request a Quote",
      headerCtaTo: (siteSettings.headerCtaTo as string) || "/request-deployment",
      footerDescription: (siteSettings.footerDescription as string) || null,
      copyrightText: (siteSettings.copyrightText as string) || null,
    },
  });
});
