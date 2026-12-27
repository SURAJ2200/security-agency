import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requirePermission, requireRoles } from "../middleware/auth.js";
import { requireClientPerm } from "../middleware/client-scope.js";
import { resolveInvoiceRowScope } from "../services/finance-access.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notifications.js";
import { financeAdminRoutes } from "./finance-admin.js";

export const financeRoutes = new Hono();
financeRoutes.route("/admin", financeAdminRoutes);

financeRoutes.post(
  "/invoices",
  requireAuth,
  requireRoles("finance_manager", "super_admin", "sales_manager"),
  async (c) => {
    const body = await c.req.json();
    const user = c.get("user");
    const targetClient = await db.prepare(
      `SELECT id, data_scope FROM clients WHERE id = ? AND organization_id = ?`,
    ).get(body.clientId, user.organization_id) as { id: string; data_scope?: string } | undefined;
    if (!targetClient) return c.json({ error: "Client not found" }, 404);
    const invoiceId = id("invc_");
    const code = `INV-${id("").slice(0, 6).toUpperCase()}`;
    const gst = Math.round((body.amount || 0) * 0.18);
    const dataScope = targetClient.data_scope === "test" ? "test" : "production";
    await db.prepare(
      `INSERT INTO invoices (id, client_id, invoice_code, amount, gst_amount, status, due_date, period_month, data_scope, created_at)
       VALUES (?, ?, ?, ?, ?, 'issued', ?, ?, ?, ?)`,
    ).run(
      invoiceId,
      body.clientId,
      code,
      body.amount,
      gst,
      body.dueDate,
      body.periodMonth || null,
      dataScope,
      nowIso(),
    );
    const clients = await db
      .prepare(`SELECT id FROM users WHERE client_id = ?`)
      .all(body.clientId) as Array<{ id: string }>;
    for (const u of clients) {
      await notify({
        userId: u.id,
        title: "Invoice generated",
        body: `${code} for INR ${body.amount + gst}`,
        category: "invoice",
        meta: { invoiceId },
      });
    }
    await audit(c.get("user").id, "create", "invoice", invoiceId);
    return c.json({ id: invoiceId, invoiceCode: code, gstAmount: gst }, 201);
  },
);

financeRoutes.get(
  "/invoices",
  requireAuth,
  async (c) => {
    const user = c.get("user");
    let clientCtx;
    if (user.role === "client_org_admin" || user.role === "client_site_manager") {
      const result = await requireClientPerm("client.billing.read")(c, async () => {});
      if (result) return result;
      clientCtx = c.get("clientCtx");
    } else {
      const result = await requirePermission("finance", "view")(c, async () => {});
      if (result) return result;
    }
    const scope = await resolveInvoiceRowScope(user, c.get("access"), clientCtx);
    if (!scope) return c.json({ error: "Forbidden" }, 403);
    const rows = await db.prepare(
      `SELECT inv.* FROM invoices inv JOIN clients cl ON cl.id = inv.client_id
       WHERE ${scope.clause} ORDER BY inv.created_at DESC LIMIT 250`,
    ).all(...scope.params);
    return c.json({ invoices: rows });
  },
);

financeRoutes.post(
  "/payments",
  requireAuth,
  requireRoles("finance_manager", "super_admin"),
  async (c) => {
    const body = await c.req.json();
    const user = c.get("user");
    const scope = await resolveInvoiceRowScope(user, c.get("access"));
    if (!scope) return c.json({ error: "Forbidden" }, 403);
    const paymentId = id("paym_");
    const updated = await db.transaction(async () => {
      const invoice = await db.prepare(
        `SELECT inv.id FROM invoices inv JOIN clients cl ON cl.id = inv.client_id
         WHERE inv.id = ? AND ${scope.clause} FOR UPDATE`,
      ).get(body.invoiceId, ...scope.params);
      if (!invoice) return false;
      await db.prepare(
        `INSERT INTO payments (id, invoice_id, amount, paid_at, method, reference)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(paymentId, body.invoiceId, body.amount, body.paidAt || nowIso(), body.method || "bank_transfer", body.reference || null);
      await db.prepare(`UPDATE invoices SET status = 'paid' WHERE id = ?`).run(body.invoiceId);
      return true;
    });
    if (!updated) return c.json({ error: "Invoice not found" }, 404);
    await audit(user.id, "payment", "invoice", body.invoiceId);
    return c.json({ id: paymentId }, 201);
  },
);

financeRoutes.get(
  "/summary",
  requireAuth,
  requireRoles("finance_manager", "super_admin", "operations_manager"),
  async (c) => {
    const scope = await resolveInvoiceRowScope(c.get("user"), c.get("access"));
    if (!scope) return c.json({ error: "Forbidden" }, 403);
    const outstanding = await db
      .prepare(
        `SELECT COALESCE(SUM(inv.amount + inv.gst_amount),0) as c FROM invoices inv JOIN clients cl ON cl.id = inv.client_id WHERE ${scope.clause} AND inv.status != 'paid' AND COALESCE(inv.data_scope, 'production') = 'production'`,
      )
      .get(...scope.params) as { c: number };
    const monthly = await db
      .prepare(
        `SELECT COALESCE(SUM(inv.amount + inv.gst_amount),0) as c FROM invoices inv JOIN clients cl ON cl.id = inv.client_id
         WHERE ${scope.clause} AND COALESCE(inv.data_scope, 'production') = 'production'
           AND substr(inv.created_at, 1, 7) = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM')`,
      )
      .get(...scope.params) as { c: number };
    const renewals = await db
      .prepare(
        `SELECT COUNT(*) as c FROM contracts ct JOIN clients cl ON cl.id = ct.client_id
         WHERE ${scope.clause.replaceAll("inv.", "ct.")} AND ct.end_date <= date('now', '+60 days') AND ct.status = 'approved'`,
      )
      .get(...scope.params) as { c: number };
    return c.json({
      outstandingInvoices: outstanding.c,
      monthlyRevenue: monthly.c,
      upcomingRenewals: renewals.c,
    });
  },
);
