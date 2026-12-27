import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { resolveInvoiceRowScope, invoiceScopeSql } from "../services/finance-access.js";

export const financeAdminRoutes = new Hono();

financeAdminRoutes.use("*", requireAdmin);

financeAdminRoutes.get("/overview", requirePermission("finance", "view"), async (c) => {
  const scope = await resolveInvoiceRowScope(c.get("user"), c.get("access"));
  if (!scope) return c.json({ error: "Forbidden" }, 403);
  const scoped = invoiceScopeSql(scope);
  const branchId = scope.params.length > 1 ? scope.params[1] : null;
  const organizationId = c.get("user").organization_id;
  const totals = await db.prepare(`
  SELECT
    (SELECT COALESCE(SUM(inv.amount + inv.gst_amount), 0) as v
       FROM invoices inv JOIN clients cl ON cl.id = inv.client_id
      WHERE ${scoped.clause} AND COALESCE(inv.data_scope, 'production') = 'production' AND COALESCE(cl.data_scope, 'production') = 'production') AS "invoiced",
    (SELECT COALESCE(SUM(p.amount), 0) as v
       FROM payments p JOIN invoices inv ON inv.id = p.invoice_id JOIN clients cl ON cl.id = inv.client_id
      WHERE ${scoped.clause} AND COALESCE(inv.data_scope, 'production') = 'production' AND COALESCE(cl.data_scope, 'production') = 'production') AS "received",
    (SELECT COALESCE(SUM(cn.total_amount), 0) as v
       FROM credit_notes cn JOIN invoices inv ON inv.id = cn.invoice_id JOIN clients cl ON cl.id = inv.client_id
      WHERE ${scoped.clause} AND COALESCE(inv.data_scope, 'production') = 'production') AS "creditNotes",
    (SELECT COALESCE(SUM(total_amount), 0) as v
       FROM payroll_runs pr WHERE pr.organization_id = ? AND status IN ('approved','payment_pending','partially_paid','paid','closed','finalized')
         AND COALESCE(data_scope, 'production') = 'production'
         AND (CAST(? AS TEXT) IS NULL OR EXISTS (
           SELECT 1 FROM payslips ps JOIN employees e ON e.id = ps.employee_id
           WHERE ps.payroll_run_id = pr.id AND e.branch_id = ?
         ))) AS "payrollCost",
    (SELECT COALESCE(SUM(ex.amount), 0) from expenses ex JOIN branches b ON b.id = ex.branch_id
       WHERE b.organization_id = ? AND (CAST(? AS TEXT) IS NULL OR ex.branch_id = ?)) AS "expenses"
  `).get(
    ...scoped.params, ...scoped.params, ...scoped.params,
    organizationId, branchId, branchId, organizationId, branchId, branchId,
  );
  if (!totals) throw new Error("Finance totals unavailable");
  const invoiced = Number(totals.invoiced ?? 0);
  const received = Number(totals.received ?? 0);
  const creditNotes = Number(totals.creditNotes ?? 0);
  const payrollCost = Number(totals.payrollCost ?? 0);
  const expenses = Number(totals.expenses ?? 0);

  const outstanding = Math.max(0, invoiced - received - creditNotes);

  return c.json({
    overview: {
      totalInvoiced: invoiced,
      paymentsReceived: received,
      creditNotes,
      outstandingBalances: outstanding,
      payrollCosts: payrollCost,
      recordedExpenses: expenses,
    },
    notice: "Operational financial summary — not an audited statutory accounting statement.",
  });
});

financeAdminRoutes.get("/invoices", requirePermission("finance", "view"), async (c) => {
  const scope = await resolveInvoiceRowScope(c.get("user"), c.get("access"));
  if (!scope) return c.json({ error: "Forbidden" }, 403);
  const rows = await db
    .prepare(
      `SELECT inv.*, cl.name as client_name,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = inv.id), 0) as paid_amount,
         COALESCE((SELECT SUM(cn.total_amount) FROM credit_notes cn WHERE cn.invoice_id = inv.id), 0) as credited_amount
       FROM invoices inv JOIN clients cl ON cl.id = inv.client_id
       WHERE ${scope.clause}
       ORDER BY inv.created_at DESC`,
    )
    .all(...scope.params) as Array<any>;

  return c.json({
    invoices: rows.map((inv) => {
      const total = Math.round((inv.amount + inv.gst_amount) * 100) / 100;
      const balance = Math.max(0, Math.round((total - inv.paid_amount - inv.credited_amount) * 100) / 100);
      return { ...inv, total_amount: total, balance_due: balance };
    }),
  });
});

financeAdminRoutes.get("/payments", requirePermission("finance", "view"), async (c) => {
  const scope = await resolveInvoiceRowScope(c.get("user"), c.get("access"));
  if (!scope) return c.json({ error: "Forbidden" }, 403);
  const rows = await db
    .prepare(
      `SELECT p.*, inv.invoice_code, c.name as client_name
       FROM payments p
       JOIN invoices inv ON inv.id = p.invoice_id
       JOIN clients c ON c.id = inv.client_id
       WHERE ${scope.clause}
       ORDER BY p.paid_at DESC`,
    )
    .all(...scope.params);
  return c.json({ payments: rows });
});

financeAdminRoutes.post("/payments/allocate", requirePermission("finance", "approve"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    invoiceId: string;
    amount: number;
    method?: string;
    reference?: string;
  };
  if (!body.invoiceId || !body.amount || body.amount <= 0) {
    return c.json({ error: "invoiceId and positive amount are required" }, 400);
  }
  const scope = await resolveInvoiceRowScope(user, c.get("access"));
  if (!scope) return c.json({ error: "Forbidden" }, 403);
  const paymentId = id("paym_");
  const outcome = await db.transaction(async () => {
    const inv = await db.prepare(
      `SELECT inv.*,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = inv.id), 0) as paid_amount,
         COALESCE((SELECT SUM(cn.total_amount) FROM credit_notes cn WHERE cn.invoice_id = inv.id), 0) as credited_amount
       FROM invoices inv JOIN clients cl ON cl.id = inv.client_id
       WHERE inv.id = ? AND ${scope.clause} FOR UPDATE`,
    ).get(body.invoiceId, ...scope.params) as { id: string; amount: number; gst_amount: number; paid_amount: number; credited_amount: number } | undefined;
    if (!inv) return { error: "not_found" as const };
    const total = inv.amount + inv.gst_amount;
    const remaining = Math.max(0, total - inv.paid_amount - inv.credited_amount);
    if (body.amount > remaining + 0.01) return { error: "over_allocation" as const, remaining };
    const newPaid = inv.paid_amount + body.amount;
    const nextStatus = newPaid + inv.credited_amount >= total - 0.01 ? "paid" : "partially_paid";
    await db.prepare(
      `INSERT INTO payments (id, invoice_id, amount, paid_at, method, reference) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(paymentId, inv.id, body.amount, nowIso(), body.method || "bank_transfer", body.reference || null);
    await db.prepare(
      `INSERT INTO payment_allocations (id, payment_id, invoice_id, allocated_amount) VALUES (?, ?, ?, ?)`,
    ).run(id("pal_"), paymentId, inv.id, body.amount);
    await db.prepare(`UPDATE invoices SET status = ? WHERE id = ?`).run(nextStatus, inv.id);
    return { invoiceId: inv.id, nextStatus };
  })();
  if ("error" in outcome) {
    if (outcome.error === "not_found") return c.json({ error: "Invoice not found" }, 404);
    return c.json({ error: `Over-allocation prevented. Remaining balance is ${outcome.remaining}` }, 400);
  }

  await auditExtended({
    actorUserId: user.id,
    action: "payment_allocated",
    entityType: "invoice",
    entityId: outcome.invoiceId,
    organizationId: user.organization_id,
    newValue: { paymentId, amount: body.amount, nextStatus: outcome.nextStatus },
  });
  return c.json({ id: paymentId, invoiceStatus: outcome.nextStatus }, 201);
});

financeAdminRoutes.get("/credit-notes", requirePermission("finance", "view"), async (c) => {
  const scope = await resolveInvoiceRowScope(c.get("user"), c.get("access"));
  if (!scope) return c.json({ error: "Forbidden" }, 403);
  const rows = await db
    .prepare(
      `SELECT cn.*, inv.invoice_code, c.name as client_name
       FROM credit_notes cn
       JOIN invoices inv ON inv.id = cn.invoice_id
       JOIN clients c ON c.id = cn.client_id
       WHERE ${scope.clause}
       ORDER BY cn.created_at DESC`,
    )
    .all(...scope.params);
  return c.json({ creditNotes: rows });
});

financeAdminRoutes.post("/credit-notes", requirePermission("finance", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    invoiceId: string;
    amount: number;
    taxRate?: number;
    reason: string;
  };
  if (!body.invoiceId || !body.amount || body.amount <= 0 || !body.reason) {
    return c.json({ error: "invoiceId, positive amount, and reason are required" }, 400);
  }
  const scope = await resolveInvoiceRowScope(user, c.get("access"));
  if (!scope) return c.json({ error: "Forbidden" }, 403);
  const taxAmount = Math.round(body.amount * ((body.taxRate ?? 18) / 100) * 100) / 100;
  const totalAmount = Math.round((body.amount + taxAmount) * 100) / 100;
  const cnId = id("cn_");
  const cnNum = `CN-${id("").slice(0, 6).toUpperCase()}`;
  const invoiceId = await db.transaction(async () => {
    const inv = await db.prepare(
      `SELECT inv.id, inv.client_id FROM invoices inv JOIN clients cl ON cl.id = inv.client_id
       WHERE inv.id = ? AND ${scope.clause} FOR UPDATE`,
    ).get(body.invoiceId, ...scope.params) as { id: string; client_id: string } | undefined;
    if (!inv) return null;
    await db.prepare(
      `INSERT INTO credit_notes (id, credit_note_number, invoice_id, client_id, reason, amount, tax_amount, total_amount, issued_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(cnId, cnNum, inv.id, inv.client_id, body.reason, body.amount, taxAmount, totalAmount, user.id);
    return inv.id;
  })();
  if (!invoiceId) return c.json({ error: "Invoice not found" }, 404);

  await auditExtended({
    actorUserId: user.id,
    action: "credit_note_issued",
    entityType: "credit_note",
    entityId: cnId,
    organizationId: user.organization_id,
    newValue: { cnNum, invoiceId, totalAmount },
  });
  return c.json({ id: cnId, creditNoteNumber: cnNum, totalAmount }, 201);
});

financeAdminRoutes.get("/expenses", requirePermission("finance", "view"), async (c) => {
  const scope = await resolveInvoiceRowScope(c.get("user"), c.get("access"));
  if (!scope) return c.json({ error: "Forbidden" }, 403);
  const organizationId = scope.params[0];
  const branchId = scope.params.length > 1 ? scope.params[1] : null;
  const rows = await db
    .prepare(
      `SELECT ex.*, b.name as branch_name FROM expenses ex
       JOIN branches b ON b.id = ex.branch_id
       WHERE b.organization_id = ? AND (CAST(? AS TEXT) IS NULL OR ex.branch_id = ?)
       ORDER BY ex.expense_date DESC LIMIT 500`,
    )
    .all(organizationId, branchId, branchId);
  return c.json({ expenses: rows });
});

financeAdminRoutes.post("/expenses", requirePermission("finance", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    category: string;
    description: string;
    amount: number;
    expenseDate: string;
  };
  if (!body.category || !body.description || !body.amount || !body.expenseDate) {
    return c.json({ error: "All fields required" }, 400);
  }
  const exId = id("exp_");
  await db.prepare(
    `INSERT INTO expenses (id, branch_id, category, description, amount, expense_date, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(exId, user.branch_id ?? null, body.category, body.description, body.amount, body.expenseDate, user.id);
  return c.json({ id: exId }, 201);
});
