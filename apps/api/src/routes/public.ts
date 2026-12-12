import { Hono } from "hono";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BRAND,
  INDUSTRY_SEO_CATALOG,
  INDUSTRY_SLUGS,
  INSIGHT_SEO_CATALOG,
  INSIGHT_SLUGS,
  PUBLIC_STATIC_PAGE_META,
  PUBLIC_STATIC_ROUTES,
  SERVICE_SEO_CATALOG,
  SERVICE_SLUGS,
  type IndustrySlug,
  type InsightSlug,
  type ServiceSlug,
} from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import {
  buildRobotsTxt,
  buildSitemapXml,
  buildUnifiedBusinessEntitySchema,
  formatSitemapDate,
  isNoIndexRoute,
  isNonCanonicalHost,
  isPreviewDeployment,
  normalizePagePathname,
  renderSeoHtmlDocument,
  resolveSiteUrl,
  type PublicSeoBranding,
  type SitemapEntry,
} from "../lib/seo.js";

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
    !c.req.path.includes("/media/") &&
    !c.req.path.endsWith("/sitemap.xml") &&
    !c.req.path.endsWith("/robots.txt") &&
    !c.req.path.endsWith("/page-html")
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

publicRoutes.get("/sitemap.xml", async (c) => {
  const siteUrl = resolveSiteUrl({
    host: c.req.header("x-forwarded-host") || c.req.header("host"),
    proto: c.req.header("x-forwarded-proto"),
  });
  const isPreview = isPreviewDeployment();

  const entriesMap = new Map<string, SitemapEntry>();
  const upsertEntry = (path: string, entry: Omit<SitemapEntry, "loc">) => {
    const cleanPath = path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}`;
    const loc = `${siteUrl}${cleanPath}`;
    const existing = entriesMap.get(loc);
    if (!existing) {
      entriesMap.set(loc, { loc, ...entry });
    } else if (entry.lastmod && !existing.lastmod) {
      entriesMap.set(loc, { ...existing, lastmod: entry.lastmod });
    }
  };

  for (const route of PUBLIC_STATIC_ROUTES) {
    upsertEntry(route.path, {
      changefreq: route.changefreq,
      priority: route.priority,
    });
  }

  for (const slug of SERVICE_SLUGS) {
    upsertEntry(`/services/${slug}`, { changefreq: "weekly", priority: "0.85" });
  }
  for (const slug of INDUSTRY_SLUGS) {
    upsertEntry(`/industries/${slug}`, { changefreq: "monthly", priority: "0.8" });
  }
  for (const slug of INSIGHT_SLUGS) {
    upsertEntry(`/blog/${slug}`, { changefreq: "monthly", priority: "0.7" });
  }

  try {
    const cmsRows = (await db
      .prepare(
        `SELECT section_type, slug, published_at, updated_at
         FROM cms_items
         WHERE status = 'published'
           AND section_type IN ('service', 'industry', 'blog', 'company_page')`,
      )
      .all()) as Array<{
      section_type: string;
      slug: string;
      published_at: string | null;
      updated_at: string | null;
    }>;

    for (const row of cmsRows) {
      const slug = String(row.slug || "").trim();
      if (!slug) continue;
      const lastmod = formatSitemapDate(row.updated_at || row.published_at);

      if (row.section_type === "service") {
        upsertEntry(`/services/${slug}`, {
          lastmod,
          changefreq: "weekly",
          priority: "0.85",
        });
      } else if (row.section_type === "industry") {
        upsertEntry(`/industries/${slug}`, {
          lastmod,
          changefreq: "monthly",
          priority: "0.8",
        });
      } else if (row.section_type === "blog") {
        upsertEntry(`/blog/${slug}`, {
          lastmod,
          changefreq: "monthly",
          priority: "0.75",
        });
      } else if (row.section_type === "company_page") {
        const companyRouteMap: Record<string, string> = {
          about: "/about",
          "why-choose-us": "/why-choose-us",
          technology: "/technology",
          "training-recruitment": "/training-recruitment",
          compliance: "/compliance",
          privacy: "/privacy",
          terms: "/terms",
        };
        const target = companyRouteMap[slug];
        if (target) {
          upsertEntry(target, { lastmod });
        }
      }
    }
  } catch {
    // Serve static public sitemap entries cleanly even if DB is temporarily unavailable.
  }

  const xml = buildSitemapXml(Array.from(entriesMap.values()));
  const headers: Record<string, string> = {
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": isPreview
      ? "no-store, max-age=0"
      : "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
  };
  if (isPreview) {
    headers["X-Robots-Tag"] = "noindex, nofollow";
  }
  return new Response(xml, { status: 200, headers });
});

publicRoutes.get("/robots.txt", (c) => {
  const siteUrl = resolveSiteUrl({
    host: c.req.header("x-forwarded-host") || c.req.header("host"),
    proto: c.req.header("x-forwarded-proto"),
  });
  const isPreview = isPreviewDeployment();
  const body = buildRobotsTxt({ siteUrl, isPreview });
  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": isPreview
      ? "no-store, max-age=0"
      : "public, max-age=3600, s-maxage=3600",
  };
  if (isPreview) {
    headers["X-Robots-Tag"] = "noindex, nofollow";
  }
  return new Response(body, { status: 200, headers });
});

async function loadPublicBrandingData(): Promise<PublicSeoBranding> {
  let org:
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
        registered_office: string | null;
        city: string | null;
        state: string | null;
        pin_code: string | null;
      }
    | undefined;
  let fallback: Record<string, unknown> = {};
  let siteSettings: Record<string, unknown> = {};
  let branchAreas: string[] = [];

  try {
    org = (await db
      .prepare(
        `SELECT id, name, legal_name, display_name, tagline, email, phone, website, logo_url,
                registered_office, city, state, pin_code
         FROM organizations LIMIT 1`,
      )
      .get()) as typeof org;

    const row = (await db.prepare(`SELECT value FROM system_settings WHERE key = 'branding'`).get()) as
      | { value: string }
      | undefined;
    fallback = row ? parseJsonSafe(row.value) : {};

    const siteSettingRow = (await db
      .prepare(
        `SELECT body_json FROM cms_items WHERE section_type = 'website_setting' AND slug = 'site-settings' AND status = 'published'`,
      )
      .get()) as { body_json: string } | undefined;
    siteSettings = siteSettingRow ? parseJsonSafe(siteSettingRow.body_json) : {};

    if (org?.id) {
      const branchRows = (await db
        .prepare(
          `SELECT city, state, operating_region
           FROM branches
           WHERE organization_id = ? AND status = 'active' AND LOWER(name) NOT LIKE 'demo %'`,
        )
        .all(org.id)) as Array<{ city: string | null; state: string | null; operating_region: string | null }>;
      branchAreas = Array.from(
        new Set(
          branchRows
            .flatMap((b) => [
              b.city && b.state ? `${b.city}, ${b.state}` : b.city || b.state,
              b.operating_region,
            ])
            .filter((v): v is string => Boolean(v && v.trim())),
        ),
      );
    }
  } catch {
    // Gracefully fall back to defaults if DB is unavailable
  }

  const configuredServiceAreas = Array.isArray(siteSettings.serviceAreas)
    ? siteSettings.serviceAreas.map((s) => String(s).trim()).filter(Boolean)
    : typeof siteSettings.serviceAreas === "string" && siteSettings.serviceAreas.trim()
      ? siteSettings.serviceAreas
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : branchAreas;

  const rawSocials = Array.isArray(siteSettings.socialProfiles)
    ? siteSettings.socialProfiles
    : [
        siteSettings.linkedinUrl,
        siteSettings.facebookUrl,
        siteSettings.instagramUrl,
        siteSettings.twitterUrl,
        siteSettings.youtubeUrl,
      ];
  const socialProfiles = rawSocials
    .map((u) => sanitizePublicUrl(u))
    .filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)));

  const city = (siteSettings.city as string) || org?.city || null;
  const state = (siteSettings.state as string) || org?.state || null;
  const postalCode = (siteSettings.postalCode as string) || org?.pin_code || null;
  const country = (siteSettings.country as string) || "IN";
  const address =
    (siteSettings.officeAddress as string) ||
    org?.registered_office ||
    ([city, state, postalCode].filter(Boolean).join(", ") || null);

  return {
    name:
      (siteSettings.companyName as string) ||
      org?.display_name ||
      org?.name ||
      (fallback.name as string) ||
      BRAND.name,
    legalName:
      (siteSettings.legalName as string) ||
      org?.legal_name ||
      org?.name ||
      (fallback.legalName as string) ||
      BRAND.name,
    tagline:
      (siteSettings.tagline as string) ||
      org?.tagline ||
      (fallback.tagline as string) ||
      BRAND.tagline,
    email: (siteSettings.contactEmail as string) || org?.email || (fallback.email as string) || null,
    phone: (siteSettings.contactPhone as string) || org?.phone || (fallback.phone as string) || null,
    whatsapp: (siteSettings.whatsappNumber as string) || null,
    address,
    city,
    state,
    postalCode,
    country,
    workingHours: (siteSettings.workingHours as string) || null,
    mapUrl: sanitizePublicUrl(siteSettings.mapUrl),
    website:
      sanitizePublicUrl(siteSettings.websiteUrl) ||
      org?.website ||
      (typeof fallback.website === "string" ? sanitizePublicUrl(fallback.website) : null) ||
      null,
    logoUrl:
      sanitizePublicUrl(siteSettings.logoUrl) ||
      org?.logo_url ||
      (typeof fallback.logoUrl === "string" ? sanitizePublicUrl(fallback.logoUrl) : null) ||
      null,
    socialProfiles,
    serviceAreas: configuredServiceAreas,
    headerCtaLabel: (siteSettings.headerCtaLabel as string) || "Request a Quote",
    headerCtaTo: (siteSettings.headerCtaTo as string) || "/request-deployment",
    footerDescription: (siteSettings.footerDescription as string) || null,
    copyrightText: (siteSettings.copyrightText as string) || null,
  };
}

function buildSsrBreadcrumbs(
  items: Array<{ name: string; path?: string }>,
  origin: string,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      ...(item.path
        ? {
            item:
              item.path === "/"
                ? `${origin}/`
                : `${origin}${item.path.startsWith("/") ? item.path : `/${item.path}`}`,
          }
        : {}),
    })),
  };
}

publicRoutes.get("/page-html", async (c) => {
  const reqHost = c.req.header("x-forwarded-host") || c.req.header("host");
  const siteUrl = resolveSiteUrl({
    host: reqHost,
    proto: c.req.header("x-forwarded-proto"),
  });
  const rawPath = c.req.query("path") || "/";
  const pathname = normalizePagePathname(rawPath);
  const canonicalUrl = pathname === "/" ? `${siteUrl}/` : `${siteUrl}${pathname}`;
  const forceNoIndexEnv = isPreviewDeployment() || isNonCanonicalHost(reqHost);
  const gscVerificationToken = process.env.VITE_GOOGLE_SITE_VERIFICATION?.trim() || null;

  const respondHtml = (
    status: number,
    html: string,
    noindex: boolean,
  ) => {
    const headers: Record<string, string> = {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control":
        noindex || status !== 200
          ? "no-store, max-age=0"
          : "public, max-age=0, s-maxage=300, stale-while-revalidate=600",
    };
    if (noindex) {
      headers["X-Robots-Tag"] = "noindex, nofollow";
    }
    return new Response(html, { status, headers });
  };

  if (isNoIndexRoute(pathname)) {
    const html = renderSeoHtmlDocument({
      status: 200,
      title: pathname.startsWith("/app")
        ? `Workspace | ${BRAND.name}`
        : pathname.startsWith("/login")
          ? `Sign In | ${BRAND.name}`
          : pathname.startsWith("/request-deployment")
            ? `Request a Security Quote | ${BRAND.name}`
            : `${BRAND.name}`,
      description: BRAND.heroSupport,
      canonicalUrl,
      noindex: true,
    });
    return respondHtml(200, html, true);
  }

  const branding = await loadPublicBrandingData();
  const city = branding.city?.trim() || null;
  const businessSchema = buildUnifiedBusinessEntitySchema(branding, siteUrl);

  const staticMeta = PUBLIC_STATIC_PAGE_META[pathname];
  if (staticMeta) {
    let title = staticMeta.title;
    let description = staticMeta.description;
    let heading = staticMeta.heading;
    let imageUrl = staticMeta.imagePath;
    let imageAlt = staticMeta.imageAlt;

    if (pathname === "/" && city) {
      title = `RajForce Security Services in ${city} — Trained Security Guards & Facility Protection`;
      description = `Professional security agency in ${city} providing trained security guards, corporate security services, industrial security, residential security, event security, and CCTV monitoring.`;
    } else if (pathname === "/services" && city) {
      title = `Security Guard & Manpower Services in ${city} | ${BRAND.name}`;
    } else if (pathname === "/contact" && city) {
      title = `Contact RajForce Security Services in ${city}`;
    }

    try {
      if (pathname === "/") {
        const seoRow = (await db
          .prepare(
            `SELECT title, summary FROM cms_items WHERE section_type = 'seo' AND slug = 'default-seo' AND status = 'published'`,
          )
          .get()) as { title?: string; summary?: string } | undefined;
        if (seoRow?.title) title = seoRow.title;
        if (seoRow?.summary) description = seoRow.summary;
      } else {
        const pageSlugMap: Record<string, string> = {
          "/about": "about",
          "/why-choose-us": "why-choose-us",
          "/technology": "technology",
          "/training-recruitment": "training-recruitment",
          "/compliance": "compliance",
          "/privacy": "privacy",
          "/terms": "terms",
        };
        const cmsSlug = pageSlugMap[pathname];
        if (cmsSlug) {
          const row = (await db
            .prepare(
              `SELECT title, summary, body_json FROM cms_items WHERE section_type = 'company_page' AND slug = ? AND status = 'published'`,
            )
            .get(cmsSlug)) as { title?: string; summary?: string; body_json?: string } | undefined;
          if (row?.title) {
            heading = row.title;
            title = `${row.title} | ${BRAND.name}`;
          }
          if (row?.summary) description = row.summary;
        }
      }
    } catch {
      // Keep static meta on transient DB error
    }

    const structuredData: Array<Record<string, unknown>> = [];
    if (pathname === "/") {
      structuredData.push(businessSchema, {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        name: branding.name,
        url: `${siteUrl}/`,
        publisher: { "@id": `${siteUrl}/#organization` },
      });
    } else if (pathname === "/about" || pathname === "/contact") {
      structuredData.push(businessSchema);
    }
    if (staticMeta.breadcrumbs) {
      structuredData.push(buildSsrBreadcrumbs(staticMeta.breadcrumbs, siteUrl));
    }

    const html = renderSeoHtmlDocument({
      status: 200,
      title,
      description,
      canonicalUrl,
      noindex: forceNoIndexEnv,
      imageUrl,
      imageAlt,
      heading,
      bodyText: description,
      structuredData,
      branding,
      gscVerificationToken,
    });
    return respondHtml(200, html, forceNoIndexEnv);
  }

  if (pathname.startsWith("/services/")) {
    const slug = pathname.slice("/services/".length);
    if (slug && !slug.includes("/")) {
      const staticSvc = (SERVICE_SEO_CATALOG as Record<string, (typeof SERVICE_SEO_CATALOG)[ServiceSlug]>)[slug];
      let cmsSvc: { title?: string; summary?: string; body_json?: string } | undefined;
      let blockSvc: Record<string, unknown> | null = null;
      try {
        cmsSvc = (await db
          .prepare(
            `SELECT title, summary, body_json FROM cms_items WHERE section_type = 'service' AND slug = ? AND status = 'published'`,
          )
          .get(slug)) as typeof cmsSvc;
        if (!cmsSvc) {
          const blk = (await db
            .prepare(`SELECT content FROM cms_blocks WHERE key = ? AND published = 1`)
            .get(`service:${slug}`)) as { content: string } | undefined;
          if (blk) blockSvc = parseJsonSafe(blk.content);
        }
      } catch {
        // Fallback to static catalog
      }

      if (staticSvc || cmsSvc || blockSvc) {
        const bj = cmsSvc ? parseJsonSafe(cmsSvc.body_json) : blockSvc || {};
        const name = cmsSvc?.title || (bj.title as string) || staticSvc?.title || slug;
        const description =
          cmsSvc?.summary ||
          (bj.overview as string) ||
          staticSvc?.description ||
          `${name} by ${BRAND.name}`;
        const imageUrl = (bj.imageUrl as string) || staticSvc?.imagePath;
        const imageAlt = (bj.imageAlt as string) || staticSvc?.imageAlt || name;
        const title = city ? `${name} in ${city} | ${BRAND.name}` : `${name} | ${BRAND.name}`;

        const html = renderSeoHtmlDocument({
          status: 200,
          title,
          description,
          canonicalUrl,
          noindex: forceNoIndexEnv,
          imageUrl,
          imageAlt,
          heading: name,
          bodyText: description,
          structuredData: [
            businessSchema,
            {
              "@context": "https://schema.org",
              "@type": "Service",
              name,
              serviceType: name,
              description,
              url: canonicalUrl,
              areaServed: branding.serviceAreas.length > 0 ? branding.serviceAreas : city || "India",
              provider: { "@id": `${siteUrl}/#organization` },
            },
            buildSsrBreadcrumbs(
              [
                { name: "Home", path: "/" },
                { name: "Services", path: "/services" },
                { name },
              ],
              siteUrl,
            ),
          ],
          branding,
          gscVerificationToken,
        });
        return respondHtml(200, html, forceNoIndexEnv);
      }
    }
  }

  if (pathname.startsWith("/industries/")) {
    const slug = pathname.slice("/industries/".length);
    if (slug && !slug.includes("/")) {
      const staticInd = (INDUSTRY_SEO_CATALOG as Record<string, (typeof INDUSTRY_SEO_CATALOG)[IndustrySlug]>)[slug];
      let cmsInd: { title?: string; summary?: string; body_json?: string } | undefined;
      try {
        cmsInd = (await db
          .prepare(
            `SELECT title, summary, body_json FROM cms_items WHERE section_type = 'industry' AND slug = ? AND status = 'published'`,
          )
          .get(slug)) as typeof cmsInd;
      } catch {
        // Fallback to static catalog
      }

      if (staticInd || cmsInd) {
        const bj = cmsInd ? parseJsonSafe(cmsInd.body_json) : {};
        const label = cmsInd?.title || staticInd?.label || slug;
        const heading = (bj.heading as string) || staticInd?.heading || label;
        const description = cmsInd?.summary || staticInd?.description || heading;
        const imageUrl = (bj.imageUrl as string) || staticInd?.imagePath;
        const imageAlt = (bj.imageAlt as string) || staticInd?.imageAlt || label;
        const title = `${label} Security Services${city ? ` in ${city}` : ""} | ${BRAND.shortName}`;

        const html = renderSeoHtmlDocument({
          status: 200,
          title,
          description,
          canonicalUrl,
          noindex: forceNoIndexEnv,
          imageUrl,
          imageAlt,
          heading,
          bodyText: description,
          structuredData: [
            buildSsrBreadcrumbs(
              [
                { name: "Home", path: "/" },
                { name: "Industries", path: "/industries" },
                { name: label },
              ],
              siteUrl,
            ),
          ],
          branding,
          gscVerificationToken,
        });
        return respondHtml(200, html, forceNoIndexEnv);
      }
    }
  }

  if (pathname.startsWith("/blog/")) {
    const slug = pathname.slice("/blog/".length);
    if (slug && !slug.includes("/")) {
      const staticPost = (INSIGHT_SEO_CATALOG as Record<string, (typeof INSIGHT_SEO_CATALOG)[InsightSlug]>)[slug];
      let cmsPost: { title?: string; summary?: string; body_json?: string; published_at?: string | null } | undefined;
      let blockPost: Record<string, unknown> | null = null;
      try {
        cmsPost = (await db
          .prepare(
            `SELECT title, summary, body_json, published_at FROM cms_items WHERE section_type = 'blog' AND slug = ? AND status = 'published'`,
          )
          .get(slug)) as typeof cmsPost;
        if (!cmsPost) {
          const blk = (await db
            .prepare(`SELECT content FROM cms_blocks WHERE key = ? AND published = 1`)
            .get(`post:${slug}`)) as { content: string } | undefined;
          if (blk) blockPost = parseJsonSafe(blk.content);
        }
      } catch {
        // Fallback to static catalog
      }

      if (staticPost || cmsPost || blockPost) {
        const bj = cmsPost ? parseJsonSafe(cmsPost.body_json) : blockPost || {};
        const postTitle = cmsPost?.title || (bj.title as string) || staticPost?.title || slug;
        const description =
          (bj.metaDescription as string) ||
          cmsPost?.summary ||
          (bj.excerpt as string) ||
          staticPost?.description ||
          postTitle;
        const seoTitle = (bj.seoTitle as string) || `${postTitle} | RajForce Security Insights`;
        const imageUrl =
          (bj.imageUrl as string) ||
          (bj.coverImage as string) ||
          (bj.featuredImage as string) ||
          staticPost?.imagePath;
        const imageAlt = (bj.imageAlt as string) || staticPost?.imageAlt || postTitle;
        const publishedTime = cmsPost?.published_at || null;
        const author = (bj.author as string) || null;

        const html = renderSeoHtmlDocument({
          status: 200,
          title: seoTitle,
          description,
          canonicalUrl,
          noindex: forceNoIndexEnv,
          ogType: "article",
          imageUrl,
          imageAlt,
          publishedTime,
          heading: postTitle,
          bodyText: description,
          structuredData: [
            businessSchema,
            {
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: postTitle,
              description,
              mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl },
              ...(publishedTime ? { datePublished: publishedTime } : {}),
              author: author
                ? { "@type": "Person", name: author }
                : { "@id": `${siteUrl}/#organization` },
              publisher: { "@id": `${siteUrl}/#organization` },
            },
            buildSsrBreadcrumbs(
              [
                { name: "Home", path: "/" },
                { name: "Security Insights", path: "/blog" },
                { name: postTitle },
              ],
              siteUrl,
            ),
          ],
          branding,
          gscVerificationToken,
        });
        return respondHtml(200, html, forceNoIndexEnv);
      }
    }
  }

  const notFoundHtml = renderSeoHtmlDocument({
    status: 404,
    title: `Page Not Found | ${BRAND.name}`,
    description: "The requested page could not be found on RajForce Security Services.",
    canonicalUrl,
    noindex: true,
    heading: "Page Not Found",
  });
  return respondHtml(404, notFoundHtml, true);
});

publicRoutes.get("/settings/branding", async (c) => {
  const branding = await loadPublicBrandingData();
  return c.json({ branding });
});
