import { brandedJob, normalizeCmsImages, photoSizes } from "@sentricore/shared";
import { Hono } from "hono";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BRAND,
  CAREERS_EXPECTATIONS,
  CAREERS_FAQS,
  COMPLIANCE_SECTIONS,
  DEFAULT_OG_IMAGE_PATH,
  FAQ_CATEGORIES,
  getSoonestAnnouncementBoundary,
  isAnnouncementLiveAt,
  INDUSTRY_SEO_CATALOG,
  INDUSTRY_SLUGS,
  INSIGHT_SEO_CATALOG,
  INSIGHT_SLUGS,
  PRIVACY_POLICY_META,
  PRIVACY_POLICY_SECTIONS,
  PUBLIC_STATIC_PAGE_META,
  PUBLIC_STATIC_ROUTES,
  SERVICE_SEO_CATALOG,
  SERVICE_SLUGS,
  TECHNOLOGY_SECTIONS,
  TERMS_META,
  TERMS_SECTIONS,
  TRAINING_RECRUITMENT_SECTIONS,
  WHY_CHOOSE_US_SECTIONS,
  resolveAbsoluteSeoAssetUrl,
  type ContentSectionBlock,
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
  type HtmlSeoSection,
  type PublicSeoBranding,
  type SitemapEntry,
} from "../lib/seo.js";
import {
  buildMaintenanceHtml,
  computeRetryAfterSeconds,
  getMaintenanceSettings,
} from "../services/maintenance.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOCAL_MEDIA_DIR = resolve(__dirname, "../../uploads/public-media");
const SAFE_MEDIA_FILE_RE = /^[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/;

function parseJsonSafe(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string") return (raw && typeof raw === "object" ? normalizeCmsImages(raw as Record<string, unknown>) : {});
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? normalizeCmsImages(parsed) : {};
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

export function resolvePublicLogoUrl(url: unknown): string | null {
  const sanitized = sanitizePublicUrl(url);
  if (!sanitized) return null;
  const lower = sanitized.toLowerCase();
  if (lower.includes("rajforce") || lower.includes("raj-force")) return null;
  return sanitized;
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

  const [rows, managedRows] = await Promise.all([
    db.prepare(sql).all(...params) as Promise<Array<Record<string, any>>>,
    db.prepare(`SELECT DISTINCT section_type FROM cms_items`).all() as Promise<Array<{ section_type: string }>>,
  ]);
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

  c.header("Cache-Control", "no-store, max-age=0");

  if (section) {
    return c.json({ items });
  }

  const grouped: Record<string, typeof items> = {};
  for (const item of items) {
    if (!grouped[item.sectionType]) grouped[item.sectionType] = [];
    grouped[item.sectionType].push(item);
  }
  return c.json({
    sections: grouped,
    managedSections: managedRows.map((m) => m.section_type),
  });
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
  c.header("Cache-Control", "no-store, max-age=0");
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
  return c.json({ jobs: jobs.map(brandedJob) });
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
      resolvePublicLogoUrl(siteSettings.logoUrl) ||
      resolvePublicLogoUrl(org?.logo_url) ||
      resolvePublicLogoUrl(fallback.logoUrl) ||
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

  // Maintenance Mode: public (indexable) URLs get a proper HTTP 503 with
  // Retry-After — never 200, never a permanent redirect, never a permanent
  // noindex. App/login/noindex paths returned above, so the SPA shell (and
  // therefore Super Admin access) stays reachable during maintenance.
  const maintenance = await getMaintenanceSettings();
  if (maintenance.enabled) {
    const retryAfterSeconds = computeRetryAfterSeconds(maintenance);
    const html = buildMaintenanceHtml({
      settings: maintenance,
      branding: {
        name: branding.name,
        logoUrl: branding.logoUrl,
        email: branding.email,
        phone: branding.phone,
      },
      retryAfterSeconds,
    });
    return new Response(html, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
        "CDN-Cache-Control": "no-store",
        "Vercel-CDN-Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    });
  }

  const city = branding.city?.trim() || null;
  const businessSchema = buildUnifiedBusinessEntitySchema(branding, siteUrl);

  const staticMeta = PUBLIC_STATIC_PAGE_META[pathname];
  if (staticMeta) {
    let title = staticMeta.title;
    let description = staticMeta.description;
    let heading = staticMeta.heading;
    let imageUrl = staticMeta.imagePath;
    let imageAlt = staticMeta.imageAlt;
    let cmsCompanyBody: string | null = null;
    let cmsCompanySections: ContentSectionBlock[] | null = null;
    const ssrSections: HtmlSeoSection[] = [];
    const ssrFaqs: Array<{ q: string; a: string }> = [];
    const ssrLinks: Array<{ label: string; to: string }> = [];

    if (pathname === "/" && city) {
      title = `RajCommando Security Services in ${city} — Trained Security Guards & Facility Protection`;
      description = `Professional security agency in ${city} providing trained security guards, corporate security services, industrial security, residential security, event security, and CCTV monitoring.`;
    } else if (pathname === "/services" && city) {
      title = `Security Guard & Manpower Services in ${city} | ${BRAND.name}`;
    } else if (pathname === "/contact" && city) {
      title = `Contact RajCommando Security Services in ${city}`;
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
          const parsedJson = parseJsonSafe(row?.body_json);
          if (typeof parsedJson.body === "string" && parsedJson.body.trim()) {
            cmsCompanyBody = parsedJson.body.trim();
          }
          if (Array.isArray(parsedJson.sections) && parsedJson.sections.length > 0) {
            cmsCompanySections = parsedJson.sections as ContentSectionBlock[];
          }
        }
      }
    } catch {
      // Keep static meta on transient DB error
    }

    const toHtmlSections = (blocks: ContentSectionBlock[]): HtmlSeoSection[] =>
      blocks.map((b) => ({
        heading: b.heading,
        paragraphs: [b.body],
        bullets: b.bullets,
        links: b.linkTo && b.linkLabel ? [{ label: b.linkLabel, to: b.linkTo }] : undefined,
      }));

    if (pathname === "/") {
      ssrSections.push(
        {
          heading: "Security Guard & Facility Manpower Services",
          paragraphs: [
            "RajCommando Security Services deploys screened, uniformed personnel across residential societies, corporate workplaces, factories, warehouses, retail centres, healthcare campuses, and special events.",
          ],
          links: SERVICE_SLUGS.map((slug) => ({
            label: SERVICE_SEO_CATALOG[slug].title,
            to: `/services/${slug}`,
          })),
        },
        {
          heading: "Industries We Serve",
          paragraphs: [
            "Dedicated security planning adapted to sector-specific access control, visitor screening, and shift supervision requirements.",
          ],
          links: INDUSTRY_SLUGS.map((slug) => ({
            label: INDUSTRY_SEO_CATALOG[slug].label,
            to: `/industries/${slug}`,
          })),
        },
      );
      ssrLinks.push(
        { label: "Why Choose RajCommando", to: "/why-choose-us" },
        { label: "Training & Recruitment", to: "/training-recruitment" },
        { label: "Compliance & Governance", to: "/compliance" },
        { label: "Frequently Asked Questions", to: "/faq" },
        { label: "Request a Security Quotation", to: "/request-deployment" },
      );
    } else if (pathname === "/services") {
      ssrSections.push({
        heading: "All Security & Manpower Services",
        links: SERVICE_SLUGS.map((slug) => ({
          label: `${SERVICE_SEO_CATALOG[slug].title} — ${SERVICE_SEO_CATALOG[slug].description}`,
          to: `/services/${slug}`,
        })),
      });
    } else if (pathname === "/industries") {
      ssrSections.push({
        heading: "Sectors Protected by RajCommando",
        links: INDUSTRY_SLUGS.map((slug) => ({
          label: `${INDUSTRY_SEO_CATALOG[slug].label} — ${INDUSTRY_SEO_CATALOG[slug].description}`,
          to: `/industries/${slug}`,
        })),
      });
    } else if (pathname === "/about") {
      ssrSections.push(
        {
          heading: "Mission, Vision & Accountability",
          paragraphs: [
            cmsCompanyBody ||
              "RajCommando plans and delivers structured physical security deployments supported by field supervisor visits, verified attendance records, and clear post orders.",
          ],
        },
        {
          heading: "Explore Services & Standards",
          links: [
            { label: "Why Choose RajCommando", to: "/why-choose-us" },
            { label: "Our Technology", to: "/technology" },
            { label: "Training & Recruitment", to: "/training-recruitment" },
            { label: "Compliance & Governance", to: "/compliance" },
          ],
        },
      );
    } else if (pathname === "/why-choose-us") {
      if (cmsCompanyBody) ssrSections.push({ heading: "Overview", paragraphs: [cmsCompanyBody] });
      ssrSections.push(...toHtmlSections(cmsCompanySections || WHY_CHOOSE_US_SECTIONS));
    } else if (pathname === "/technology") {
      if (cmsCompanyBody) ssrSections.push({ heading: "Overview", paragraphs: [cmsCompanyBody] });
      ssrSections.push(...toHtmlSections(cmsCompanySections || TECHNOLOGY_SECTIONS));
    } else if (pathname === "/training-recruitment") {
      if (cmsCompanyBody) ssrSections.push({ heading: "Overview", paragraphs: [cmsCompanyBody] });
      ssrSections.push(...toHtmlSections(cmsCompanySections || TRAINING_RECRUITMENT_SECTIONS));
    } else if (pathname === "/compliance") {
      if (cmsCompanyBody) ssrSections.push({ heading: "Overview", paragraphs: [cmsCompanyBody] });
      ssrSections.push(...toHtmlSections(cmsCompanySections || COMPLIANCE_SECTIONS));
    } else if (pathname === "/careers") {
      ssrSections.push({
        heading: "Professional Expectations & Roles",
        bullets: CAREERS_EXPECTATIONS.map((e) => `${e.title}: ${e.body}`),
        links: [{ label: "Training & Recruitment Process", to: "/training-recruitment" }],
      });
      ssrFaqs.push(...CAREERS_FAQS);
      try {
        const today = new Date().toISOString().slice(0, 10);
        const jobs = (await db
          .prepare(
            `SELECT title, location FROM job_listings WHERE status = 'open' AND published = 1 AND (closing_date IS NULL OR closing_date = '' OR closing_date >= ?) ORDER BY created_at DESC`,
          )
          .all(today)) as Array<{ title: string; location?: string | null }>;
        if (jobs.length > 0) {
          ssrSections.unshift({
            heading: "Current Open Positions",
            bullets: jobs.map((j) => (j.location ? `${j.title} — ${j.location}` : j.title)),
          });
        }
      } catch {
        // Ignore transient job query error
      }
    } else if (pathname === "/contact") {
      ssrSections.push({
        heading: "Security Quotation & Recruitment Enquiries",
        paragraphs: [
          "Share your site city, property type, entry gates, preferred shift hours, and required personnel count for a tailored security deployment proposal.",
        ],
        links: [
          { label: "Request Deployment Proposal", to: "/request-deployment" },
          { label: "View Careers & Guard Openings", to: "/careers" },
          { label: "Privacy Policy", to: "/privacy" },
        ],
      });
    } else if (pathname === "/blog") {
      let dbPosts: Array<{ slug: string; title: string }> = [];
      try {
        dbPosts = (await db
          .prepare(
            `SELECT slug, title FROM cms_items WHERE section_type = 'blog' AND status = 'published' ORDER BY published_at DESC`,
          )
          .all()) as Array<{ slug: string; title: string }>;
      } catch {
        // Ignore transient blog query error
      }
      const seen = new Set(dbPosts.map((p) => p.slug));
      const postLinks = [
        ...dbPosts.map((p) => ({ label: p.title, to: `/blog/${p.slug}` })),
        ...INSIGHT_SLUGS.filter((slug) => !seen.has(slug)).map((slug) => ({
          label: INSIGHT_SEO_CATALOG[slug].title,
          to: `/blog/${slug}`,
        })),
      ];
      ssrSections.push({
        heading: "Published Security Insights & Customer Guides",
        links: postLinks,
      });
    } else if (pathname === "/faq") {
      try {
        const [totalRow, cmsFaqRows] = await Promise.all([
          db
            .prepare(`SELECT COUNT(*) as c FROM cms_items WHERE section_type = 'faq'`)
            .get() as Promise<{ c?: number } | undefined>,
          db
            .prepare(
              `SELECT title, summary, body_json FROM cms_items WHERE section_type = 'faq' AND status = 'published' ORDER BY COALESCE(display_order, 0) ASC, updated_at DESC`,
            )
            .all() as Promise<Array<{ title?: string; summary?: string; body_json?: string }>>,
        ]);
        const hasCmsFaqs = Number(totalRow?.c ?? 0) > 0;
        if (hasCmsFaqs) {
          const grouped = new Map<string, Array<{ q: string; a: string; linkTo?: string; linkLabel?: string }>>();
          for (const r of cmsFaqRows) {
            const q = (r.title || "").trim();
            const bj = parseJsonSafe(r.body_json);
            const a = (r.summary || (typeof bj.body === "string" ? bj.body : "") || "").trim();
            if (!q || !a) continue;
            const cat = (typeof bj.category === "string" && bj.category.trim()) || "General Security Services";
            const bucket = grouped.get(cat) ?? [];
            bucket.push({
              q,
              a,
              linkTo: typeof bj.linkTo === "string" ? bj.linkTo : undefined,
              linkLabel: typeof bj.linkLabel === "string" ? bj.linkLabel : undefined,
            });
            grouped.set(cat, bucket);
            ssrFaqs.push({ q, a });
          }
          for (const [cat, items] of grouped.entries()) {
            ssrSections.push({
              heading: cat,
              bullets: items.map((f) => `${f.q} — ${f.a}`),
              links: items.filter((it) => it.linkTo && it.linkLabel).map((it) => ({ label: it.linkLabel!, to: it.linkTo! })),
            });
          }
        } else {
          for (const cat of FAQ_CATEGORIES) {
            ssrSections.push({
              heading: cat.category,
              links: cat.items.filter((it) => it.linkTo && it.linkLabel).map((it) => ({ label: it.linkLabel!, to: it.linkTo! })),
            });
            for (const it of cat.items) {
              ssrFaqs.push({ q: it.q, a: it.a });
            }
          }
        }
      } catch {
        for (const cat of FAQ_CATEGORIES) {
          for (const it of cat.items) ssrFaqs.push({ q: it.q, a: it.a });
        }
      }
    } else if (pathname === "/privacy") {
      if (cmsCompanyBody) {
        ssrSections.push({ heading: "Published Privacy Policy", paragraphs: [cmsCompanyBody] });
      } else {
        ssrSections.push({
          heading: `Policy Notice (Effective ${PRIVACY_POLICY_META.effectiveDate})`,
          paragraphs: [PRIVACY_POLICY_META.reviewNotice],
        });
        ssrSections.push(
          ...PRIVACY_POLICY_SECTIONS.map((s) => ({
            heading: `${s.number}. ${s.title}`,
            paragraphs: s.paragraphs,
            bullets: s.bullets,
          })),
        );
      }
    } else if (pathname === "/terms") {
      if (cmsCompanyBody) {
        ssrSections.push({ heading: "Published Terms & Conditions", paragraphs: [cmsCompanyBody] });
      } else {
        ssrSections.push({
          heading: `Terms Notice (Effective ${TERMS_META.effectiveDate})`,
          paragraphs: [TERMS_META.reviewNotice],
        });
        ssrSections.push(
          ...TERMS_SECTIONS.map((s) => ({
            heading: `${s.number}. ${s.title}`,
            paragraphs: s.paragraphs,
            bullets: s.bullets,
          })),
        );
      }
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
    if (pathname === "/faq" && ssrFaqs.length > 0) {
      structuredData.push({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: ssrFaqs.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.a,
          },
        })),
      });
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
      preloadSizes: pathname === "/" ? photoSizes.hero : undefined,
      imageUrl,
      imageAlt,
      heading,
      bodyText: description,
      sections: ssrSections,
      faqs: ssrFaqs,
      links: ssrLinks,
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

        const responsibilities = Array.isArray(bj.responsibilities) ? (bj.responsibilities as string[]) : [];
        const benefits = Array.isArray(bj.benefits) ? (bj.benefits as string[]) : [];
        const processSteps = Array.isArray(bj.process) ? (bj.process as string[]) : [];
        const cmsFaqs = Array.isArray(bj.faqs)
          ? (bj.faqs as Array<{ q?: string; a?: string }>).filter(
              (f): f is { q: string; a: string } => Boolean(f?.q && f?.a),
            )
          : [];
        const svcSections: HtmlSeoSection[] = [];
        if (typeof bj.body === "string" && bj.body.trim()) {
          svcSections.push({ heading: "Service overview", paragraphs: [bj.body.trim()] });
        }
        if (responsibilities.length > 0) {
          svcSections.push({ heading: "What this service includes", bullets: responsibilities });
        }
        if (benefits.length > 0) {
          svcSections.push({ heading: "Practical benefits", bullets: benefits });
        }
        if (processSteps.length > 0) {
          svcSections.push({ heading: "Service coordination process", bullets: processSteps });
        }
        const relatedServiceLinks = SERVICE_SLUGS.filter((s) => s !== slug)
          .slice(0, 4)
          .map((s) => ({ label: SERVICE_SEO_CATALOG[s].title, to: `/services/${s}` }));

        const structuredData: Array<Record<string, unknown>> = [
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
        ];
        if (cmsFaqs.length > 0) {
          structuredData.push({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: cmsFaqs.map((item) => ({
              "@type": "Question",
              name: item.q,
              acceptedAnswer: { "@type": "Answer", text: item.a },
            })),
          });
        }

        const html = renderSeoHtmlDocument({
          status: 200,
          title,
          description,
          canonicalUrl,
          noindex: forceNoIndexEnv,
          preloadSizes: photoSizes.hero,
          imageUrl,
          imageAlt,
          heading: name,
          bodyText: description,
          sections: svcSections,
          faqs: cmsFaqs,
          links: [
            { label: `Request a Quote for ${name}`, to: `/request-deployment?service=${encodeURIComponent(slug)}` },
            { label: "Contact RajCommando Security Services", to: "/contact" },
            ...relatedServiceLinks,
          ],
          structuredData,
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
        const title = `${label} Security Services${city ? ` in ${city}` : ""} | ${BRAND.displayName}`;

        const roles = Array.isArray(bj.roles) ? (bj.roles as string[]) : [];
        const recommendedSlug = (bj.recommendedServiceSlug as string) || null;
        const indSections: HtmlSeoSection[] = [];
        if (roles.length > 0) {
          indSections.push({ heading: "Typical personnel deployed", bullets: roles });
        }
        const otherIndustryLinks = INDUSTRY_SLUGS.filter((s) => s !== slug)
          .slice(0, 4)
          .map((s) => ({ label: INDUSTRY_SEO_CATALOG[s].label, to: `/industries/${s}` }));

        const html = renderSeoHtmlDocument({
          status: 200,
          title,
          description,
          canonicalUrl,
          noindex: forceNoIndexEnv,
          preloadSizes: photoSizes.panel,
          imageUrl,
          imageAlt,
          heading,
          bodyText: description,
          sections: indSections,
          links: [
            ...(recommendedSlug && (SERVICE_SEO_CATALOG as Record<string, { title: string }>)[recommendedSlug]
              ? [
                  {
                    label: (SERVICE_SEO_CATALOG as Record<string, { title: string }>)[recommendedSlug].title,
                    to: `/services/${recommendedSlug}`,
                  },
                ]
              : []),
            { label: `Request a Quote for ${label}`, to: `/request-deployment` },
            ...otherIndustryLinks,
          ],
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
        const seoTitle = (bj.seoTitle as string) || `${postTitle} | RajCommando Security Insights`;
        const imageUrl =
          (bj.imageUrl as string) ||
          (bj.coverImage as string) ||
          (bj.featuredImage as string) ||
          staticPost?.imagePath;
        const imageAlt = (bj.imageAlt as string) || staticPost?.imageAlt || postTitle;
        const publishedTime = cmsPost?.published_at || null;
        const author = (bj.author as string) || null;

        const postBodyText = typeof bj.body === "string" && bj.body.trim() ? bj.body.trim() : null;
        const html = renderSeoHtmlDocument({
          status: 200,
          title: seoTitle,
          description,
          canonicalUrl,
          noindex: forceNoIndexEnv,
          ogType: "article",
          preloadSizes: photoSizes.article,
          imageUrl,
          imageAlt,
          publishedTime,
          heading: postTitle,
          bodyText: description,
          sections: postBodyText ? [{ heading: "Article Overview", paragraphs: [postBodyText.slice(0, 1200)] }] : [],
          links: [
            { label: "Back to Security Insights", to: "/blog" },
            { label: "Explore Security Services", to: "/services" },
            { label: "Request a Quote", to: "/request-deployment" },
          ],
          structuredData: [
            businessSchema,
            {
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: postTitle,
              description,
              mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl },
              image: resolveAbsoluteSeoAssetUrl(
                imageUrl,
                siteUrl,
                DEFAULT_OG_IMAGE_PATH,
                { requireRaster: true },
              ),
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
    description: "The requested page could not be found on RajCommando Security Services.",
    canonicalUrl,
    noindex: true,
    heading: "Page Not Found",
  });
  return respondHtml(404, notFoundHtml, true);
});

publicRoutes.get("/announcements", async (c) => {
  const location = (c.req.query("location") || "public_website").trim();
  const rows = (await db
    .prepare(
      `SELECT id, title, message, announcement_type, audience_role, target_location,
              priority, cta_label, cta_url, image_url, starts_at, ends_at, expires_at,
              status, is_enabled, published_at, created_at
       FROM announcements
       WHERE status = 'published'
         AND COALESCE(is_enabled, 1) = 1
         AND audience_role IN ('all', 'public', 'client', 'employee')
         AND COALESCE(target_location, 'all') IN ('all', ?)
       ORDER BY CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 ELSE 3 END, COALESCE(starts_at, published_at, created_at) DESC
       LIMIT 30`,
    )
    .all(location)) as Array<Record<string, any>>;

  const nowMs = Date.now();
  const announcements = rows
    .filter((row) => isAnnouncementLiveAt(row, nowMs))
    .slice(0, 5)
    .map((row) => ({
      id: row.id,
      title: row.title,
      message: row.message,
      announcementType: row.announcement_type || "notice",
      priority: row.priority || "normal",
      ctaLabel: row.cta_label || null,
      ctaUrl: row.cta_url || null,
      imageUrl: row.image_url || null,
      startsAt: row.starts_at || null,
      endsAt: row.ends_at || row.expires_at || null,
      publishedAt: row.published_at || row.created_at,
    }));

  const nextBoundaryAt = getSoonestAnnouncementBoundary(rows, nowMs);
  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({ announcements, nextBoundaryAt, serverTime: new Date(nowMs).toISOString() });
});

publicRoutes.get("/maintenance", async (c) => {
  const maintenance = await getMaintenanceSettings();
  const branding = await loadPublicBrandingData().catch(() => null);
  c.header("Cache-Control", "no-store, max-age=0");
  c.header("CDN-Cache-Control", "no-store");
  c.header("Vercel-CDN-Cache-Control", "no-store");
  if (maintenance.enabled) {
    c.header("Retry-After", String(computeRetryAfterSeconds(maintenance)));
  }
  return c.json({
    maintenance: {
      ...maintenance,
      retryAfterSeconds: computeRetryAfterSeconds(maintenance),
    },
    contact: {
      name: branding?.name ?? BRAND.name,
      logoUrl: branding?.logoUrl ?? null,
      email: branding?.email ?? null,
      phone: branding?.phone ?? null,
    },
  });
});

publicRoutes.get("/settings/branding", async (c) => {
  const branding = await loadPublicBrandingData();
  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({ branding });
});
