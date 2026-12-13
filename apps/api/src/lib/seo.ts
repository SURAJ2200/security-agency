import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BRAND,
  photoPreload,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_ORGANIZATION_LOGO_PATH,
  NOINDEX_ROUTE_PREFIXES,
  resolveAbsoluteSeoAssetUrl,
} from "@sentricore/shared";

const __dirname = dirname(fileURLToPath(import.meta.url));

export type SitemapEntry = {
  loc: string;
  lastmod?: string | null;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
};

export type PublicSeoBranding = {
  name: string;
  legalName: string;
  tagline: string;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
  workingHours: string | null;
  mapUrl: string | null;
  website: string | null;
  logoUrl: string | null;
  socialProfiles: string[];
  serviceAreas: string[];
  headerCtaLabel: string;
  headerCtaTo: string;
  footerDescription: string | null;
  copyrightText: string | null;
};

export type HtmlSeoSection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  links?: Array<{ label: string; to: string }>;
};

export type HtmlSeoPayload = {
  preloadSizes?: string;
  status: number;
  title: string;
  description: string;
  canonicalUrl: string;
  noindex: boolean;
  ogType?: "website" | "article";
  imageUrl?: string;
  imageAlt?: string;
  publishedTime?: string | null;
  heading?: string;
  bodyText?: string;
  sections?: HtmlSeoSection[];
  faqs?: Array<{ q: string; a: string }>;
  links?: Array<{ label: string; to: string }>;
  structuredData?: Array<Record<string, unknown>>;
  branding?: PublicSeoBranding | null;
  gscVerificationToken?: string | null;
};

function parseValidHttpOrigin(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLocalHostname(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export function isPreviewDeployment(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.VERCEL_ENV === "preview") return true;
  if (env.VERCEL === "1" && env.VERCEL_ENV && env.VERCEL_ENV !== "production") {
    return true;
  }
  return false;
}

export function isNonCanonicalHost(
  requestHost?: string | null,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!requestHost) return false;
  const cleanHost = requestHost.split(",")[0].trim().split(":")[0].toLowerCase();
  if (!cleanHost || cleanHost === "localhost" || cleanHost === "127.0.0.1") return false;

  const explicit =
    parseValidHttpOrigin(env.SITE_URL) ||
    parseValidHttpOrigin(env.PUBLIC_SITE_URL) ||
    parseValidHttpOrigin(env.VITE_SITE_URL);
  if (!explicit) return false;

  try {
    const canonicalHost = new URL(explicit).hostname.toLowerCase();
    return cleanHost !== canonicalHost;
  } catch {
    return false;
  }
}

export function resolveSiteUrl(
  headers?: { host?: string | null; proto?: string | null },
  env: NodeJS.ProcessEnv = process.env,
): string {
  const isProdOrVercel = env.NODE_ENV === "production" || env.VERCEL === "1";

  const explicit =
    parseValidHttpOrigin(env.SITE_URL) ||
    parseValidHttpOrigin(env.PUBLIC_SITE_URL) ||
    parseValidHttpOrigin(env.VITE_SITE_URL);
  if (explicit && (!isProdOrVercel || !isLocalHostname(explicit))) {
    return explicit;
  }

  const front =
    parseValidHttpOrigin(env.FRONTEND_URL) || parseValidHttpOrigin(env.WEB_ORIGIN);
  if (front && (!isProdOrVercel || !isLocalHostname(front))) {
    return front;
  }

  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL) {
    const prodUrl = parseValidHttpOrigin(env.VERCEL_PROJECT_PRODUCTION_URL);
    if (prodUrl) return prodUrl;
  }

  if (env.VERCEL_URL) {
    const vercelUrl = parseValidHttpOrigin(env.VERCEL_URL);
    if (vercelUrl) return vercelUrl;
  }

  if (env.VERCEL_PROJECT_PRODUCTION_URL) {
    const prodUrl = parseValidHttpOrigin(env.VERCEL_PROJECT_PRODUCTION_URL);
    if (prodUrl) return prodUrl;
  }

  if (headers?.host) {
    const proto = headers.proto?.split(",")[0]?.trim() || "https";
    const fromReq = parseValidHttpOrigin(`${proto}://${headers.host.split(",")[0].trim()}`);
    if (fromReq) return fromReq;
  }

  return "http://localhost:5173";
}

export function normalizePagePathname(rawPath: string): string {
  const withoutQuery = (rawPath || "/").split(/[?#]/)[0] || "/";
  const withLeading = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  if (withLeading === "/") return "/";
  return withLeading.replace(/\/+$/, "") || "/";
}

export function isNoIndexRoute(pathname: string): boolean {
  const normalized = normalizePagePathname(pathname);
  return NOINDEX_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatSitemapDate(raw?: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function buildSitemapXml(entries: SitemapEntry[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];

  for (const entry of entries) {
    lines.push("  <url>");
    lines.push(`    <loc>${escapeXml(entry.loc)}</loc>`);
    if (entry.lastmod) {
      lines.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
    }
    if (entry.changefreq) {
      lines.push(`    <changefreq>${entry.changefreq}</changefreq>`);
    }
    if (entry.priority) {
      lines.push(`    <priority>${entry.priority}</priority>`);
    }
    lines.push("  </url>");
  }

  lines.push("</urlset>");
  return `${lines.join("\n")}\n`;
}

/**
 * In preview deployments, allow crawlers to fetch pages (except private /app and /api)
 * so they can read the `X-Robots-Tag: noindex, nofollow` header and `<meta name="robots" content="noindex, nofollow">`
 * instead of creating uncrawled "blocked by robots.txt" index entries. Omit Sitemap on previews.
 */
export function buildRobotsTxt(opts: { siteUrl: string; isPreview: boolean }): string {
  if (opts.isPreview) {
    return [
      "User-agent: *",
      "Allow: /",
      "Allow: /api/public/",
      "Allow: /api/cms/",
      "Disallow: /app/",
      "Disallow: /api/",
      "",
    ].join("\n");
  }

  const base = opts.siteUrl.replace(/\/+$/, "");
  return [
    "User-agent: *",
    "Allow: /",
    "Allow: /api/public/",
    "Allow: /api/cms/",
    "Disallow: /app/",
    "Disallow: /api/",
    "Disallow: /login",
    "Disallow: /signup",
    "Disallow: /setup-admin",
    "Disallow: /accept-invitation",
    "Disallow: /reset-password",
    "Disallow: /request-deployment",
    "",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ].join("\n");
}

function resolveAbsUrl(
  pathOrUrl: string | null | undefined,
  origin: string,
  fallbackPath = DEFAULT_OG_IMAGE_PATH,
): string {
  return resolveAbsoluteSeoAssetUrl(pathOrUrl, origin, fallbackPath, {
    requireRaster: true,
  });
}

export function buildUnifiedBusinessEntitySchema(
  branding: PublicSeoBranding | null | undefined,
  origin: string,
): Record<string, unknown> {
  const baseOrigin = origin.replace(/\/+$/, "");
  const name = branding?.legalName || branding?.name || BRAND.name;
  const url = branding?.website || `${baseOrigin}/`;
  const logo = resolveAbsUrl(
    branding?.logoUrl || DEFAULT_ORGANIZATION_LOGO_PATH,
    baseOrigin,
    DEFAULT_ORGANIZATION_LOGO_PATH,
  );
  const image = resolveAbsUrl(DEFAULT_OG_IMAGE_PATH, baseOrigin, DEFAULT_OG_IMAGE_PATH);
  const hasVerifiedAddress = Boolean(
    branding?.address || (branding?.city && branding?.state),
  );

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": hasVerifiedAddress ? ["Organization", "LocalBusiness"] : "Organization",
    "@id": `${baseOrigin}/#organization`,
    name,
    url,
    logo,
    image,
    description: branding?.footerDescription || branding?.tagline || BRAND.heroSupport,
  };

  if (branding?.phone || branding?.email) {
    schema.contactPoint = {
      "@type": "ContactPoint",
      contactType: "customer service",
      ...(branding.phone ? { telephone: branding.phone } : {}),
      ...(branding.email ? { email: branding.email } : {}),
      availableLanguage: ["English", "Hindi"],
    };
  }
  if (hasVerifiedAddress) {
    if (branding?.phone) schema.telephone = branding.phone;
    if (branding?.email) schema.email = branding.email;
    if (branding?.workingHours) schema.openingHours = branding.workingHours;
    if (branding?.mapUrl) schema.hasMap = branding.mapUrl;
    schema.address = {
      "@type": "PostalAddress",
      ...(branding?.address ? { streetAddress: branding.address } : {}),
      ...(branding?.city ? { addressLocality: branding.city } : {}),
      ...(branding?.state ? { addressRegion: branding.state } : {}),
      ...(branding?.postalCode ? { postalCode: branding.postalCode } : {}),
      addressCountry: branding?.country || "IN",
    };
  }
  if (branding?.serviceAreas && branding.serviceAreas.length > 0) {
    schema.areaServed = branding.serviceAreas.map((area) => ({
      "@type": "Place",
      name: area,
    }));
  }
  if (branding?.socialProfiles && branding.socialProfiles.length > 0) {
    schema.sameAs = branding.socialProfiles;
  }

  return schema;
}

let cachedHtmlTemplate: string | null = null;

function loadWebHtmlTemplate(): string {
  if (cachedHtmlTemplate && process.env.NODE_ENV === "production") {
    return cachedHtmlTemplate;
  }

  const candidates = [
    resolve(__dirname, "../../../web/dist/index.html"),
    resolve(process.cwd(), "apps/web/dist/index.html"),
    resolve(process.cwd(), "../web/dist/index.html"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      cachedHtmlTemplate = readFileSync(candidate, "utf8");
      return cachedHtmlTemplate;
    }
  }

  return [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '    <meta name="robots" content="index, follow" />',
    "    <title>RajCommando Security Services</title>",
    '    <meta name="description" content="RajCommando Security Services" />',
    "  </head>",
    "  <body>",
    '    <div id="root"></div>',
    "  </body>",
    "</html>",
  ].join("\n");
}

function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}

function buildInitialRootContent(payload: HtmlSeoPayload): string {
  if (payload.status === 404) {
    return [
      '<main style="max-width:720px;margin:48px auto;padding:0 16px;font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,\'Segoe UI\',Arial,sans-serif;line-height:1.65;color:#404040">',
      '  <h1 style="color:#171717;line-height:1.22">Page Not Found</h1>',
      `  <p>${escapeHtml(payload.description)}</p>`,
      '  <p><a href="/">Return to Home</a> · <a href="/services">Explore Security Services</a></p>',
      "</main>",
    ].join("\n");
  }

  if (payload.noindex && !payload.heading) {
    return "";
  }

  const b = payload.branding;
  const napParts = [
    b?.legalName || b?.name,
    b?.address,
    b?.phone ? `Phone: ${b.phone}` : null,
    b?.email ? `Email: ${b.email}` : null,
    b?.workingHours ? `Hours: ${b.workingHours}` : null,
    b?.serviceAreas && b.serviceAreas.length > 0
      ? `Service Areas: ${b.serviceAreas.join(", ")}`
      : null,
  ].filter((v): v is string => Boolean(v));

  const sectionsHtml = (payload.sections || [])
    .map((sec) => {
      const parts = [`    <section style="margin-top:20px">`, `      <h2>${escapeHtml(sec.heading)}</h2>`];
      for (const p of sec.paragraphs || []) {
        if (p) parts.push(`      <p>${escapeHtml(p)}</p>`);
      }
      if (sec.bullets && sec.bullets.length > 0) {
        parts.push("      <ul>");
        for (const b of sec.bullets) {
          parts.push(`        <li>${escapeHtml(b)}</li>`);
        }
        parts.push("      </ul>");
      }
      if (sec.links && sec.links.length > 0) {
        parts.push("      <ul>");
        for (const lnk of sec.links) {
          parts.push(`        <li><a href="${escapeHtml(lnk.to)}">${escapeHtml(lnk.label)}</a></li>`);
        }
        parts.push("      </ul>");
      }
      parts.push("    </section>");
      return parts.join("\n");
    })
    .join("\n");

  const faqsHtml =
    payload.faqs && payload.faqs.length > 0
      ? [
          '    <section style="margin-top:24px">',
          "      <h2>Frequently Asked Questions</h2>",
          ...payload.faqs.map(
            (item) =>
              `      <article style="margin-top:12px"><h3>${escapeHtml(item.q)}</h3><p>${escapeHtml(item.a)}</p></article>`,
          ),
          "    </section>",
        ].join("\n")
      : "";

  const linksHtml =
    payload.links && payload.links.length > 0
      ? [
          '    <nav aria-label="Related pages" style="margin-top:20px">',
          "      <h2>Explore Related Pages</h2>",
          "      <ul>",
          ...payload.links.map(
            (lnk) => `        <li><a href="${escapeHtml(lnk.to)}">${escapeHtml(lnk.label)}</a></li>`,
          ),
          "      </ul>",
          "    </nav>",
        ].join("\n")
      : "";

  return [
    '<div class="rf-ssr-shell" style="max-width:1040px;margin:0 auto;padding:24px 16px;font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,\'Segoe UI\',Arial,sans-serif;line-height:1.65;color:#404040">',
    "  <header>",
    '    <a href="/">RajCommando Security Services</a>',
    '    <nav aria-label="Primary navigation">',
    '      <a href="/about">About Us</a> · ',
    '      <a href="/services">Services</a> · ',
    '      <a href="/industries">Industries</a> · ',
    '      <a href="/why-choose-us">Why Choose Us</a> · ',
    '      <a href="/blog">Insights</a> · ',
    '      <a href="/careers">Careers</a> · ',
    '      <a href="/faq">FAQ</a> · ',
    '      <a href="/contact">Contact</a>',
    "    </nav>",
    "  </header>",
    "  <main>",
    `    <h1>${escapeHtml(payload.heading || payload.title)}</h1>`,
    `    <p>${escapeHtml(payload.bodyText || payload.description)}</p>`,
    sectionsHtml,
    faqsHtml,
    linksHtml,
    napParts.length > 0
      ? `    <address>${napParts.map((part) => escapeHtml(part)).join(" | ")}</address>`
      : "",
    "  </main>",
    '  <footer style="margin-top:24px;border-top:1px solid #DEDEDA;padding-top:12px">',
    '    <nav aria-label="Footer navigation">',
    '      <a href="/technology">Technology</a> · ',
    '      <a href="/training-recruitment">Training &amp; Recruitment</a> · ',
    '      <a href="/compliance">Compliance</a> · ',
    '      <a href="/privacy">Privacy Policy</a> · ',
    '      <a href="/terms">Terms &amp; Conditions</a>',
    "    </nav>",
    "  </footer>",
    "</div>",
  ]
    .filter(Boolean)
    .join("\n");
}

export function renderSeoHtmlDocument(payload: HtmlSeoPayload): string {
  // The static index is also the template for every Hono route.
  const hint = payload.preloadSizes ? photoPreload(payload.imageUrl, payload.preloadSizes) : "";
  let html = loadWebHtmlTemplate()
    .replace(/<link rel="preload" as="image" imagesrcset="[^"]+"[^>]*>/g, "")
    .replace(/<meta name="viewport"[^>]*>/, tag => tag + "\n    " + hint);

  const robotsContent = payload.noindex
    ? "noindex, nofollow"
    : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

  const origin = (() => {
    try {
      return new URL(payload.canonicalUrl).origin;
    } catch {
      return "";
    }
  })();

  const ogImage = resolveAbsUrl(payload.imageUrl, origin || "http://localhost:5173");
  const ogImageAlt =
    payload.imageAlt ||
    "RajCommando uniformed Indian security team stationed at a corporate office entrance";

  // Strip build-time SEO tags that we regenerate cleanly per request
  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\s+name="description"[\s\S]*?\/>/gi, "")
    .replace(/<meta\s+name="robots"[\s\S]*?\/>/gi, "")
    .replace(/<meta\s+name="google-site-verification"[\s\S]*?\/>/gi, "")
    .replace(/<link\s+rel="canonical"[\s\S]*?\/>/gi, "")
    .replace(/<meta\s+property="og:[^"]*"[\s\S]*?\/>/gi, "")
    .replace(/<meta\s+name="twitter:[^"]*"[\s\S]*?\/>/gi, "")
    .replace(/<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, "");

  const seoHeadTags = [
    `<title>${escapeHtml(payload.title)}</title>`,
    `<meta name="description" content="${escapeHtml(payload.description)}" />`,
    `<meta name="robots" content="${robotsContent}" />`,
    `<link rel="canonical" href="${escapeHtml(payload.canonicalUrl)}" />`,
    payload.gscVerificationToken && !payload.noindex
      ? `<meta name="google-site-verification" content="${escapeHtml(payload.gscVerificationToken)}" />`
      : "",
    `<meta property="og:site_name" content="${escapeHtml(BRAND.name)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="${payload.ogType || "website"}" />`,
    `<meta property="og:title" content="${escapeHtml(payload.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(payload.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(payload.canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}" />`,
    payload.ogType === "article" && payload.publishedTime
      ? `<meta property="article:published_time" content="${escapeHtml(payload.publishedTime)}" />`
      : "",
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(payload.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(payload.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(ogImageAlt)}" />`,
    ...(payload.structuredData || []).map(
      (item) =>
        `<script type="application/ld+json" data-rf-seo="true">${serializeJsonLd(item)}</script>`,
    ),
  ]
    .filter(Boolean)
    .join("\n    ");

  html = html.replace("</head>", `    ${seoHeadTags}\n  </head>`);

  const initialRootHtml = buildInitialRootContent(payload);
  if (initialRootHtml) {
    html = html.replace(
      '<div id="root"></div>',
      `<div id="root">${initialRootHtml}</div>`,
    );
  }

  return html;
}
