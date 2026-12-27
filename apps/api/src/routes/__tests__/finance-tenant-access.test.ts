import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({
  prepare: vi.fn(),
  transaction: vi.fn((fn: () => Promise<unknown>) => async () => fn()),
}));
vi.mock("../../db/index.js", () => ({
  db: dbMock,
  id: (prefix = "id_") => `${prefix}generated`,
  nowIso: () => "2026-12-24T00:00:00.000Z",
}));
vi.mock("../../services/audit.js", () => ({ auditExtended: vi.fn(), audit: vi.fn() }));
vi.mock("../../services/notifications.js", () => ({ notify: vi.fn() }));

import { financeAdminRoutes } from "../finance-admin.js";
import { resolveInvoiceRowScope } from "../../services/finance-access.js";

const orgAccess = {
  userId: "admin_a", isSuperAdmin: false, roles: ["finance_manager"],
  portalAccess: "admin", branchId: null, departmentId: null, employeeId: null,
  adminPermissions: { finance: ["view", "approve", "create"] },
  employeeModules: {}, dashboardWidgets: [],
} as any;
const branchAccess = { ...orgAccess, userId: "branch_a", roles: ["branch_admin"], branchId: "branch_a" };
const user = (overrides: Record<string, unknown> = {}) => ({
  id: "admin_a", role: "finance_manager", organization_id: "org_a", branch_id: null,
  client_id: null, is_active: 1, ...overrides,
}) as any;

function routeApp(identity = user(), access = orgAccess) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("user", identity);
    c.set("access", access);
    await next();
  });
  app.route("/finance", financeAdminRoutes);
  return app;
}

describe("finance tenant authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.prepare.mockImplementation((sql: string) => ({
      get: vi.fn(async (...args: unknown[]) => {
        if (sql.includes("SELECT code, scope, permissions_json FROM roles")) {
          const role = String(args[0]);
          return { code: role, scope: role === "branch_admin" ? "branch" : "organization", permissions_json: "{}" };
        }
        if (sql.includes("FROM invoices inv") && sql.includes("FOR UPDATE")) {
          if (args[0] === "foreign_invoice") return undefined;
          return { id: "invoice_a", amount: 100, gst_amount: 18, paid_amount: 0, credited_amount: 0 };
        }
        if (sql.includes("FROM invoices inv") && sql.includes("inv.id = ?")) {
          if (args[0] === "foreign_invoice") return undefined;
          return { id: "invoice_a", client_id: "client_a" };
        }
        return { invoiced: 100, received: 20, creditNotes: 0, payrollCost: 1, expenses: 1 };
      }),
      all: vi.fn(async (..._args: unknown[]) => []),
      run: vi.fn(async () => ({ changes: 1 })),
    }));
  });

  it("scopes invoice and payment lists to the authenticated organization", async () => {
    const app = routeApp();
    expect((await app.request("/finance/invoices")).status).toBe(200);
    expect((await app.request("/finance/payments")).status).toBe(200);
    const invoiceSql = dbMock.prepare.mock.calls.find(([sql]) => String(sql).includes("SELECT inv.*"))?.[0] as string;
    const paymentSql = dbMock.prepare.mock.calls.find(([sql]) => String(sql).includes("SELECT p.*"))?.[0] as string;
    expect(invoiceSql).toContain("cl.organization_id = ?");
    expect(paymentSql).toContain("cl.organization_id = ?");
  });

  it("adds branch predicates for branch scoped finance users", async () => {
    const app = routeApp(user({ id: "branch_a", role: "branch_admin", branch_id: "branch_a" }), branchAccess);
    expect((await app.request("/finance/invoices")).status).toBe(200);
    expect(dbMock.prepare.mock.calls.some(([sql]) => String(sql).includes("cl.branch_id = ?"))).toBe(true);
  });

  it("requires resolved client membership and binds client and organization scope", async () => {
    const clientUser = user({ id: "client_user", role: "client_org_admin", organization_id: "org_a", client_id: "client_a" });
    const own = await resolveInvoiceRowScope(clientUser, undefined, {
      clientId: "client_a", isProspect: false, role: "client_org_admin", isAdminPreview: false,
      allowedSiteIds: null, delegatedPermissions: [],
    });
    expect(own?.params).toEqual(["client_a", "org_a"]);
    const secondaryMembership = await resolveInvoiceRowScope(clientUser, undefined, {
      clientId: "client_b", isProspect: false, role: "client_org_admin", isAdminPreview: false,
      allowedSiteIds: null, delegatedPermissions: [],
    });
    expect(secondaryMembership?.params).toEqual(["client_b", "org_a"]);
    expect(await resolveInvoiceRowScope(clientUser, undefined)).toBeNull();
  });

  it("rejects authenticated users without finance RBAC", async () => {
    const deniedAccess = { ...orgAccess, roles: ["workforce_employee"], adminPermissions: {} };
    const response = await routeApp(user({ role: "workforce_employee" }), deniedAccess).request("/finance/invoices");
    expect(response.status).toBe(403);
    expect(dbMock.prepare).not.toHaveBeenCalled();
  });

  it("scopes overview totals to the authorized organization", async () => {
    expect((await routeApp().request("/finance/overview")).status).toBe(200);
    const call = dbMock.prepare.mock.calls.find(([sql]) => String(sql).includes("SUM(inv.amount"));
    const sql = String(call?.[0]);
    expect(sql.match(/cl\.organization_id = \?/g)).toHaveLength(3);
    const callIndex = call ? dbMock.prepare.mock.calls.indexOf(call) : -1;
    expect(dbMock.prepare.mock.results[callIndex].value.get).toHaveBeenCalledWith(
      "org_a", "org_a", "org_a", "org_a", null, null, "org_a", null, null,
    );
  });

  it("includes tenant scope in allocation and credit note invoice lookups", async () => {
    const app = routeApp();
    expect((await app.request("/finance/payments/allocate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ invoiceId: "invoice_a", amount: 50 }),
    })).status).toBe(201);
    expect((await app.request("/finance/credit-notes", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ invoiceId: "invoice_a", amount: 10, reason: "Adjustment" }),
    })).status).toBe(201);
    for (const [sql] of dbMock.prepare.mock.calls) {
      if (String(sql).includes("inv.id = ?")) expect(String(sql)).toContain("cl.organization_id = ?");
    }
  });

  it("returns not found for cross-tenant direct invoice IDs and writes nothing", async () => {
    const app = routeApp();
    const allocation = await app.request("/finance/payments/allocate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ invoiceId: "foreign_invoice", amount: 10 }),
    });
    expect(allocation.status).toBe(404);
    const creditNote = await app.request("/finance/credit-notes", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ invoiceId: "foreign_invoice", amount: 10, reason: "Cross tenant" }),
    });
    expect(creditNote.status).toBe(404);
    expect(dbMock.prepare.mock.calls.some(([sql]) => String(sql).startsWith("INSERT INTO payments"))).toBe(false);
    expect(dbMock.prepare.mock.calls.some(([sql]) => String(sql).startsWith("INSERT INTO credit_notes"))).toBe(false);
  });
});
