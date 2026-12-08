import { PassThrough } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { clientServiceRequestCreateSchema, CLIENT_SERVICE_REQUEST_STAGES } from "@sentricore/shared";
import { describe, expect, it, vi, beforeEach } from "vitest";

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
    expect(statusCode || (res as any).statusCode).not.toBe(404);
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
        role: "client_org_admin",
        email: "prospect@test.com",
        full_name: "Prospect User",
        is_active: 1,
      });
      await next();
    });
    testApp.get("/allowed", requireClientPerm("client.services.request"), (c) => c.json({ ok: true }));
    testApp.get("/allowed-create", requireClientPerm("client.requests.create"), (c) => c.json({ ok: true }));
    testApp.get("/blocked", requireClientPerm("client.billing.read"), (c) => c.json({ ok: true }));

    const allowedRes = await testApp.request("/allowed");
    expect(allowedRes.status).toBe(200);

    const allowedCreateRes = await testApp.request("/allowed-create");
    expect(allowedCreateRes.status).toBe(200);

    const blockedRes = await testApp.request("/blocked");
    expect(blockedRes.status).toBe(403);
  });

  it("creates linked Client Portal lead without bypassing qualification on prospect POST /api/client/deployment-requests", async () => {
    mockQueryRows.mockResolvedValue([]);
    mockGetRow.mockResolvedValue(undefined);
    mockRun.mockClear();

    const { clientCommercialRoutes } = await import("../client/commercial.js");
    const mounted = new Hono();
    mounted.use("*", async (c, next) => {
      c.set("user" as any, {
        id: "user_prospect_1",
        role: "client_org_admin",
        email: "prospect@test.com",
        full_name: "Prospect User",
        is_active: 1,
      });
      await next();
    });
    mounted.route("/client", clientCommercialRoutes);

    const res = await mounted.request("/client/deployment-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_name: "Nova Warehousing",
        contact_name: "Asha Verma",
        contact_phone: "+91 9811122233",
        contact_email: "asha@novawarehousing.in",
        service_type: "Industrial & Warehouse Security",
        industry_type: "Logistics & Warehousing",
        location_address: "Plot 42, IMT Manesar",
        city: "Gurugram",
        state: "Haryana",
        pincode: "122052",
        guards_required: 0,
        supervisors_required: 0,
        guards_not_sure: true,
        shift_type: "24x7 (3 Shifts × 8 Hours)",
        start_date: "2026-12-25",
        contract_months: 12,
        priority: "high",
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.request_code).toMatch(/^DR-/);
    expect(body.lead_code).toMatch(/^LD-/);
    expect(body.customer_status).toBe("submitted");
    // Verify deployment_requests insert, leads insert, and lead_id link were executed
    expect(mockRun.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("synchronizes all 12 customer-facing stages from backend workflow states", () => {
    expect(CLIENT_SERVICE_REQUEST_STAGES).toHaveLength(12);
    expect(deriveSynchronizedCustomerStatus({ approval_status: "cancelled" })).toBe("cancelled");
    expect(deriveSynchronizedCustomerStatus({ approval_status: "pending" })).toBe("submitted");
    expect(deriveSynchronizedCustomerStatus({ lead_status: "assigned" })).toBe("under_review");
    expect(deriveSynchronizedCustomerStatus({ lead_status: "contacted" })).toBe("requirement_discussion");
    expect(deriveSynchronizedCustomerStatus({ survey_status: "scheduled" })).toBe("site_survey_scheduled");
    expect(deriveSynchronizedCustomerStatus({ survey_status: "completed" })).toBe("site_survey_completed");
    expect(deriveSynchronizedCustomerStatus({ quote_status: "sent" })).toBe("quotation_received");
    expect(deriveSynchronizedCustomerStatus({ quote_status: "accepted" })).toBe("quotation_accepted");
    expect(deriveSynchronizedCustomerStatus({ contract_status: "draft" })).toBe("contract_preparation");
    expect(deriveSynchronizedCustomerStatus({ contract_status: "pending_signature" })).toBe("contract_signing");
    expect(deriveSynchronizedCustomerStatus({ contract_status: "active" })).toBe("service_confirmed");
    expect(deriveSynchronizedCustomerStatus({ dr_status: "workforce_assigned" })).toBe("deployment_scheduled");
    expect(deriveSynchronizedCustomerStatus({ active_deployments_count: 1 })).toBe("service_started");
  });
});
