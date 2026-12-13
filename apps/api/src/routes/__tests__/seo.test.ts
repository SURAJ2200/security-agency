import { PassThrough } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handle } from "@hono/node-server/vercel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockQueryRows, mockGetRow } = vi.hoisted(() => ({
  mockQueryRows: vi.fn(async (_sql?: string, ..._args: any[]) => [] as any[]),
  mockGetRow: vi.fn(async (_sql?: string, ..._args: any[]) => undefined as any),
}));

vi.mock("../../db/index.js", () => {
  const prepare = (sql: string) => ({
    all: (...args: any[]) => mockQueryRows(sql, ...args),
    get: (...args: any[]) => mockGetRow(sql, ...args),
    run: vi.fn(async () => ({ rowCount: 1 })),
  });
  return {
    db: {
      prepare,
      transaction: (fn: (tx: any) => Promise<any>) => () => fn({ prepare }),
    },
    initDb: vi.fn(async () => {}),
    verifyDatabasePrepared: vi.fn(async () => {}),
    initSchema: vi.fn(async () => {}),
    id: (prefix = "") => `${prefix}seo123`,
    nowIso: () => "2026-12-13T00:00:00.000Z",
    pool: { query: vi.fn(async () => ({ rows: [{ ok: 1 }] })) },
  };
});

import {
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_ORGANIZATION_LOGO_PATH,
  resolveAbsoluteSeoAssetUrl,
} from "@sentricore/shared";
import { app } from "../../app.js";
import { buildRobotsTxt, buildSitemapXml, resolveSiteUrl } from "../../lib/seo.js";

vi.mock("../../../../../apps/api/dist/vercel.js", () => ({
  default: handle(app),
}));

describe("Technical SEO: dynamic sitemap.xml, robots.txt, and branding NAP", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    mockQueryRows.mockReset().mockResolvedValue([]);
    mockGetRow.mockReset().mockResolvedValue(undefined);
    process.env = { ...originalEnv };
    delete process.env.SITE_URL;
    delete process.env.PUBLIC_SITE_URL;
    delete process.env.VITE_SITE_URL;
    delete process.env.VERCEL_ENV;
    delete process.env.VERCEL_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("generates valid XML sitemap with absolute canonical URLs and excludes private/auth routes", async () => {
    process.env.SITE_URL = "https://rajforcesecurity.com/";
    mockQueryRows.mockImplementation(async (sql?: string) => {
      if (sql && sql.includes("FROM cms_items")) {
        return [
          {
            section_type: "blog",
            slug: "custom-cms-security-guide",
            published_at: "2026-12-10T10:00:00.000Z",
            updated_at: "2026-12-12T08:30:00.000Z",
          },
          {
            section_type: "service",
            slug: "vip-protection-services",
            published_at: "2026-12-09T10:00:00.000Z",
            updated_at: "2026-12-11T09:00:00.000Z",
          },
        ];
      }
      return [];
    });

    const res = await app.request("/api/public/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");

    const xml = await res.text();
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<loc>https://rajforcesecurity.com/</loc>");
    expect(xml).toContain("<loc>https://rajforcesecurity.com/services/corporate-office-security</loc>");
    expect(xml).toContain("<loc>https://rajforcesecurity.com/industries/corporate-offices</loc>");
    expect(xml).toContain("<loc>https://rajforcesecurity.com/blog/planning-event-security-and-crowd-management</loc>");
    expect(xml).toContain("<loc>https://rajforcesecurity.com/blog/custom-cms-security-guide</loc>");
    expect(xml).toContain("<lastmod>2026-12-12</lastmod>");
    expect(xml).toContain("<loc>https://rajforcesecurity.com/services/vip-protection-services</loc>");

    expect(xml).not.toContain("/app/");
    expect(xml).not.toContain("/login");
    expect(xml).not.toContain("/signup");
    expect(xml).not.toContain("/setup-admin");
    expect(xml).not.toContain("/request-deployment");
    expect(xml).not.toContain("/case-studies");
  });

  it("generates production robots.txt allowing public pages and blocking private routes", async () => {
    process.env.SITE_URL = "https://rajforcesecurity.com";
    process.env.VERCEL_ENV = "production";

    const res = await app.request("/api/public/robots.txt");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(res.headers.get("x-robots-tag")).toBeNull();

    const text = await res.text();
    expect(text).toContain("User-agent: *");
    expect(text).toContain("Allow: /");
    expect(text).toContain("Allow: /api/public/");
    expect(text).toContain("Allow: /api/cms/");
    expect(text).toContain("Disallow: /app/");
    expect(text).toContain("Disallow: /api/");
    expect(text).toContain("Disallow: /login");
    expect(text).toContain("Disallow: /signup");
    expect(text).toContain("Disallow: /request-deployment");
    expect(text).toContain("Sitemap: https://rajforcesecurity.com/sitemap.xml");
  });

  it("allows crawlers on Vercel preview robots.txt to read X-Robots-Tag noindex without Sitemap", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    process.env.VERCEL_URL = "security-agency-git-feature.vercel.app";

    const robotsRes = await app.request("/api/public/robots.txt");
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain("Allow: /");
    expect(robotsText).toContain("Disallow: /app/");
    expect(robotsText).not.toContain("Sitemap:");

    const sitemapRes = await app.request("/api/public/sitemap.xml");
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("resolves canonical site URL cleanly across SITE_URL, VERCEL_PROJECT_PRODUCTION_URL, and request headers", () => {
    expect(resolveSiteUrl(undefined, { SITE_URL: "https://custom-domain.in/" } as any)).toBe(
      "https://custom-domain.in",
    );
    expect(
      resolveSiteUrl(undefined, {
        NODE_ENV: "production",
        VERCEL: "1",
        VERCEL_ENV: "production",
        FRONTEND_URL: "http://localhost:5173",
        VERCEL_PROJECT_PRODUCTION_URL: "security-agency-teal.vercel.app",
      } as any),
    ).toBe("https://security-agency-teal.vercel.app");
    expect(
      resolveSiteUrl({ host: "demo.example.com", proto: "https" }, {} as any),
    ).toBe("https://demo.example.com");
  });

  it("escapes XML special characters in buildSitemapXml and formats buildRobotsTxt", () => {
    const xml = buildSitemapXml([
      { loc: "https://example.com/search?a=1&b=2", lastmod: "2026-12-13", priority: "0.5" },
    ]);
    expect(xml).toContain("https://example.com/search?a=1&amp;b=2");
    expect(buildRobotsTxt({ siteUrl: "https://example.com/", isPreview: false })).toContain(
      "Sitemap: https://example.com/sitemap.xml",
    );
  });

  it("exposes verified location, service areas, and social profiles in /api/public/settings/branding", async () => {
    mockGetRow.mockImplementation(async (sql?: string) => {
      if (sql && sql.includes("FROM organizations")) {
        return {
          id: "org_1",
          name: "RajForce Security Services",
          legal_name: "RajForce Security Services Pvt Ltd",
          display_name: "RajForce",
          tagline: "Protection. Discipline. Trust.",
          email: "contact@rajforcesecurity.com",
          phone: "+91-9876543210",
          website: "https://rajforcesecurity.com",
          logo_url: null,
          registered_office: "Sector 62, Noida",
          city: "Noida",
          state: "Uttar Pradesh",
          pin_code: "201301",
        };
      }
      if (sql && sql.includes("FROM cms_items")) {
        return {
          body_json: JSON.stringify({
            workingHours: "Mo-Su 00:00-23:59",
            linkedinUrl: "https://www.linkedin.com/company/rajforce",
            invalidUrl: "javascript:alert(1)",
          }),
        };
      }
      return undefined;
    });
    mockQueryRows.mockImplementation(async (sql?: string) => {
      if (sql && sql.includes("FROM branches")) {
        return [{ city: "Noida", state: "Uttar Pradesh", operating_region: "Delhi NCR" }];
      }
      return [];
    });

    const res = await app.request("/api/public/settings/branding");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.branding.city).toBe("Noida");
    expect(json.branding.state).toBe("Uttar Pradesh");
    expect(json.branding.postalCode).toBe("201301");
    expect(json.branding.workingHours).toBe("Mo-Su 00:00-23:59");
    expect(json.branding.socialProfiles).toEqual(["https://www.linkedin.com/company/rajforce"]);
    expect(json.branding.serviceAreas).toContain("Noida, Uttar Pradesh");
    expect(json.branding.serviceAreas).toContain("Delhi NCR");
  });

  it("bridges /sitemap.xml and /robots.txt through api/_bridge.ts to public SEO endpoints", async () => {
    const bridgePath = new URL("../../../../../api/_bridge.ts", import.meta.url).href;
    const { handleVercelRequest } = (await import(/* @vite-ignore */ bridgePath)) as {
      handleVercelRequest: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>;
    };

    const runBridge = async (url: string) => {
      const stream = new PassThrough() as unknown as IncomingMessage & PassThrough;
      stream.url = url;
      stream.method = "GET";
      stream.headers = { host: "rajforcesecurity.com" };
      stream.rawHeaders = ["host", "rajforcesecurity.com"];

      let statusCode = 0;
      const chunks: Buffer[] = [];
      const res = {
        statusCode: 200,
        setHeader: vi.fn(),
        getHeader: vi.fn(),
        removeHeader: vi.fn(),
        writeHead: vi.fn((code: number) => {
          statusCode = code;
          return res;
        }),
        write: vi.fn((chunk: any) => {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          return true;
        }),
        end: vi.fn((chunk?: any) => {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }),
        on: vi.fn(),
        once: vi.fn(),
        emit: vi.fn(),
      } as unknown as ServerResponse;

      await handleVercelRequest(stream, res);
      return {
        reqUrl: stream.url,
        status: statusCode || (res as any).statusCode,
        body: Buffer.concat(chunks).toString("utf8"),
      };
    };

    const sitemapResult = await runBridge("/sitemap.xml");
    expect(sitemapResult.reqUrl).toBe("/api/public/sitemap.xml");
    expect(sitemapResult.status).toBe(200);
    expect(sitemapResult.body).toContain("<urlset");

    const robotsResult = await runBridge("/robots.txt");
    expect(robotsResult.reqUrl).toBe("/api/public/robots.txt");
    expect(robotsResult.status).toBe(200);
    expect(robotsResult.body).toContain("User-agent: *");

    const serviceHtmlResult = await runBridge("/services/corporate-office-security");
    expect(serviceHtmlResult.status).toBe(200);
    expect(serviceHtmlResult.body).toContain("Corporate Office Security");

    const notFoundResult = await runBridge("/nonexistent-route");
    expect(notFoundResult.status).toBe(404);
    expect(notFoundResult.body).toContain("Page Not Found");
  });

  it("renders raw HTML metadata, JSON-LD, and crawlable content without JS, and returns HTTP 404 for invalid slugs/routes", async () => {
    process.env.SITE_URL = "https://rajforcesecurity.com";
    process.env.VITE_GOOGLE_SITE_VERIFICATION = "gsc-test-token";

    // 1. Homepage without verified address -> single Organization + WebSite (no LocalBusiness missing address)
    const homeRes = await app.request("/api/public/page-html?path=/");
    expect(homeRes.status).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml.match(/as="image"/g)).toHaveLength(1);
    expect(homeHtml).toContain('imagesrcset="/images/rajforce/responsive/01-hero-security-team-480.webp 480w');
    expect(homeHtml).toContain('imagesizes="100vw" fetchpriority="high"');
    expect(homeHtml).toContain("<title>RajForce Security Services");
    expect(homeHtml).toContain('<link rel="canonical" href="https://rajforcesecurity.com/" />');
    expect(homeHtml).toContain('<meta name="google-site-verification" content="gsc-test-token" />');
    expect(homeHtml).toContain('"@type":"Organization"');
    expect(homeHtml).not.toContain('"LocalBusiness"');
    expect(homeHtml).toContain("<h1>Protecting people. Securing businesses.</h1>");

    // 2. Service detail page -> HTTP 200 + Service JSON-LD
    const svcRes = await app.request("/api/public/page-html?path=/services/corporate-office-security");
    expect(svcRes.status).toBe(200);
    const svcHtml = await svcRes.text();
    expect(svcHtml).not.toContain("01-hero-security-team-480.webp");
    expect(svcHtml).toContain("09-corporate-security-480.webp 480w");
    expect(svcHtml).toContain("Corporate Office Security");
    expect(svcHtml).toContain('"@type":"Service"');
    expect(svcHtml).toContain('"@type":"BreadcrumbList"');
    expect(svcHtml).toContain('<link rel="canonical" href="https://rajforcesecurity.com/services/corporate-office-security" />');

    // 3. Blog article -> HTTP 200 + og:type=article + BlogPosting JSON-LD
    const blogRes = await app.request(
      "/api/public/page-html?path=/blog/how-to-choose-a-professional-security-services-company",
    );
    expect(blogRes.status).toBe(200);
    const blogHtml = await blogRes.text();
    expect(blogHtml).toContain('<meta property="og:type" content="article" />');
    expect(blogHtml).toContain('"@type":"BlogPosting"');

    // 4. Invalid slugs & unknown routes -> true HTTP 404 + noindex
    for (const badPath of [
      "/unknown-page",
      "/case-studies",
      "/services/invalid-service-slug",
      "/industries/invalid-industry-slug",
      "/blog/invalid-blog-slug",
    ]) {
      const badRes = await app.request(`/api/public/page-html?path=${encodeURIComponent(badPath)}`);
      expect(badRes.status).toBe(404);
      expect(badRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      const badHtml = await badRes.text();
      expect(badHtml).toContain('<meta name="robots" content="noindex, nofollow" />');
    }

    // 5. Private/auth routes -> HTTP 200 + noindex + no GSC tag
    for (const privPath of ["/login", "/signup", "/app/admin/dashboard", "/request-deployment"]) {
      const privRes = await app.request(`/api/public/page-html?path=${encodeURIComponent(privPath)}`);
      expect(privRes.status).toBe(200);
      expect(privRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      const privHtml = await privRes.text();
      expect(privHtml).toContain('<meta name="robots" content="noindex, nofollow" />');
      expect(privHtml).not.toContain("google-site-verification");
    }

    // 6. Non-canonical .vercel.app host when custom SITE_URL is set -> noindex + canonical points to custom domain
    const aliasRes = await app.request("/api/public/page-html?path=/about", {
      headers: { host: "security-agency-teal.vercel.app" },
    });
    expect(aliasRes.status).toBe(200);
    expect(aliasRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const aliasHtml = await aliasRes.text();
    expect(aliasHtml).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(aliasHtml).toContain('<link rel="canonical" href="https://rajforcesecurity.com/about" />');
  });

  it("emits unified [Organization, LocalBusiness] JSON-LD only when verified address is configured", async () => {
    process.env.SITE_URL = "https://rajforcesecurity.com";
    mockGetRow.mockImplementation(async (sql?: string) => {
      if (sql && sql.includes("FROM organizations")) {
        return {
          id: "org_1",
          name: "RajForce Security Services",
          legal_name: "RajForce Security Services Pvt Ltd",
          display_name: "RajForce",
          tagline: "Protection. Discipline. Trust.",
          email: "info@rajforcesecurity.com",
          phone: "+91-9876543210",
          website: "https://rajforcesecurity.com",
          logo_url: null,
          registered_office: "Sector 62, Noida",
          city: "Noida",
          state: "Uttar Pradesh",
          pin_code: "201301",
        };
      }
      return undefined;
    });

    const res = await app.request("/api/public/page-html?path=/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('"@type":["Organization","LocalBusiness"]');
    expect(html).toContain('"@type":"PostalAddress"');
    expect(html).toContain('"addressLocality":"Noida"');
    expect(html).not.toContain('"aggregateRating"');
  });

  it("emits rich crawlable SSR content and matching FAQPage schema across /faq, /privacy, /terms, and /services/event-security", async () => {
    process.env.SITE_URL = "https://rajforcesecurity.com";

    const faqRes = await app.request("/api/public/page-html?path=/faq");
    expect(faqRes.status).toBe(200);
    const faqHtml = await faqRes.text();
    expect(faqHtml).toContain("General Security Services");
    expect(faqHtml).toContain("Privacy and Customer Information");
    expect(faqHtml).toContain('"@type":"FAQPage"');
    expect(faqHtml).toContain("How are security service charges determined?");

    const privacyRes = await app.request("/api/public/page-html?path=/privacy");
    expect(privacyRes.status).toBe(200);
    const privacyHtml = await privacyRes.text();
    expect(privacyHtml).toContain("Identity of the Website Operator");
    expect(privacyHtml).toContain("Cookies and Browser Storage");
    expect(privacyHtml).toContain("Digital Personal Data Protection Act, 2023");

    const termsRes = await app.request("/api/public/page-html?path=/terms");
    expect(termsRes.status).toBe(200);
    const termsHtml = await termsRes.text();
    expect(termsHtml).toContain("Distinction Between Website Terms and Commercial Service Contracts");

    const eventRes = await app.request("/api/public/page-html?path=/services/event-security");
    expect(eventRes.status).toBe(200);
    const eventHtml = await eventRes.text();
    expect(eventHtml).toContain('"@type":"Service"');
    expect(eventHtml).toContain("/request-deployment?service=event-security");
  });

  it("rejects data: URIs and SVG logos in structured data and social metadata, emitting valid /icon-512.png HTTPS URLs", async () => {
    // 1. Direct shared helper tests (client + server consistency)
    const origin = "https://security-agency-teal.vercel.app";
    expect(
      resolveAbsoluteSeoAssetUrl(
        "data:image/svg+xml;base64,PHN2Zy8+",
        origin,
        DEFAULT_ORGANIZATION_LOGO_PATH,
        { requireRaster: true },
      ),
    ).toBe("https://security-agency-teal.vercel.app/icon-512.png");
    expect(
      resolveAbsoluteSeoAssetUrl(
        "/branding/rajforce-logo-horizontal.svg",
        origin,
        DEFAULT_ORGANIZATION_LOGO_PATH,
        { requireRaster: true },
      ),
    ).toBe("https://security-agency-teal.vercel.app/icon-512.png");
    expect(
      resolveAbsoluteSeoAssetUrl(
        "https://cdn.example.com/official-logo.png",
        origin,
        DEFAULT_ORGANIZATION_LOGO_PATH,
        { requireRaster: true },
      ),
    ).toBe("https://cdn.example.com/official-logo.png");
    expect(
      resolveAbsoluteSeoAssetUrl(
        "data:image/png;base64,iVBORw0KGgo=",
        "https://rajforcesecurity.com",
        DEFAULT_OG_IMAGE_PATH,
        { requireRaster: true },
      ),
    ).toBe("https://rajforcesecurity.com/images/rajforce/01-hero-security-team.webp");

    // 2. End-to-end SSR Organization + LocalBusiness JSON-LD with data:image logo_url in organizations table
    mockGetRow.mockImplementation(async (sql?: string) => {
      if (sql && sql.includes("FROM organizations")) {
        return {
          id: "org_1",
          name: "RajForce Security Services",
          legal_name: "RajForce Security Services Pvt Ltd",
          display_name: "RajForce",
          tagline: "Protection. Discipline. Trust.",
          email: "info@rajforcesecurity.com",
          phone: "+91-9876543210",
          website: "https://security-agency-teal.vercel.app",
          logo_url: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==",
          registered_office: "Sector 62",
          city: "Noida",
          state: "Uttar Pradesh",
          pin_code: "201301",
        };
      }
      if (sql && sql.includes("cms_items") && sql.includes("section_type = 'blog'")) {
        return {
          title: "Choosing a Security Partner",
          summary: "Checklist for commercial facilities.",
          body_json: JSON.stringify({
            imageUrl: "data:image/svg+xml;base64,PHN2Zy8+",
          }),
          published_at: "2026-12-01T00:00:00.000Z",
        };
      }
      return undefined;
    });

    process.env.SITE_URL = "https://security-agency-teal.vercel.app";
    const homeRes = await app.request("/api/public/page-html?path=/");
    expect(homeRes.status).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain('"logo":"https://security-agency-teal.vercel.app/icon-512.png"');
    expect(homeHtml).not.toContain("data:image");

    // Custom domain portability check
    process.env.SITE_URL = "https://custom.rajforcesecurity.com/";
    const customRes = await app.request("/api/public/page-html?path=/");
    expect(customRes.status).toBe(200);
    const customHtml = await customRes.text();
    expect(customHtml).toContain('"logo":"https://custom.rajforcesecurity.com/icon-512.png"');
    expect(customHtml).not.toContain("data:image");

    // BlogPosting & social meta image safety check when CMS image is a data: URI
    const blogRes = await app.request(
      "/api/public/page-html?path=/blog/how-to-choose-a-professional-security-services-company",
    );
    expect(blogRes.status).toBe(200);
    const blogHtml = await blogRes.text();
    expect(blogHtml).toContain(
      '<meta property="og:image" content="https://custom.rajforcesecurity.com/images/rajforce/01-hero-security-team.webp" />',
    );
    expect(blogHtml).toContain(
      '"image":"https://custom.rajforcesecurity.com/images/rajforce/01-hero-security-team.webp"',
    );
    expect(blogHtml).not.toContain("data:image");
  });
});
