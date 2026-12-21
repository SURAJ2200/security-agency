import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAll, mockGet, mockRun } = vi.hoisted(() => ({
  mockAll: vi.fn(async (..._args: any[]) => [] as any[]),
  mockGet: vi.fn(async (..._args: any[]) => undefined as any),
  mockRun: vi.fn(async (..._args: any[]) => ({ rowCount: 1, changes: 1 })),
}));

vi.mock("../../db/index.js", () => {
  const prepare = () => ({
    all: (...args: any[]) => mockAll(...args),
    get: (...args: any[]) => mockGet(...args),
    run: (...args: any[]) => mockRun(...args),
  });
  return {
    db: {
      prepare,
      transaction: (fn: (tx: any) => Promise<any>) => () => fn({ prepare }),
    },
    initDb: vi.fn(async () => {}),
    initSchema: vi.fn(async () => {}),
    verifyDatabasePrepared: vi.fn(async () => {}),
    markDatabasePrepared: vi.fn(),
    id: (prefix = "") => `${prefix}cms123456`,
    nowIso: () => "2026-12-10T12:00:00.000Z",
    pool: { query: vi.fn(async () => ({ rows: [{ ok: 1 }] })) },
  };
});

vi.mock("../../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../middleware/auth.js")>();
  return {
    ...actual,
    requireAuth: async (c: any, next: any) => {
      if (c.get("user")) {
        await next();
        return;
      }
      return actual.requireAuth(c, next);
    },
  };
});

import { app } from "../../app.js";
import { cmsAdminRoutes } from "../cms-comm-admin.js";

describe("Phase 2 CMS public/admin endpoints, permissions & security", () => {
  beforeEach(() => {
    mockAll.mockReset().mockResolvedValue([]);
    mockGet.mockReset().mockResolvedValue(undefined);
    mockRun.mockReset().mockResolvedValue({ rowCount: 1, changes: 1 });
  });

  it("exposes GET /api/public/website without auth and returns published sections only", async () => {
    mockAll.mockImplementation(async () => [
      {
        id: "cms_1",
        section_type: "homepage",
        slug: "hero",
        title: "Protecting people.",
        summary: "Trained personnel.",
        body_json: '{"primaryCtaLabel":"Request a Quote","imageUrl":"/images/rajcommando/03-company-operations.webp"}',
        is_demo: 0,
        display_order: 1,
        published_at: "2026-12-10T10:00:00.000Z",
        updated_at: "2026-12-10T10:00:00.000Z",
      },
    ]);

    const res = await app.request("/api/public/website");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sections.homepage).toHaveLength(1);
    expect(json.sections.homepage[0].data.imageUrl).toBe("/images/rajcommando/05-supervisor-team-briefing.webp");
    expect(json.sections.homepage[0].title).toBe("Protecting people.");
  });

  it("blocks unauthenticated access to /api/cms/admin/items (401)", async () => {
    const res = await app.request("/api/cms/admin/items");
    expect(res.status).toBe(401);
  });

  it("blocks non-admin user from CMS admin write routes (403)", async () => {
    const mounted = new Hono();
    mounted.use("*", async (c, next) => {
      c.set("user" as any, {
        id: "usr_emp_1",
        role: "security_guard",
        is_active: 1,
        organization_id: "org_1",
      });
      await next();
    });
    mounted.route("/cms/admin", cmsAdminRoutes);

    const res = await mounted.request("/cms/admin/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sectionType: "faq", slug: "test", title: "Test" }),
    });
    expect(res.status).toBe(403);
  });

  it("sanitizes XSS payloads on CMS draft creation for authorized admin", async () => {
    const adminMounted = new Hono();
    adminMounted.use("*", async (c, next) => {
      c.set("user" as any, {
        id: "usr_admin_1",
        role: "super_admin",
        is_active: 1,
        organization_id: "org_1",
      });
      await next();
    });
    adminMounted.route("/cms/admin", cmsAdminRoutes);

    const res = await adminMounted.request("/cms/admin/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionType: "faq",
        slug: "xss-test",
        title: "Hello<script>alert(1)</script>",
        summary: 'Click <a href="javascript:alert(2)">here</a>',
      }),
    });
    expect(res.status).toBe(201);
    const insertCallArgs = mockRun.mock.calls[0] as unknown[];
    const serialized = JSON.stringify(insertCallArgs);
    expect(serialized).not.toContain("<script>");
    expect(serialized).not.toContain("javascript:");
  });

  it("rejects invalid/traversal filenames on GET /api/public/media/:filename", async () => {
    const res = await app.request("/api/public/media/malicious.svg");
    expect(res.status).toBe(400);
  });

  it("does not save a local media URL on Vercel when storage is unavailable", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    try {
      const mounted = new Hono();
      mounted.use("*", async (c, next) => {
        c.set("user" as any, { id: "usr_admin_1", role: "super_admin", is_active: 1, organization_id: "org_1" });
        await next();
      });
      mounted.route("/cms/admin", cmsAdminRoutes);
      const body = new FormData();
      body.append("file", new File(["RIFF0000WEBP"], "photo.webp", { type: "image/webp" }));
      const res = await mounted.request("/cms/admin/media/upload", { method: "POST", body });
      expect(res.status).toBe(503);
      expect(mockRun).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rejects non-image uploads on POST /api/cms/admin/media/upload", async () => {
    const adminMounted = new Hono();
    adminMounted.use("*", async (c, next) => {
      c.set("user" as any, {
        id: "usr_admin_1",
        role: "super_admin",
        is_active: 1,
        organization_id: "org_1",
      });
      await next();
    });
    adminMounted.route("/cms/admin", cmsAdminRoutes);

    const fd = new FormData();
    fd.append("file", new File(["<svg onload=alert(1)/>"], "evil.svg", { type: "image/svg+xml" }));
    const res = await adminMounted.request("/cms/admin/media/upload", {
      method: "POST",
      body: fd,
    });
    expect(res.status).toBe(400);
  });
});
