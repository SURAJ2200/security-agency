import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockQueryRows, mockGetRow, mockRun, sessionUser, maintenanceRow } = vi.hoisted(() => ({
  mockQueryRows: vi.fn(async (_sql?: string, ..._args: any[]) => [] as any[]),
  mockGetRow: vi.fn(async (_sql?: string, ..._args: any[]) => undefined as any),
  mockRun: vi.fn(async (_sql?: string, ..._args: any[]) => ({ rowCount: 1, rows: [] as any[] })),
  sessionUser: { current: null as any },
  maintenanceRow: { current: null as null | { value: string } },
}));

vi.mock("../../db/index.js", () => {
  const prepare = (sql: string) => ({
    all: (...args: any[]) => mockQueryRows(sql, ...args),
    get: (...args: any[]) => mockGetRow(sql, ...args),
    run: (...args: any[]) => mockRun(sql, ...args),
  });
  return {
    db: {
      prepare,
      transaction: (fn: (tx: any) => Promise<any>) => () => fn({ prepare }),
    },
    initSchema: vi.fn(async () => {}),
    verifyDatabasePrepared: vi.fn(async () => {}),
    id: (prefix = "") => `${prefix}maint123`,
    nowIso: () => "2026-12-13T00:00:00.000Z",
    pool: { query: vi.fn(async () => ({ rows: [{ ok: 1, c: 1 }] })) },
    hashToken: (token: string) => `hashed-${token}`,
    hashPassword: (pw: string) => `salt:${pw}`,
    verifyPassword: () => true,
  };
});

import { app } from "../../app.js";
import { invalidateMaintenanceCache } from "../../services/maintenance.js";

const SUPER_ADMIN = {
  id: "usr_super",
  email: "super@demo.local",
  full_name: "Super Admin",
  phone: null,
  role: "super_admin",
  organization_id: "org_1",
  branch_id: null,
  client_id: null,
  employee_id: null,
  locale: "en",
  mfa_enabled: 0,
  is_active: 1,
  portal_access: "admin",
  email_verified: 1,
};

const ENABLED_SETTINGS = {
  enabled: true,
  title: "Scheduled maintenance",
  message: "We are upgrading our security systems. Please try again shortly.",
  restoreAt: null,
};

describe("Maintenance Mode", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    mockQueryRows.mockReset().mockResolvedValue([]);
    mockRun.mockReset().mockImplementation(async (...args: any[]) => {
      if (args.includes("maintenance.config")) {
        maintenanceRow.current = { value: String(args[1]) };
      }
      return { rowCount: 1, rows: [] };
    });
    sessionUser.current = null;
    maintenanceRow.current = null;
    mockGetRow.mockReset().mockImplementation(async (sql?: string, ...args: any[]) => {
      if (sql?.includes("FROM sessions")) return sessionUser.current ?? undefined;
      if (args.includes("maintenance.config")) return maintenanceRow.current ?? undefined;
      return undefined;
    });
    process.env = { ...originalEnv };
    delete process.env.SENTRICORE_MAINTENANCE_MODE;
    process.env.SENTRICORE_DB_INIT_MODE = "external";
    process.env.NODE_ENV = "test";
    invalidateMaintenanceCache();
  });

  it("defaults to disabled and serves normal public pages", async () => {
    const statusRes = await app.request("/api/public/maintenance");
    expect(statusRes.status).toBe(200);
    const statusBody = await statusRes.json();
    expect(statusBody.maintenance.enabled).toBe(false);

    const homeRes = await app.request("/api/public/page-html?path=/");
    expect(homeRes.status).toBe(200);
  });

  it("returns HTTP 503 + Retry-After for public pages when env-forced on", async () => {
    process.env.SENTRICORE_MAINTENANCE_MODE = "on";

    const homeRes = await app.request("/api/public/page-html?path=/");
    expect(homeRes.status).toBe(503);
    expect(homeRes.headers.get("retry-after")).toBeTruthy();
    expect(homeRes.headers.get("cache-control")).toContain("no-store");
    const html = await homeRes.text();
    expect(html).toContain("right back");
    expect(html).toContain("scheduled maintenance");
    // No permanent noindex on the 503 (Google re-checks after Retry-After).
    expect(html).not.toContain('content="noindex');

    const unknownRes = await app.request("/api/public/page-html?path=/no-such-page");
    expect(unknownRes.status).toBe(503);
  });

  it("keeps sitemap.xml and robots.txt available while enabled (SEO protection)", async () => {
    process.env.SENTRICORE_MAINTENANCE_MODE = "on";

    const sitemapRes = await app.request("/api/public/sitemap.xml");
    expect(sitemapRes.status).toBe(200);
    const robotsRes = await app.request("/api/public/robots.txt");
    expect(robotsRes.status).toBe(200);
  });

  it("blocks public mutations with 503 MAINTENANCE_MODE when enabled", async () => {
    process.env.SENTRICORE_MAINTENANCE_MODE = "on";

    const res = await app.request("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", email: "t@example.com", phone: "9999999999", message: "hello there" }),
    });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBeTruthy();
    const body = await res.json();
    expect(body.code).toBe("MAINTENANCE_MODE");
    expect(body.maintenance.enabled).toBe(true);
  });

  it("serves enabled settings from DB row on the public endpoint", async () => {
    maintenanceRow.current = { value: JSON.stringify(ENABLED_SETTINGS) };
    invalidateMaintenanceCache();

    const res = await app.request("/api/public/maintenance");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.maintenance.enabled).toBe(true);
    expect(body.maintenance.title).toBe("Scheduled maintenance");
    expect(body.maintenance.retryAfterSeconds).toBeGreaterThan(0);

    const homeRes = await app.request("/api/public/page-html?path=/");
    expect(homeRes.status).toBe(503);
    expect(await homeRes.text()).toContain("Scheduled maintenance");
  });

  it("allows Super Admins through the gate and lets them save settings", async () => {
    process.env.SENTRICORE_MAINTENANCE_MODE = "on";
    sessionUser.current = SUPER_ADMIN;

    const getRes = await app.request("/api/admin/maintenance", {
      headers: { Authorization: "Bearer super-token" },
    });
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.maintenance.enabled).toBe(true);
    expect(getBody.envForced).toBe(true);

    const putRes = await app.request("/api/admin/maintenance", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: "Bearer super-token" },
      body: JSON.stringify({
        enabled: false,
        title: "Back soon",
        message: "We are doing maintenance work today.",
        restoreAt: null,
      }),
    });
    expect(putRes.status).toBe(200);
    const putBody = await putRes.json();
    expect(putBody.maintenance.enabled).toBe(false);
    expect(maintenanceRow.current).toBeTruthy();
  });

  it("rejects non–Super-Admin admins from managing maintenance settings", async () => {
    sessionUser.current = { ...SUPER_ADMIN, id: "usr_branch", role: "branch_admin", email: "b@demo.local" };

    const res = await app.request("/api/admin/maintenance", {
      headers: { Authorization: "Bearer branch-token" },
    });
    expect(res.status).toBe(403);
  });
});
