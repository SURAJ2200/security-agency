import { Hono } from "hono";
import { z } from "zod";
import { db, id } from "../../db/index.js";
import { requireClientPerm } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";

export const clientBillingDocumentRoutes = new Hono();

// ─── Module 15: Billing & Payments ───────────────────────────────────────────

clientBillingDocumentRoutes.get("/billing", requireClientPerm("client.billing.read"), async (c) => {
  const ctx = c.get("clientCtx");

  const invoices = await db
    .prepare(
      `SELECT i.*,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0) as paid_amount
       FROM invoices i
       WHERE i.client_id = ? AND i.status != 'draft'
       ORDER BY i.created_at DESC`,
    )
    .all(ctx.clientId) as any[];

  const payments = await db
    .prepare(
      `SELECT p.*, i.invoice_code
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       WHERE i.client_id = ?
       ORDER BY p.paid_at DESC`,
    )
    .all(ctx.clientId);

  const paymentSubmissions = await db
    .prepare(
      `SELECT cps.*, i.invoice_code, u.full_name as submitted_by_name
       FROM client_payment_submissions cps
       JOIN invoices i ON i.id = cps.invoice_id
       LEFT JOIN users u ON u.id = cps.submitted_by
       WHERE cps.client_id = ?
       ORDER BY cps.created_at DESC`,
    )
    .all(ctx.clientId) as any[];

  const creditNotes = await db
    .prepare(
      `SELECT cn.*, i.invoice_code
       FROM credit_notes cn
       JOIN invoices i ON i.id = cn.invoice_id
       WHERE cn.client_id = ? AND cn.status != 'draft'
       ORDER BY cn.created_at DESC`,
    )
    .all(ctx.clientId) as any[];

  const totalInvoiced = invoices.reduce((s, inv) => s + Number(inv.amount || 0) + Number(inv.gst_amount || 0), 0);
  const totalPaid = invoices.reduce((s, inv) => s + Number(inv.paid_amount || 0), 0);
  const totalCredits = creditNotes.reduce((s, cn) => s + Number(cn.total_amount || 0), 0);
  const totalOutstanding = Math.max(0, totalInvoiced - totalPaid - totalCredits);
  const pendingVerification = paymentSubmissions
    .filter((s) => s.verification_status === "pending")
    .reduce((sum, s) => sum + Number(s.amount || 0), 0);

  return c.json({
    invoices,
    payments,
    paymentSubmissions,
    creditNotes,
    summary: {
      totalInvoiced,
      totalPaid,
      totalCredits,
      totalOutstanding,
      pendingVerification,
    },
  });
});

const paymentSubmitSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive(),
  paymentDate: z.string().min(4),
  paymentMethod: z.enum(["neft", "rtgs", "imps", "upi", "cheque", "bank_transfer"]).default("neft"),
  utrReference: z.string().min(3).max(120),
  notes: z.string().max(500).optional().nullable(),
});

clientBillingDocumentRoutes.post("/billing/payments", requireClientPerm("client.payments.submit"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = paymentSubmitSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const inv = await db
    .prepare(`SELECT id, invoice_code, status FROM invoices WHERE id = ? AND client_id = ? AND status != 'draft'`)
    .get(d.invoiceId, ctx.clientId) as { id: string; invoice_code: string; status: string } | undefined;
  if (!inv) return c.json({ error: "Issued invoice not found" }, 404);

  const subId = id("cps_");
  await db.prepare(
    `INSERT INTO client_payment_submissions (
       id, client_id, invoice_id, submitted_by, amount, payment_date,
       payment_method, utr_reference, notes, verification_status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(subId, ctx.clientId, d.invoiceId, actor.id, d.amount, d.paymentDate, d.paymentMethod, d.utrReference.trim(), d.notes?.trim() || null);

  await auditExtended({
    actorUserId: actor.id,
    action: "client_payment_submitted",
    entityType: "client_payment_submission",
    entityId: subId,
    newValue: { clientId: ctx.clientId, invoiceId: d.invoiceId, amount: d.amount, utr: d.utrReference },
  });

  // Intentionally stays 'pending' until Finance verifies and posts to payments
  return c.json({ id: subId, verification_status: "pending" }, 201);
});

const billingDisputeSchema = z.object({
  invoiceId: z.string().min(1),
  reason: z.string().min(4).max(1000),
});

clientBillingDocumentRoutes.post("/billing/disputes", requireClientPerm("client.billing.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = billingDisputeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const inv = await db
    .prepare(`SELECT id, invoice_code FROM invoices WHERE id = ? AND client_id = ?`)
    .get(parsed.data.invoiceId, ctx.clientId) as { id: string; invoice_code: string } | undefined;
  if (!inv) return c.json({ error: "Invoice not found" }, 404);

  const tktId = id("tkt_");
  await db.prepare(
    `INSERT INTO support_tickets (id, client_id, raised_by, subject, body, status)
     VALUES (?, ?, ?, ?, ?, 'open')`,
  ).run(tktId, ctx.clientId, actor.id, `Billing Dispute: ${inv.invoice_code}`, parsed.data.reason.trim());

  return c.json({ id: tktId, status: "open" }, 201);
});

// ─── Module 17: Documents Center ─────────────────────────────────────────────

clientBillingDocumentRoutes.get("/documents", requireClientPerm("client.documents.download"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");

  const contracts = await db
    .prepare(
      `SELECT id, contract_code as code, COALESCE(contract_title, 'Security Services Agreement') as title,
              status, start_date as date, created_at
       FROM contracts
       WHERE client_id = ? AND status != 'draft'
       ORDER BY created_at DESC`,
    )
    .all(ctx.clientId) as any[];

  const quotations = await db
    .prepare(
      `SELECT q.id, q.quote_code as code, COALESCE(q.service_title, 'Security Quotation') as title,
              q.status, q.quotation_date as date, q.created_at
       FROM quotations q
       JOIN deployment_requests dr ON dr.id = q.deployment_request_id
       WHERE dr.client_id = ? AND q.status != 'draft' AND q.approval_status = 'approved'
       ORDER BY q.created_at DESC`,
    )
    .all(ctx.clientId) as any[];

  const invoices = await db
    .prepare(
      `SELECT id, invoice_code as code, COALESCE(period_month, 'Monthly Invoice') as title,
              status, due_date as date, created_at
       FROM invoices
       WHERE client_id = ? AND status != 'draft'
       ORDER BY created_at DESC`,
    )
    .all(ctx.clientId) as any[];

  const compliance = await db
    .prepare(
      `SELECT id, category as code, title, 'valid' as status, expires_at as date, created_at
       FROM compliance_records
       WHERE organization_id = ?
       ORDER BY created_at DESC
       LIMIT 20`,
    )
    .all(actor.organization_id) as any[];

  const documents = [
    ...contracts.map((d) => ({ ...d, category: "Contract" })),
    ...quotations.map((d) => ({ ...d, category: "Quotation" })),
    ...invoices.map((d) => ({ ...d, category: "Invoice" })),
    ...compliance.map((d) => ({ ...d, category: "Agency Compliance" })),
  ];

  return c.json({ documents });
});
