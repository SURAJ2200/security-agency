import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ prepare: vi.fn(), requireClientPerm: vi.fn() }));
vi.mock("../../db/index.js", () => ({ db: { prepare: mocks.prepare }, id: vi.fn() }));
vi.mock("../../middleware/client-scope.js", () => ({
  requireClientPerm: () => async (c: any, next: () => Promise<void>) => {
    c.set("clientCtx", {
      clientId: "client_a", isProspect: false, role: "client_org_admin",
      isAdminPreview: false, allowedSiteIds: null, delegatedPermissions: [],
    });
    await next();
  },
}));
vi.mock("../../services/audit.js", () => ({ auditExtended: vi.fn() }));

import { clientBillingDocumentRoutes } from "../client/billing-documents.js";

describe("client documents tenant scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prepare.mockImplementation((sql: string) => ({
      all: vi.fn(async (..._params: unknown[]) => []),
      get: vi.fn(async () => undefined),
      run: vi.fn(async () => ({ changes: 1 })),
    }));
  });

  it("restricts agency compliance documents to the authenticated organization", async () => {
    const app = new Hono();
    app.use("*", async (c, next) => {
      c.set("user", {
        id: "client_user_a", role: "client_org_admin", organization_id: "org_a",
        branch_id: null, client_id: "client_a", is_active: 1,
      } as any);
      await next();
    });
    app.route("/client", clientBillingDocumentRoutes);

    const response = await app.request("/client/documents");
    expect(response.status).toBe(200);
    const call = mocks.prepare.mock.calls.find(([sql]) => String(sql).includes("FROM compliance_records"));
    expect(call?.[0]).toContain("WHERE organization_id = ?");
    expect(mocks.prepare.mock.results[mocks.prepare.mock.calls.indexOf(call!)].value.all)
      .toHaveBeenCalledWith("org_a");
  });
});
