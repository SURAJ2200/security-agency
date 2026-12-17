import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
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
    const invoiceId = id("invc_");
    const code = `INV-${id("").slice(0, 6).toUpperCase()}`;
    const gst = Math.round((body.amount || 0) * 0.18);
    const clRow = (await db.prepare(`SELECT data_scope FROM clients WHERE id = ?`).get(body.clientId)) as { data_scope?: string } | undefined;
    const dataScope = clRow?.data_scope === "test" ? "test" : "production";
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
    const rows = user.client_id
      ? await db.prepare(`SELECT * FROM invoices WHERE client_id = ? ORDER BY created_at DESC`).all(user.client_id)
      : await db.prepare(`SELECT * FROM invoices ORDER BY created_at DESC`).all();
    return c.json({ invoices: rows });
  },
);

financeRoutes.post(
  "/payments",
  requireAuth,
  requireRoles("finance_manager", "super_admin"),
  async (c) => {
    const body = await c.req.json();
    const paymentId = id("paym_");
    await db.prepare(
      `INSERT INTO payments (id, invoice_id, amount, paid_at, method, reference)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      paymentId,
      body.invoiceId,
      body.amount,
      body.paidAt || nowIso(),
      body.method || "bank_transfer",
      body.reference || null,
    );
    await db.prepare(`UPDATE invoices SET status = 'paid' WHERE id = ?`).run(body.invoiceId);
    await audit(c.get("user").id, "payment", "invoice", body.invoiceId);
    return c.json({ id: paymentId }, 201);
  },
);

financeRoutes.get(
  "/summary",
  requireAuth,
  requireRoles("finance_manager", "super_admin", "operations_manager"),
  async (c) => {
    const outstanding = await db
      .prepare(
        `SELECT COALESCE(SUM(amount + gst_amount),0) as c FROM invoices WHERE status != 'paid' AND COALESCE(data_scope, 'production') = 'production'`,
      )
      .get() as { c: number };
    const monthly = await db
      .prepare(
        `SELECT COALESCE(SUM(amount + gst_amount),0) as c FROM invoices
         WHERE COALESCE(data_scope, 'production') = 'production'
           AND substr(created_at, 1, 7) = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM')`,
      )
      .get() as { c: number };
    const renewals = await db
      .prepare(
        `SELECT COUNT(*) as c FROM contracts WHERE end_date <= date('now', '+60 days') AND status = 'approved'`,
      )
      .get() as { c: number };
    return c.json({
      outstandingInvoices: outstanding.c,
      monthlyRevenue: monthly.c,
      upcomingRenewals: renewals.c,
    });
  },
);
