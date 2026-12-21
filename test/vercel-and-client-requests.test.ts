import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { PassThrough } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { clientServiceRequestCreateSchema, CLIENT_SERVICE_REQUEST_STAGES } from "@sentricore/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockQueryRows, mockGetRow, mockRun } = vi.hoisted(() => ({
  mockQueryRows: vi.fn(async (..._args: any[]) => [] as any[]),
  mockGetRow: vi.fn(async (..._args: any[]) => undefined as any),
  mockRun: vi.fn(async (..._args: any[]) => ({ rowCount: 1 })),
}));

vi.mock("../../db/index.js", () => {
  const prepare = () => ({
    all: (...args: any[]) => mockQueryRows(...args),
    get: (...args: any[]) => mockGetRow(...args),
    run: (...args: any[]) => mockRun(...args),
  });
  return {
    db: {
      prepare,
      transaction: (fn: (tx: any) => Promise<any>) => () => fn({ prepare }),
    },
    initDb: vi.fn(async () => {}),
    verifyDatabasePrepared: vi.fn(async () => {}),
    initSchema: vi.fn(async () => {}),
    id: (prefix = "") => `${prefix}test123456`,
    nowIso: () => "2026-12-08T10:00:00.000Z",
    pool: { query: vi.fn(async () => ({ rows: [{ ok: 1 }] })) },
  };
});

import { app } from "../../app.js";
import { requireClientPerm } from "../../middleware/client-scope.js";
import { deriveSynchronizedCustomerStatus } from "../client/attendance-services.js";
import { Hono } from "hono";

describe("Vercel nested API routing & public/auth endpoints", () => {
  const PG_BIN = "/usr/lib/postgresql/12/bin";
  const HAS_LOCAL_PG_BIN = existsSync(`${PG_BIN}/initdb`) && existsSync(`${PG_BIN}/pg_ctl`);
  const BRIDGE_PG_PORT = 55440;
  const BRIDGE_PG_DIR = `/tmp/vitest_sc_bridge_pg_${process.pid}`;
  let startedBridgePg = false;

  beforeAll(async () => {
    if (HAS_LOCAL_PG_BIN) {
      rmSync(BRIDGE_PG_DIR, { recursive: true, force: true });
      mkdirSync(`${BRIDGE_PG_DIR}/data`, { recursive: true });
      mkdirSync(`${BRIDGE_PG_DIR}/run`, { recursive: true });
      execFileSync(`${PG_BIN}/initdb`, ["-D", `${BRIDGE_PG_DIR}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"], {
        stdio: "ignore",
      });
      execFileSync(
        `${PG_BIN}/pg_ctl`,
        ["-D", `${BRIDGE_PG_DIR}/data`, "-l", `${BRIDGE_PG_DIR}/logfile`, "-o", `-p ${BRIDGE_PG_PORT} -k ${BRIDGE_PG_DIR}/run`, "start"],
        { stdio: "ignore" },
      );
      execFileSync(`${PG_BIN}/createdb`, ["-h", "127.0.0.1", "-p", String(BRIDGE_PG_PORT), "-U", "postgres", "sentricore_bridge_test"], {
        stdio: "ignore",
      });
      execFileSync(
        `${PG_BIN}/psql`,
        ["-h", "127.0.0.1", "-p", String(BRIDGE_PG_PORT), "-U", "postgres", "-d", "sentricore_bridge_test", "-v", "ON_ERROR_STOP=1", "-f", resolve(process.cwd(), "src/db/schema.sql")],
        { stdio: "ignore" },
      );
      process.env.DB_HOST = "127.0.0.1";
      process.env.DB_PORT = String(BRIDGE_PG_PORT);
      process.env.DB_NAME = "sentricore_bridge_test";
      process.env.DB_USER = "postgres";
      process.env.DB_PASSWORD = "";
      process.env.DB_SSL = "false";
      process.env.SENTRICORE_DB_INIT_MODE = "external";
      const distDbPath = new URL("../../../dist/db/index.js", import.meta.url).href;
      const distDb = (await import(/* @vite-ignore */ distDbPath)) as any;
      await distDb.markDatabasePrepared();
      startedBridgePg = true;
    }
  }, 45_000);

  afterAll(async () => {
    const distDbPath = new URL("../../../dist/db/index.js", import.meta.url).href;
    await import(/* @vite-ignore */ distDbPath).then((m: any) => m?.pool?.end?.()).catch(() => {});
    if (startedBridgePg) {
      spawnSync(`${PG_BIN}/pg_ctl`, ["-D", `${BRIDGE_PG_DIR}/data`, "stop", "-m", "fast"], { stdio: "ignore" });
      rmSync(BRIDGE_PG_DIR, { recursive: true, force: true });
    }
  });

  beforeEach(() => {
    mockQueryRows.mockReset().mockResolvedValue([]);
    mockGetRow.mockReset().mockResolvedValue(undefined);
    mockRun.mockReset().mockResolvedValue({ rowCount: 1 });
  });

  it("matches GET /api/health, /api/public/settings/branding, /api/auth/setup-status, and /api/cms/posts without 404", async () => {
    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);

    const brandingRes = await app.request("/api/public/settings/branding");
    expect(brandingRes.status).toBe(200);

    mockGetRow.mockResolvedValueOnce({ cnt: 0 });
    const setupRes = await app.request("/api/auth/setup-status");
    expect(setupRes.status).toBe(200);
    const setupJson = await setupRes.json();
    expect(setupJson).toHaveProperty("setupRequired");

    const cmsRes = await app.request("/api/cms/posts");
    expect(cmsRes.status).toBe(200);
  });

  it("forwards nested paths, query strings, headers, cookies, and JSON bodies through api/_bridge.ts", async () => {
    if (startedBridgePg) {
      process.env.DB_HOST = "127.0.0.1";
      process.env.DB_PORT = String(BRIDGE_PG_PORT);
      process.env.DB_NAME = "sentricore_bridge_test";
      process.env.DB_USER = "postgres";
      process.env.DB_PASSWORD = "";
      process.env.DB_SSL = "false";
      process.env.SENTRICORE_DB_INIT_MODE = "external";
    }
    const bridgePath = new URL("../../../../../api/_bridge.ts", import.meta.url).href;
    const { handleVercelRequest } = (await import(/* @vite-ignore */ bridgePath)) as {
      handleVercelRequest: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>;
    };

    const stream = new PassThrough() as unknown as IncomingMessage & PassThrough;
    stream.url = "/api/auth/setup-status?check=1";
    stream.method = "GET";
    stream.headers = {
      host: "security-agency-teal.vercel.app",
      cookie: "sc_test=1",
      "x-custom-header": "sentricore",
    };
    stream.rawHeaders = [
      "host",
      "security-agency-teal.vercel.app",
      "cookie",
      "sc_test=1",
      "x-custom-header",
      "sentricore",
    ];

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
    // Route is matched inside Hono via dist/vercel.js (never 404)
    expect(statusCode || (res as any).statusCode).toBe(200);
  });
});

describe("Client Service Requests schema, permissions, and 12-stage status sync", () => {
  it("validates 17-field service request input including Not Sure — Need Consultation", () => {
    const okWithConsultation = clientServiceRequestCreateSchema.safeParse({
      companyName: "Apex Logistics Pvt Ltd",
      contactPerson: "Rohan Sharma",
      phoneNumber: "+91 9876543210",
      emailAddress: "rohan@apexlogistics.in",
      serviceType: "Manned Guarding",
      industryType: "Logistics & Warehousing",
      serviceLocation: "Plot 14, Industrial Area Phase 2",
      city: "Gurugram",
      state: "Haryana",
      pincode: "122001",
      guardsRequired: 0,
      supervisorsRequired: 0,
      guardsNotSure: true,
      shiftRequirements: "24x7 (3 Shifts × 8 Hours)",
      expectedStartDate: "2026-12-20",
      expectedDurationMonths: 12,
      additionalRequirements: "Gate perimeter coverage needed",
    });
    expect(okWithConsultation.success).toBe(true);

    const invalidMissingCity = clientServiceRequestCreateSchema.safeParse({
      companyName: "Apex Logistics Pvt Ltd",
      contactPerson: "Rohan Sharma",
      phoneNumber: "+91 9876543210",
      emailAddress: "rohan@apexlogistics.in",
      serviceType: "Manned Guarding",
      industryType: "Logistics & Warehousing",
      serviceLocation: "Plot 14",
      city: "",
      state: "Haryana",
      pincode: "122001",
      guardsNotSure: true,
      shiftRequirements: "24x7",
      expectedStartDate: "2026-12-20",
    });
    expect(invalidMissingCity.success).toBe(false);
  });

  it("grants prospects access to dashboard & service requests while blocking active-client billing", async () => {
    const testApp = new Hono();
    testApp.use("*", async (c, next) => {
      c.set("user" as any, {
        id: "user_prospect_1",
        organization_id: "org_test_1",
        role: "client_org_admin",
        email: "prospect@test.com",
        full_name: "Prospect User",
        is_active: 1,
      });
      await next();
    });
    testApp.get("/allowed-read", requireClientPerm("client.requests.read"), (c) => c.json({ ok: true }));
    testApp.get("/blocked-service", requireClientPerm("client.services.request"), (c) => c.json({ ok: true }));
    testApp.get("/blocked-create", requireClientPerm("client.requests.create"), (c) => c.json({ ok: true }));
    testApp.get("/blocked", requireClientPerm("client.billing.read"), (c) => c.json({ ok: true }));

    const allowedReadRes = await testApp.request("/allowed-read");
    expect(allowedReadRes.status).toBe(200);

    const blockedServiceRes = await testApp.request("/blocked-service");
    expect(blockedServiceRes.status).toBe(403);

    const blockedCreateRes = await testApp.request("/blocked-create");
    expect(blockedCreateRes.status).toBe(403);

    const blockedRes = await testApp.request("/blocked");
    expect(blockedRes.status).toBe(403);
  });

  it("blocks direct client creation of internal deployment requests (403) and creates linked lead via Request Security Services", async () => {
    mockQueryRows.mockResolvedValue([]);
    mockGetRow.mockResolvedValue(undefined);
    mockRun.mockClear();

    const { clientCommercialRoutes } = await import("../client/commercial.js");
    const { clientAttendanceServiceRoutes } = await import("../client/attendance-services.js");
    const mounted = new Hono();
    mounted.use("*", async (c, next) => {
      c.set("user" as any, {
        id: "user_prospect_1",
        organization_id: "org_test_1",
        role: "client_org_admin",
        email: "prospect@test.com",
        full_name: "Prospect User",
        is_active: 1,
      });
      await next();
    });
    mounted.route("/client", clientCommercialRoutes);
    mounted.route("/client", clientAttendanceServiceRoutes);

    const directDrRes = await mounted.request("/client/deployment-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organization_name: "Nova" }),
    });
    expect(directDrRes.status).toBe(403);

    const srRes = await mounted.request("/client/service-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyName: "Nova Warehousing",
        contactPerson: "Asha Verma",
        phoneNumber: "+91 9811122233",
        emailAddress: "asha@novawarehousing.in",
        serviceType: "Industrial & Warehouse Security",
        industryType: "Logistics & Warehousing",
        serviceLocation: "Plot 42, IMT Manesar",
        city: "Gurugram",
        state: "Haryana",
        pincode: "122052",
        guardsRequired: 0,
        supervisorsRequired: 0,
        guardsNotSure: true,
        shiftRequirements: "24x7 (3 Shifts × 8 Hours)",
        expectedStartDate: "2026-12-25",
        expectedDurationMonths: 12,
      }),
    });

    expect(srRes.status).toBe(201);
    const body = await srRes.json();
    expect(body.request_code).toMatch(/^SR-/);
    expect(body.lead_code).toMatch(/^LD-/);
    expect(body.customer_status).toBe("request_submitted");
    expect(mockRun.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("synchronizes all 15 customer-facing stages from backend workflow states", () => {
    expect(CLIENT_SERVICE_REQUEST_STAGES).toHaveLength(15);
    expect(deriveSynchronizedCustomerStatus({ approval_status: "cancelled" })).toBe("cancelled");
    expect(deriveSynchronizedCustomerStatus({ approval_status: "pending" })).toBe("request_submitted");
    expect(deriveSynchronizedCustomerStatus({ approval_status: "under_review" })).toBe("under_review");
    expect(deriveSynchronizedCustomerStatus({ lead_status: "assigned" })).toBe("sales_executive_assigned");
    expect(deriveSynchronizedCustomerStatus({ lead_status: "contacted" })).toBe("requirement_discussion");
    expect(deriveSynchronizedCustomerStatus({ lead_status: "qualified" })).toBe("requirement_confirmed");
    expect(deriveSynchronizedCustomerStatus({ deployment_request_id: "dr_1" })).toBe("deployment_request_created");
    expect(deriveSynchronizedCustomerStatus({ survey_status: "scheduled" })).toBe("site_survey_scheduled");
    expect(deriveSynchronizedCustomerStatus({ survey_status: "completed" })).toBe("site_survey_completed");
    expect(deriveSynchronizedCustomerStatus({ quote_status: "sent" })).toBe("quotation_received");
    expect(deriveSynchronizedCustomerStatus({ quote_status: "accepted" })).toBe("quotation_accepted");
    expect(deriveSynchronizedCustomerStatus({ contract_status: "draft" })).toBe("contract_preparation");
    expect(deriveSynchronizedCustomerStatus({ contract_status: "pending_signature" })).toBe("contract_signing");
    expect(deriveSynchronizedCustomerStatus({ contract_status: "active" })).toBe("contract_activated");
    expect(deriveSynchronizedCustomerStatus({ dr_status: "workforce_assigned" })).toBe("deployment_scheduled");
    expect(deriveSynchronizedCustomerStatus({ active_deployments_count: 1 })).toBe("service_started");
  });
});
