import { Hono } from "hono";
import { calculateQuotationTotals, contractSchema, quotationSchema } from "@sentricore/shared";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit, auditExtended } from "../services/audit.js";
import { allocateClientDisplayCode } from "../services/display-id.js";
import { notify, notifyRole } from "../services/notifications.js";

export const crmRoutes = new Hono();

crmRoutes.get("/quotations/prefill/:deploymentRequestId", requireAuth, async (c) => {
  const reqId = c.req.param("deploymentRequestId");
  const req = await db.prepare(`SELECT * FROM deployment_requests WHERE id = ?`).get(reqId) as
    | Record<string, any>
    | undefined;
  if (!req) return c.json({ error: "Deployment request not found" }, 404);

  const lead = await db
    .prepare(
      `SELECT l.id, l.lead_code, l.assigned_to, u.full_name as assigned_name
       FROM leads l
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE l.converted_request_id = ?
       ORDER BY l.created_at DESC LIMIT 1`,
    )
    .get(reqId) as
    | { id: string; lead_code: string | null; assigned_to: string | null; assigned_name: string | null }
    | undefined;

  const survey = await db
    .prepare(
      `SELECT id, survey_code, status, review_status, recommended_guards, recommended_supervisors
       FROM site_surveys
       WHERE deployment_request_id = ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(reqId) as
    | {
        id: string;
        survey_code: string | null;
        status: string;
        review_status: string;
        recommended_guards: number;
        recommended_supervisors: number;
      }
    | undefined;

  const hasApprovedSurvey = survey && survey.status === "completed" && survey.review_status === "approved";
  const approvedGuards = hasApprovedSurvey && survey.recommended_guards > 0
    ? survey.recommended_guards
    : Number(req.guards_required || 0);
  const approvedSupervisors = hasApprovedSurvey
    ? Number(survey.recommended_supervisors || 0)
    : Number(req.supervisors_required || 0);

  return c.json({
    prefill: {
      leadId: lead?.id || null,
      leadCode: lead?.lead_code || null,
      deploymentRequestId: req.id,
      requestCode: req.request_code,
      siteSurveyId: survey?.id || null,
      surveyCode: survey?.survey_code || null,
      surveyStatus: survey?.status || null,
      surveyReviewStatus: survey?.review_status || null,
      companyName: req.organization_name,
      contactPerson: req.contact_name,
      contactEmail: req.contact_email,
      contactPhone: req.contact_phone,
      serviceLocation: [req.location_address, req.city, req.state, req.pincode].filter(Boolean).join(", "),
      salesExecutiveId: lead?.assigned_to || null,
      salesExecutiveName: lead?.assigned_name || null,
      expectedStartDate: req.start_date || new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
      contractMonths: Number(req.contract_months || 12),
      approvedGuards,
      approvedSupervisors,
    },
  });
});

crmRoutes.post(
  "/quotations",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const parsed = quotationSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const d = parsed.data;

    const req = await db
      .prepare(`SELECT * FROM deployment_requests WHERE id = ?`)
      .get(d.deploymentRequestId) as
      | {
          id: string;
          request_code: string;
          contact_email: string;
          organization_name: string;
          start_date: string;
          contract_months: number;
          guards_required: number;
          supervisors_required: number;
        }
      | undefined;
    if (!req) return c.json({ error: "Deployment request not found" }, 404);

    if (d.discountType === "percent" && d.discountValue > 100) {
      return c.json({ error: "Percentage discount cannot exceed 100%" }, 400);
    }

    const totals = calculateQuotationTotals({
      lineItems: d.lineItems,
      discountType: d.discountType,
      discountValue: d.discountValue,
      taxTreatment: d.taxTreatment,
      contractMonths: d.contractMonths,
      billingCycle: d.billingCycle,
    });

    if (d.discountType === "fixed" && d.discountValue > totals.subtotal) {
      return c.json({ error: "Fixed discount cannot exceed subtotal" }, 400);
    }

    // Duplicate click / double-submit protection
    const recentDup = await db
      .prepare(
        `SELECT id, quote_code FROM quotations
         WHERE deployment_request_id = ?
           AND status IN ('draft', 'sent', 'revised')
           AND ABS(amount - ?) < 0.01
           AND NULLIF(created_at, '')::timestamptz >= CURRENT_TIMESTAMP - interval '15 seconds'
         LIMIT 1`,
      )
      .get(req.id, totals.monthlyTotal) as { id: string; quote_code: string } | undefined;
    if (recentDup) {
      return c.json({ id: recentDup.id, quoteCode: recentDup.quote_code, duplicatePrevented: true }, 200);
    }

    const linkedLead = await db
      .prepare(`SELECT id, assigned_to FROM leads WHERE converted_request_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(req.id) as { id: string; assigned_to: string | null } | undefined;
    const linkedSurvey = await db
      .prepare(
        `SELECT id, recommended_guards, recommended_supervisors, status, review_status
         FROM site_surveys WHERE deployment_request_id = ? ORDER BY created_at DESC LIMIT 1`,
      )
      .get(req.id) as
      | {
          id: string;
          recommended_guards: number;
          recommended_supervisors: number;
          status: string;
          review_status: string;
        }
      | undefined;

    if (linkedSurvey && linkedSurvey.status === "completed" && linkedSurvey.review_status === "approved") {
      const guardQty = d.lineItems
        .filter((li) => li.category === "guard")
        .reduce((s, li) => s + li.quantity, 0);
      const supQty = d.lineItems
        .filter((li) => li.category === "supervisor")
        .reduce((s, li) => s + li.quantity, 0);
      const changed =
        (linkedSurvey.recommended_guards > 0 && guardQty !== linkedSurvey.recommended_guards) ||
        supQty !== linkedSurvey.recommended_supervisors;
      if (changed && !d.manpowerOverrideReason?.trim()) {
        return c.json(
          { error: "Manpower override reason is required when modifying approved survey quantities." },
          400,
        );
      }
    }

    const quoteId = id("qt_");
    const quoteCode = `QT-${id("").slice(0, 6).toUpperCase()}`;
    const now = nowIso();
    const status = "draft" as string;
    const normalizedItems = d.lineItems.map((li) => ({
      ...li,
      amount: Math.round((li.quantity * li.unitPrice + Number.EPSILON) * 100) / 100,
    }));

    await db.prepare(
      `INSERT INTO quotations (
         id, deployment_request_id, lead_id, site_survey_id, sales_executive_id,
         quote_code, version_number, quotation_date, service_title, service_start_date,
         contract_months, billing_cycle, subtotal, discount_type, discount_value, discount_amount,
         taxable_amount, tax_treatment, tax_rate, tax_amount, monthly_total, contract_total,
         amount, currency, valid_until, payment_terms, service_terms, notes, internal_remarks,
         manpower_override_reason, line_items, status, approval_status, created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    ).run(
      quoteId,
      req.id,
      d.leadId ?? linkedLead?.id ?? null,
      d.siteSurveyId ?? linkedSurvey?.id ?? null,
      d.salesExecutiveId ?? linkedLead?.assigned_to ?? null,
      quoteCode,
      d.quotationDate || now.slice(0, 10),
      d.serviceTitle || "Manned Guarding & Security Services",
      d.serviceStartDate || req.start_date || now.slice(0, 10),
      d.contractMonths || req.contract_months || 12,
      d.billingCycle || "monthly",
      totals.subtotal,
      d.discountType,
      d.discountValue,
      totals.discountAmount,
      totals.taxableAmount,
      d.taxTreatment,
      totals.taxRate,
      totals.taxAmount,
      totals.monthlyTotal,
      totals.contractTotal,
      totals.monthlyTotal,
      d.currency,
      d.validUntil,
      d.paymentTerms || null,
      d.serviceTerms || null,
      d.notes || null,
      d.internalRemarks || null,
      d.manpowerOverrideReason || null,
      JSON.stringify(normalizedItems),
      status,
      c.get("user").id,
      now,
      now,
    );

    if (status === "sent") {
      await db.prepare(`UPDATE deployment_requests SET status = 'quotation_sent', updated_at = ? WHERE id = ?`).run(
        now,
        req.id,
      );
      await db.prepare(
        `UPDATE leads SET status = 'quotation_sent', updated_at = ?
         WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
      ).run(now, req.id);

      const clientUser = await db
        .prepare(`SELECT id FROM users WHERE email = ?`)
        .get(req.contact_email) as { id: string } | undefined;
      if (clientUser) {
        await notify({
          userId: clientUser.id,
          title: "Quotation ready",
          body: `${quoteCode} for ${req.request_code}`,
          category: "quotation",
          meta: { quoteId },
        });
      }
    }

    await audit(c.get("user").id, status === "draft" ? "create_draft" : "create", "quotation", quoteId);
    return c.json({ id: quoteId, quoteCode, status, totals }, 201);
  },
);

crmRoutes.get("/quotations", requireAuth, async (c) => {
  const rows = await db
    .prepare(
      `SELECT q.*,
              dr.request_code, dr.organization_name, dr.contact_name, dr.contact_email, dr.contact_phone,
              dr.location_address, dr.city, dr.state, dr.pincode, dr.guards_required, dr.supervisors_required,
              l.lead_code,
              s.survey_code,
              exec.full_name as sales_executive_name,
              cb.full_name as created_by_name,
              ab.full_name as approved_by_name,
              (SELECT ctr.id FROM contracts ctr WHERE ctr.quotation_id = q.id AND ctr.status != 'cancelled' LIMIT 1) as existing_contract_id,
              (SELECT ctr.contract_code FROM contracts ctr WHERE ctr.quotation_id = q.id AND ctr.status != 'cancelled' LIMIT 1) as existing_contract_code
       FROM quotations q
       JOIN deployment_requests dr ON dr.id = q.deployment_request_id
       LEFT JOIN leads l ON l.id = COALESCE(q.lead_id, (SELECT id FROM leads WHERE converted_request_id = dr.id LIMIT 1))
       LEFT JOIN site_surveys s ON s.id = q.site_survey_id
       LEFT JOIN users exec ON exec.id = COALESCE(q.sales_executive_id, l.assigned_to)
       LEFT JOIN users cb ON cb.id = q.created_by
       LEFT JOIN users ab ON ab.id = q.approved_by
       ORDER BY q.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;
  return c.json({
    quotations: rows.map((r) => ({ ...r, line_items: JSON.parse(String(r.line_items || "[]")) })),
  });
});

crmRoutes.patch(
  "/quotations/:id",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const quoteId = c.req.param("id");
    const existing = await db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(quoteId) as
      | Record<string, any>
      | undefined;
    if (!existing) return c.json({ error: "Quotation not found" }, 404);
    if (existing.status !== "draft") {
      return c.json({ error: "Only draft quotations can be edited directly. Create a revision instead." }, 400);
    }

    const parsed = quotationSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const d = parsed.data;

    if (d.discountType === "percent" && d.discountValue > 100) {
      return c.json({ error: "Percentage discount cannot exceed 100%" }, 400);
    }
    const totals = calculateQuotationTotals({
      lineItems: d.lineItems,
      discountType: d.discountType,
      discountValue: d.discountValue,
      taxTreatment: d.taxTreatment,
      contractMonths: d.contractMonths,
      billingCycle: d.billingCycle,
    });
    if (d.discountType === "fixed" && d.discountValue > totals.subtotal) {
      return c.json({ error: "Fixed discount cannot exceed subtotal" }, 400);
    }

    const now = nowIso();
    const nextStatus = "draft" as string;
    const normalizedItems = d.lineItems.map((li) => ({
      ...li,
      amount: Math.round((li.quantity * li.unitPrice + Number.EPSILON) * 100) / 100,
    }));

    await db.prepare(
      `UPDATE quotations SET
         quotation_date = ?, service_title = ?, service_start_date = ?,
         contract_months = ?, billing_cycle = ?, subtotal = ?,
         discount_type = ?, discount_value = ?, discount_amount = ?,
         taxable_amount = ?, tax_treatment = ?, tax_rate = ?, tax_amount = ?,
         monthly_total = ?, contract_total = ?, amount = ?,
         valid_until = ?, payment_terms = ?, service_terms = ?, notes = ?,
         internal_remarks = ?, manpower_override_reason = ?, line_items = ?,
         status = ?, updated_at = ?,
         approval_status = 'pending',
         approved_by = NULL,
         approved_at = NULL
       WHERE id = ?`,
    ).run(
      d.quotationDate || existing.quotation_date,
      d.serviceTitle || existing.service_title,
      d.serviceStartDate || existing.service_start_date,
      d.contractMonths,
      d.billingCycle,
      totals.subtotal,
      d.discountType,
      d.discountValue,
      totals.discountAmount,
      totals.taxableAmount,
      d.taxTreatment,
      totals.taxRate,
      totals.taxAmount,
      totals.monthlyTotal,
      totals.contractTotal,
      totals.monthlyTotal,
      d.validUntil,
      d.paymentTerms || null,
      d.serviceTerms || null,
      d.notes || null,
      d.internalRemarks || null,
      d.manpowerOverrideReason || null,
      JSON.stringify(normalizedItems),
      nextStatus,
      now,
      quoteId,
    );

    if (nextStatus === "sent") {
      await db.prepare(`UPDATE deployment_requests SET status = 'quotation_sent', updated_at = ? WHERE id = ?`).run(
        now,
        existing.deployment_request_id,
      );
      await db.prepare(
        `UPDATE leads SET status = 'quotation_sent', updated_at = ?
         WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
      ).run(now, existing.deployment_request_id);
    }

    await audit(c.get("user").id, nextStatus === "sent" ? "finalize" : "update_draft", "quotation", quoteId);
    return c.json({ ok: true, status: nextStatus, totals });
  },
);

crmRoutes.post(
  "/quotations/:id/send",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const quoteId = c.req.param("id");
    const quote = await db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(quoteId) as
      | { id: string; deployment_request_id: string; quote_code: string; status: string; approval_status: string }
      | undefined;
    if (!quote) return c.json({ error: "Quotation not found" }, 404);
    if (quote.approval_status !== "approved") {
      return c.json({
        error: "Quotation must be approved before sending"
      }, 400);
    }

    if (!["draft", "revised"].includes(quote.status)) {
      return c.json({ error: "Only draft or revised quotations can be sent" }, 400);
    }
    const now = nowIso();
    await db.prepare(`UPDATE quotations SET status = 'sent', updated_at = ? WHERE id = ?`).run(now, quoteId);
    await db.prepare(`UPDATE deployment_requests SET status = 'quotation_sent', updated_at = ? WHERE id = ?`).run(
      now,
      quote.deployment_request_id,
    );
    await db.prepare(
      `UPDATE leads SET status = 'quotation_sent', updated_at = ?
       WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
    ).run(now, quote.deployment_request_id);
    await audit(c.get("user").id, "send", "quotation", quoteId);
    return c.json({ ok: true, status: "sent" });
  },
);

crmRoutes.post(
  "/quotations/:id/response",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const quoteId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as {
      status?: "negotiation" | "accepted" | "rejected" | "expired";
      responseNotes?: string;
    };
    if (!body.status || !["negotiation", "accepted", "rejected", "expired"].includes(body.status)) {
      return c.json({ error: "Invalid customer response status" }, 400);
    }
    const quote = await db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(quoteId) as
      | { id: string; deployment_request_id: string; status: string }
      | undefined;
    if (!quote) return c.json({ error: "Quotation not found" }, 404);
    if (["superseded", "draft"].includes(quote.status)) {
      return c.json({ error: "Cannot record customer response on draft or superseded quotation" }, 400);
    }

    const now = nowIso();
    await db.prepare(
      `UPDATE quotations SET status = ?, customer_response_notes = ?, updated_at = ? WHERE id = ?`,
    ).run(body.status, body.responseNotes?.trim() || null, now, quoteId);

    if (body.status === "negotiation") {
      await db.prepare(
        `UPDATE leads SET status = 'negotiation', updated_at = ?
         WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
      ).run(now, quote.deployment_request_id);
    } else if (body.status === "rejected") {
      await db.prepare(
        `UPDATE leads SET status = 'lost', lost_reason = ?, updated_at = ?
         WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
      ).run(body.responseNotes?.trim() || "Quotation rejected by customer", now, quote.deployment_request_id);
    }

    await audit(c.get("user").id, `customer_${body.status}`, "quotation", quoteId);
    return c.json({ ok: true, status: body.status });
  },
);

const scheduleSurveySchema = z.object({
  deploymentRequestId: z.string().min(1),
  surveyorId: z.string().optional().nullable(),
  scheduledAt: z.string().min(1),
  surveyInstructions: z.string().max(2000).optional().nullable(),
  findings: z.string().max(2000).optional().nullable(),
});

crmRoutes.post(
  "/site-surveys",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const parsed = scheduleSurveySchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const body = parsed.data;

    const req = await db
      .prepare(`SELECT id, request_code, organization_name FROM deployment_requests WHERE id = ?`)
      .get(body.deploymentRequestId) as
      | { id: string; request_code: string; organization_name: string }
      | undefined;
    if (!req) return c.json({ error: "Deployment request not found" }, 404);

    const existingSurvey = await db
      .prepare(
        `SELECT id, survey_code FROM site_surveys
         WHERE deployment_request_id = ? AND status IN ('scheduled', 'in_progress', 'completed')
         LIMIT 1`,
      )
      .get(body.deploymentRequestId) as { id: string; survey_code: string | null } | undefined;
    if (existingSurvey) {
      return c.json(
        {
          error: `A site survey (${existingSurvey.survey_code || existingSurvey.id}) already exists for this deployment request.`,
        },
        409,
      );
    }

    const surveyorId = body.surveyorId?.trim() || null;
    if (surveyorId) {
      const surveyor = await db
        .prepare(`SELECT id FROM users WHERE id = ? AND is_active = 1`)
        .get(surveyorId) as { id: string } | undefined;
      if (!surveyor) return c.json({ error: "Selected survey officer not found" }, 404);
    }

    const surveyId = id("sv_");
    const surveyCode = `SV-${id("").slice(0, 6).toUpperCase()}`;
    const now = nowIso();

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO site_surveys (
           id, survey_code, deployment_request_id, surveyor_id, scheduled_at,
           survey_instructions, findings, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
      ).run(
        surveyId,
        surveyCode,
        body.deploymentRequestId,
        surveyorId,
        body.scheduledAt,
        body.surveyInstructions?.trim() || null,
        body.findings?.trim() || null,
        now,
        now,
      );
      await db.prepare(`UPDATE deployment_requests SET status = 'site_survey', updated_at = ? WHERE id = ?`).run(
        now,
        body.deploymentRequestId,
      );
      await db.prepare(
        `UPDATE leads SET status = 'survey_scheduled', updated_at = ?
         WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
      ).run(now, body.deploymentRequestId);
    })();

    if (surveyorId) {
      await notify({
        userId: surveyorId,
        title: "Site survey scheduled",
        body: `You are assigned to survey ${req.organization_name} (${surveyCode}).`,
        category: "site_survey",
        meta: { surveyId },
      });
    }
    await audit(c.get("user").id, "schedule", "site_survey", surveyId);
    return c.json({ id: surveyId, surveyCode }, 201);
  },
);

crmRoutes.get("/contracts/prefill/:quotationId", requireAuth, async (c) => {
  const quoteId = c.req.param("quotationId");
  const q = await db
    .prepare(
      `SELECT q.*,
              dr.request_code, dr.organization_name, dr.contact_name, dr.contact_email, dr.contact_phone,
              dr.location_address, dr.city, dr.state, dr.pincode, dr.start_date as req_start_date,
              dr.contract_months as req_contract_months, dr.industry_type,
              dr.guards_required, dr.supervisors_required,
              l.id as resolved_lead_id, l.lead_code, l.assigned_to as lead_assigned_to,
              s.id as resolved_survey_id, s.survey_code,
              exec.full_name as sales_executive_name
       FROM quotations q
       JOIN deployment_requests dr ON dr.id = q.deployment_request_id
       LEFT JOIN leads l ON l.id = COALESCE(q.lead_id, (SELECT id FROM leads WHERE converted_request_id = dr.id LIMIT 1))
       LEFT JOIN site_surveys s ON s.id = COALESCE(q.site_survey_id, (SELECT id FROM site_surveys WHERE deployment_request_id = dr.id ORDER BY created_at DESC LIMIT 1))
       LEFT JOIN users exec ON exec.id = COALESCE(q.sales_executive_id, l.assigned_to)
       WHERE q.id = ?`,
    )
    .get(quoteId) as Record<string, any> | undefined;

  if (!q) return c.json({ error: "Quotation not found" }, 404);
  if (q.status !== "accepted" || q.approval_status !== "approved") {
    return c.json({ error: "Only approved and customer-accepted quotations can be converted to contracts." }, 400);
  }
  const existingContract = await db
    .prepare(`SELECT id, contract_code FROM contracts WHERE quotation_id = ? AND status != 'cancelled' LIMIT 1`)
    .get(quoteId) as { id: string; contract_code: string } | undefined;
  if (existingContract) {
    return c.json({ error: `Contract ${existingContract.contract_code} already exists for this quotation.` }, 409);
  }

  const lineItems = JSON.parse(String(q.line_items || "[]")) as Array<Record<string, any>>;
  const guardsCount = lineItems
    .filter((i) => i.category === "guard")
    .reduce((sum, i) => sum + Number(i.quantity || 0), 0);
  const supervisorsCount = lineItems
    .filter((i) => i.category === "supervisor")
    .reduce((sum, i) => sum + Number(i.quantity || 0), 0);
  const totalManpower = guardsCount + supervisorsCount;

  const serviceLocation = [q.location_address, q.city, q.state, q.pincode].filter(Boolean).join(", ");
  const startDate = q.service_start_date || q.req_start_date || new Date().toISOString().slice(0, 10);
  const contractMonths = Number(q.contract_months || q.req_contract_months || 12);
  const subtotal = Number(q.subtotal || q.amount || 0);
  const discountAmount = Number(q.discount_amount || 0);
  const taxableAmount = Number(q.taxable_amount || Math.max(0, subtotal - discountAmount));
  const taxRate = Number(q.tax_rate ?? 18);
  const taxAmount = Number(q.tax_amount || 0);
  const monthlyAmount = Number(q.monthly_total || q.amount || 0);
  const contractValue = Number(q.contract_total || monthlyAmount * contractMonths);

  return c.json({
    prefill: {
      quotationId: q.id,
      quoteCode: q.quote_code,
      quotationVersion: q.version_number || 1,
      leadId: q.resolved_lead_id || null,
      leadCode: q.lead_code || null,
      deploymentRequestId: q.deployment_request_id,
      requestCode: q.request_code,
      siteSurveyId: q.resolved_survey_id || null,
      surveyCode: q.survey_code || null,
      companyName: q.organization_name,
      contactPerson: q.contact_name,
      contactPhone: q.contact_phone,
      contactEmail: q.contact_email,
      billingAddress: serviceLocation,
      serviceLocation,
      salesExecutiveId: q.sales_executive_id || q.lead_assigned_to || null,
      salesExecutiveName: q.sales_executive_name || "Unassigned",
      startDate,
      contractMonths,
      serviceTitle: q.service_title || "Manned Guarding & Security Services",
      billingCycle: q.billing_cycle || "monthly",
      lineItems,
      guardsCount,
      supervisorsCount,
      totalManpower,
      subtotal,
      discountAmount,
      taxableAmount,
      taxRate,
      taxAmount,
      monthlyAmount,
      contractValue,
      paymentTerms: q.payment_terms || "Monthly billing; payment due within 15 days of invoice date.",
      serviceTerms:
        q.service_terms ||
        "Includes PSARA-verified personnel, statutory PF/ESIC compliance, and 24x7 control room support.",
      additionalTerms: q.notes || "",
    },
  });
});

crmRoutes.post(
  "/contracts",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager", "finance_manager"),
  async (c) => {
    const actor = c.get("user");
    const parsed = contractSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const d = parsed.data;

    const q = await db
      .prepare(
        `SELECT q.*,
                dr.request_code, dr.organization_name, dr.contact_name, dr.contact_email, dr.contact_phone,
                dr.location_address, dr.city, dr.state, dr.pincode,
                l.id as resolved_lead_id, l.assigned_to as lead_assigned_to,
                s.id as resolved_survey_id
         FROM quotations q
         JOIN deployment_requests dr ON dr.id = q.deployment_request_id
         LEFT JOIN leads l ON l.id = COALESCE(q.lead_id, (SELECT id FROM leads WHERE converted_request_id = dr.id LIMIT 1))
         LEFT JOIN site_surveys s ON s.id = COALESCE(q.site_survey_id, (SELECT id FROM site_surveys WHERE deployment_request_id = dr.id ORDER BY created_at DESC LIMIT 1))
         WHERE q.id = ?`,
      )
      .get(d.quotationId) as Record<string, any> | undefined;

    if (!q) return c.json({ error: "Quotation not found" }, 404);
    if (q.approval_status !== "approved" || q.status !== "accepted") {
      return c.json({ error: "Quotation must be approved and accepted before creating a contract." }, 400);
    }

    const existingContract = await db
      .prepare(`SELECT id, contract_code FROM contracts WHERE quotation_id = ? AND status != 'cancelled' LIMIT 1`)
      .get(q.id) as { id: string; contract_code: string } | undefined;
    if (existingContract) {
      return c.json({ error: `Contract ${existingContract.contract_code} already exists for this quotation.` }, 409);
    }

    const lineItems = JSON.parse(String(q.line_items || "[]")) as Array<Record<string, any>>;
    const guardsCount = lineItems
      .filter((i) => i.category === "guard")
      .reduce((sum, i) => sum + Number(i.quantity || 0), 0);
    const supervisorsCount = lineItems
      .filter((i) => i.category === "supervisor")
      .reduce((sum, i) => sum + Number(i.quantity || 0), 0);
    const totalManpower = guardsCount + supervisorsCount;
    const subtotal = Number(q.subtotal || q.amount || 0);
    const discountAmount = Number(q.discount_amount || 0);
    const taxableAmount = Number(q.taxable_amount || Math.max(0, subtotal - discountAmount));
    const taxRate = Number(q.tax_rate ?? 18);
    const taxAmount = Number(q.tax_amount || 0);
    const monthlyAmount = Number(q.monthly_total || q.amount || 0);
    const contractValue = Number(q.contract_total || monthlyAmount * d.contractMonths);
    const serviceLocation = [q.location_address, q.city, q.state, q.pincode].filter(Boolean).join(", ");

    const contractId = id("ctr_");
    const contractCode = `CTR-${id("").slice(0, 6).toUpperCase()}`;
    const now = nowIso();
    const isDraft = d.mode === "draft";
    const status = isDraft ? "draft" : "pending_approval";
    const approvalStatus = isDraft ? "pending" : "pending_approval";
    const signingStatus = d.customerSignedAt && d.companySignedAt ? "signed" : "pending";
    const history = [
      {
        action: isDraft ? "created_draft" : "submitted_for_approval",
        by: actor.full_name,
        byId: actor.id,
        at: now,
        remarks: isDraft ? "Saved as draft" : "Submitted for management approval",
      },
    ];

    await db.prepare(
      `INSERT INTO contracts (
         id, client_id, quotation_id, deployment_request_id, lead_id, site_survey_id, sales_executive_id,
         contract_code, version_number, quotation_code, quotation_version,
         company_name, contact_person, contact_phone, contact_email, billing_address, service_location,
         contract_title, contract_type, contract_date, start_date, end_date, contract_months,
         service_type, billing_cycle, billing_frequency, notice_period_days, renewal_terms,
         line_items, total_manpower, guards_count, supervisors_count,
         subtotal, discount_amount, taxable_amount, tax_rate, tax_amount, monthly_amount, contract_value, amount,
         payment_terms, payment_due_days, scope_of_services, duty_hours, attendance_requirements,
         replacement_policy, client_responsibilities, agency_responsibilities, sla_requirements,
         termination_conditions, renewal_conditions, additional_terms, internal_remarks,
         customer_rep_name, customer_rep_designation, company_rep_name, company_rep_designation,
         supporting_document, signed_document, customer_signed_at, company_signed_at,
         status, approval_status, approval_history, signing_status, created_by, created_at, updated_at
       ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      contractId,
      q.id,
      q.deployment_request_id,
      q.resolved_lead_id ?? null,
      q.resolved_survey_id ?? null,
      q.sales_executive_id ?? q.lead_assigned_to ?? null,
      contractCode,
      q.quote_code,
      q.version_number || 1,
      q.organization_name,
      q.contact_name || null,
      q.contact_phone || null,
      q.contact_email || null,
      serviceLocation,
      serviceLocation,
      d.contractTitle,
      d.contractType,
      d.contractDate,
      d.startDate,
      d.endDate,
      d.contractMonths,
      d.serviceType,
      d.billingCycle,
      d.billingFrequency,
      d.noticePeriodDays,
      d.renewalTerms || null,
      JSON.stringify(lineItems),
      totalManpower,
      guardsCount,
      supervisorsCount,
      subtotal,
      discountAmount,
      taxableAmount,
      taxRate,
      taxAmount,
      monthlyAmount,
      contractValue,
      monthlyAmount,
      d.paymentTerms,
      d.paymentDueDays,
      d.scopeOfServices,
      d.dutyHours || null,
      d.attendanceRequirements || null,
      d.replacementPolicy || null,
      d.clientResponsibilities || null,
      d.agencyResponsibilities || null,
      d.slaRequirements || null,
      d.terminationConditions || null,
      d.renewalConditions || null,
      d.additionalTerms || null,
      d.internalRemarks || null,
      d.customerRepName || null,
      d.customerRepDesignation || null,
      d.companyRepName || null,
      d.companyRepDesignation || null,
      d.supportingDocument || null,
      d.signedDocument || null,
      d.customerSignedAt || null,
      d.companySignedAt || null,
      status,
      approvalStatus,
      JSON.stringify(history),
      signingStatus,
      actor.id,
      now,
      now,
    );

    if (!isDraft) {
      await notifyRole("super_admin", {
        title: "Contract pending approval",
        body: `${contractCode} for ${q.organization_name} awaiting approval.`,
        category: "contract",
        meta: { contractId },
      }, c.get("user").organization_id);
    }

    await auditExtended({
      actorUserId: actor.id,
      action: isDraft ? "contract_draft_created" : "contract_submitted_for_approval",
      entityType: "contract",
      entityId: contractId,
      organizationId: actor.organization_id,
      newValue: { contractCode, quotationId: q.id, status },
    });

    return c.json({ id: contractId, contractCode, status }, 201);
  },
);

crmRoutes.post(
  "/contracts/approve",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager", "finance_manager"),
  async (c) => {
    const body = await c.req.json();
    const quote = await db
      .prepare(`SELECT * FROM quotations WHERE id = ?`)
      .get(body.quotationId) as
      | { id: string; deployment_request_id: string; amount: number; status: string; approval_status: string }
      | undefined;
    if (!quote) return c.json({ error: "Quotation not found" }, 404);
    if (quote.approval_status !== "approved") {
      return c.json({ error: "Quotation must be approved before creating a contract." }, 400);
    }
    if (quote.status !== "accepted") {
      return c.json({ error: "Quotation must be accepted by the customer before creating a contract." }, 400);
    }
    const existingContract = await db
      .prepare(`SELECT id, contract_code FROM contracts WHERE quotation_id = ? LIMIT 1`)
      .get(quote.id) as { id: string; contract_code: string } | undefined;
    if (existingContract) {
      return c.json({ error: `Contract ${existingContract.contract_code} already exists for this quotation.` }, 409);
    }
    const req = await db
      .prepare(`SELECT * FROM deployment_requests WHERE id = ?`)
      .get(quote.deployment_request_id) as {
      id: string;
      organization_name: string;
      contact_name: string;
      contact_email: string;
      contact_phone: string;
      location_address: string;
      city: string;
      state: string;
      pincode: string;
      start_date: string;
      contract_months: number;
      industry_type: string;
    };

    const { clientId, siteId, contractId, contractCode } = await db.transaction(async () => {
      let client = await db
        .prepare(`SELECT id FROM clients WHERE name = ?`)
        .get(req.organization_name) as { id: string } | undefined;
      if (!client) {
        const newClientId = id("cli_");
        const org = await db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
        const clientCode = await allocateClientDisplayCode();
        await db.prepare(
          `INSERT INTO clients (id, organization_id, client_code, name, industry, status) VALUES (?, ?, ?, ?, ?, 'active')`,
        ).run(newClientId, org.id, clientCode, req.organization_name, req.industry_type);
        client = { id: newClientId };
      }

      const newSiteId = id("site_");
      await db.prepare(
        `INSERT INTO client_sites (id, client_id, name, address, city, state, pincode, latitude, longitude, qr_token)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
      ).run(
        newSiteId,
        client.id,
        `${req.organization_name} Site`,
        req.location_address,
        req.city,
        req.state,
        req.pincode,
        `SITE-${id("").slice(0, 8).toUpperCase()}`,
      );

      const end = new Date(req.start_date);
      end.setMonth(end.getMonth() + req.contract_months);
      const newContractId = id("ctr_");
      const newContractCode = `CTR-${id("").slice(0, 6).toUpperCase()}`;
      await db.prepare(
        `INSERT INTO contracts (id, client_id, quotation_id, deployment_request_id, contract_code, start_date, end_date, amount, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
      ).run(
        newContractId,
        client.id,
        quote.id,
        req.id,
        newContractCode,
        req.start_date,
        end.toISOString().slice(0, 10),
        quote.amount,
        nowIso(),
      );
      await db.prepare(
        `UPDATE deployment_requests SET status = 'contract_approved', client_id = ?, updated_at = ? WHERE id = ?`,
      ).run(client.id, nowIso(), req.id);
      await db.prepare(
        `UPDATE leads SET status = 'won', updated_at = ? WHERE converted_request_id = ?`,
      ).run(nowIso(), req.id);

      return {
        clientId: client.id,
        siteId: newSiteId,
        contractId: newContractId,
        contractCode: newContractCode,
      };
    })();

    await notifyRole("operations_manager", {
      title: "Contract approved",
      body: `${contractCode} ready for workforce assignment`,
      category: "contract",
      meta: { contractId, siteId },
    }, c.get("user").organization_id);
    await audit(c.get("user").id, "approve", "contract", contractId);
    return c.json({ contractId, contractCode, clientId, siteId }, 201);
  },
);

crmRoutes.post(
  "/assign-workforce",
  requireAuth,
  requireRoles("super_admin", "operations_manager", "branch_admin"),
  async (c) => {
    const body = await c.req.json();
    const contract = await db
      .prepare(`SELECT * FROM contracts WHERE id = ?`)
      .get(body.contractId) as
      | { id: string; client_id: string; start_date: string }
      | undefined;
    if (!contract) return c.json({ error: "Contract not found" }, 404);
    const site = await db
      .prepare(`SELECT * FROM client_sites WHERE id = ?`)
      .get(body.siteId) as { id: string } | undefined;
    if (!site) return c.json({ error: "Site not found" }, 404);
    const employee = await db
      .prepare(`SELECT * FROM employees WHERE id = ?`)
      .get(body.employeeId) as { id: string; designation: string; user_id: string | null } | undefined;
    if (!employee) return c.json({ error: "Employee not found" }, 404);

    const overlap = await db
      .prepare(
        `SELECT id FROM deployments WHERE employee_id = ? AND status = 'active' AND site_id = ?`,
      )
      .get(employee.id, site.id);
    if (overlap) return c.json({ error: "Overlapping active assignment exists" }, 409);

    const deploymentId = id("dep_");
    await db.prepare(
      `INSERT INTO deployments (id, contract_id, client_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    ).run(
      deploymentId,
      contract.id,
      contract.client_id,
      site.id,
      employee.id,
      body.supervisorId || null,
      employee.designation,
      body.shiftStart || "08:00",
      body.shiftEnd || "20:00",
      contract.start_date,
    );

    const today = new Date().toISOString().slice(0, 10);
    await db.prepare(
      `INSERT INTO shifts (id, deployment_id, site_id, employee_id, shift_date, start_time, end_time, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
    ).run(
      id("sh_"),
      deploymentId,
      site.id,
      employee.id,
      today,
      body.shiftStart || "08:00",
      body.shiftEnd || "20:00",
    );

    if (body.deploymentRequestId) {
      await db.prepare(
        `UPDATE deployment_requests SET status = 'workforce_assigned', updated_at = ? WHERE id = ?`,
      ).run(nowIso(), body.deploymentRequestId);
      await db.prepare(
        `UPDATE deployment_requests SET status = 'deployment_active', updated_at = ? WHERE id = ?`,
      ).run(nowIso(), body.deploymentRequestId);
    }

    if (employee.user_id) {
      await notify({
        userId: employee.user_id,
        title: "New shift assignment",
        body: "You have been assigned to a deployment site.",
        category: "assignment",
        meta: { deploymentId, siteId: site.id },
      });
    }
    const clientAdmins = await db
      .prepare(`SELECT id FROM users WHERE client_id = ? AND role LIKE 'client_%'`)
      .all(contract.client_id) as Array<{ id: string }>;
    for (const admin of clientAdmins) {
      await notify({
        userId: admin.id,
        title: "Workforce assigned",
        body: "A personnel assignment is now active on your site.",
        category: "deployment",
        meta: { deploymentId },
      });
    }
    await audit(c.get("user").id, "assign", "deployment", deploymentId);
    return c.json({ deploymentId }, 201);
  },
);

// --- CRM Extensions: Surveys, Quotation Revisions/Approvals, Pipeline ---
crmRoutes.get(
  "/surveyors",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const surveyors = await db
      .prepare(
        `SELECT id, full_name, email, role
         FROM users
         WHERE is_active = 1
           AND role IN ('super_admin', 'branch_admin', 'operations_manager', 'sales_manager', 'supervisor')
         ORDER BY full_name ASC`,
      )
      .all();
    return c.json({ surveyors });
  },
);

crmRoutes.get("/site-surveys", requireAuth, async (c) => {
  const surveys = await db
    .prepare(
      `SELECT s.*,
              dr.request_code, dr.organization_name, dr.contact_name, dr.contact_phone, dr.contact_email,
              dr.location_address, dr.city, dr.state, dr.pincode,
              dr.guards_required, dr.supervisors_required,
              u.full_name as surveyor_name,
              cb.full_name as completed_by_name,
              rb.full_name as reviewed_by_name
       FROM site_surveys s
       JOIN deployment_requests dr ON dr.id = s.deployment_request_id
       LEFT JOIN users u ON u.id = s.surveyor_id
       LEFT JOIN users cb ON cb.id = s.completed_by
       LEFT JOIN users rb ON rb.id = s.reviewed_by
       ORDER BY s.created_at DESC`,
    )
    .all();
  return c.json({ surveys });
});

crmRoutes.patch(
  "/site-surveys/:id/reschedule",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const surveyId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as {
      scheduledAt?: string;
      surveyorId?: string | null;
      surveyInstructions?: string | null;
    };
    if (!body.scheduledAt?.trim()) {
      return c.json({ error: "Survey date & time is required" }, 400);
    }

    const survey = await db
      .prepare(
        `SELECT s.id, s.status, s.survey_code, dr.organization_name, dr.request_code
         FROM site_surveys s
         JOIN deployment_requests dr ON dr.id = s.deployment_request_id
         WHERE s.id = ?`,
      )
      .get(surveyId) as
      | { id: string; status: string; survey_code: string | null; organization_name: string; request_code: string }
      | undefined;
    if (!survey) return c.json({ error: "Survey not found" }, 404);
    if (survey.status === "completed") {
      return c.json({ error: "Completed survey cannot be rescheduled" }, 400);
    }

    const surveyorId = body.surveyorId?.trim() || null;
    if (surveyorId) {
      const surveyor = await db.prepare(`SELECT id FROM users WHERE id = ? AND is_active = 1`).get(surveyorId);
      if (!surveyor) return c.json({ error: "Selected survey officer not found" }, 404);
    }

    await db.prepare(
      `UPDATE site_surveys
       SET scheduled_at = ?,
           surveyor_id = COALESCE(?, surveyor_id),
           survey_instructions = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(
      body.scheduledAt.trim(),
      surveyorId,
      body.surveyInstructions?.trim() || null,
      nowIso(),
      surveyId,
    );

    if (surveyorId) {
      await notify({
        userId: surveyorId,
        title: "Site survey rescheduled",
        body: `Survey ${survey.survey_code || survey.request_code} for ${survey.organization_name} was rescheduled.`,
        category: "site_survey",
        meta: { surveyId },
      });
    }
    await audit(c.get("user").id, "reschedule", "site_survey", surveyId);
    return c.json({ ok: true });
  },
);

const surveyDetailsSchema = z.object({
  mode: z.enum(["save_details", "submit_and_complete"]).default("submit_and_complete"),
  findings: z.string().max(4000).optional().nullable(),
  entry_exit_observations: z.string().max(4000).optional().nullable(),
  existing_arrangements: z.string().max(4000).optional().nullable(),
  risk_observations: z.string().max(4000).optional().nullable(),
  recommended_guards: z.number().int().min(0).max(10000).optional().nullable(),
  recommended_supervisors: z.number().int().min(0).max(1000).optional().nullable(),
  equipment_requirements: z.string().max(4000).optional().nullable(),
  recommendations: z.string().max(4000).optional().nullable(),
});

crmRoutes.patch(
  "/site-surveys/:id",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager", "branch_admin"),
  async (c) => {
    const surveyId = c.req.param("id");
    const parsed = surveyDetailsSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const d = parsed.data;

    const survey = await db.prepare(`SELECT * FROM site_surveys WHERE id = ?`).get(surveyId) as
      | { id: string; deployment_request_id: string; status: string }
      | undefined;
    if (!survey) return c.json({ error: "Survey not found" }, 404);
    if (survey.status === "completed") {
      return c.json({ error: "Completed survey cannot be modified" }, 400);
    }

    const entryExit = d.entry_exit_observations?.trim() || null;
    const existingArr = d.existing_arrangements?.trim() || null;
    const riskObs = d.risk_observations?.trim() || null;
    const recGuards = d.recommended_guards ?? 0;
    const recSupervisors = d.recommended_supervisors ?? 0;
    const equipReq = d.equipment_requirements?.trim() || null;
    const recommendations = d.recommendations?.trim() || null;

    if (d.mode === "submit_and_complete") {
      if (!entryExit || !riskObs || recGuards < 1) {
        return c.json(
          {
            error:
              "Entry & exit observations, risk observations, and at least 1 recommended guard are required to complete the survey.",
          },
          400,
        );
      }
    }

    const now = nowIso();
    const isComplete = d.mode === "submit_and_complete";
    const nextStatus = isComplete ? "completed" : "in_progress";

    await db.prepare(
      `UPDATE site_surveys SET
         findings = COALESCE(?, findings),
         entry_exit_observations = ?,
         existing_arrangements = ?,
         risk_observations = ?,
         recommended_guards = ?,
         recommended_supervisors = ?,
         equipment_requirements = ?,
         recommendations = ?,
         status = ?,
         completed_by = CASE WHEN ? = 1 THEN ? ELSE completed_by END,
         completed_at = CASE WHEN ? = 1 THEN ? ELSE completed_at END,
         review_status = CASE WHEN ? = 1 THEN 'pending' ELSE review_status END,
         updated_at = ?
       WHERE id = ?`,
    ).run(
      d.findings?.trim() || null,
      entryExit,
      existingArr,
      riskObs,
      recGuards,
      recSupervisors,
      equipReq,
      recommendations,
      nextStatus,
      isComplete ? 1 : 0,
      c.get("user").id,
      isComplete ? 1 : 0,
      now,
      isComplete ? 1 : 0,
      now,
      surveyId,
    );

    if (isComplete) {
      await db.prepare(
        `UPDATE leads SET status = 'survey_completed', updated_at = ?
         WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
      ).run(now, survey.deployment_request_id);
      await notifyRole("operations_manager", {
        title: "Site survey completed",
        body: `Survey findings submitted and awaiting review.`,
        category: "site_survey",
        meta: { surveyId },
      }, c.get("user").organization_id);
    }

    await audit(c.get("user").id, isComplete ? "complete" : "update", "site_survey", surveyId);
    return c.json({ ok: true, status: nextStatus });
  },
);

crmRoutes.post(
  "/site-surveys/:id/assign",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const surveyId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as { surveyorId?: string };
    const surveyorId = body.surveyorId?.trim();
    if (!surveyorId) return c.json({ error: "Surveyor is required" }, 400);

    const survey = await db
      .prepare(
        `SELECT s.id, s.survey_code, dr.organization_name, dr.request_code
         FROM site_surveys s
         JOIN deployment_requests dr ON dr.id = s.deployment_request_id
         WHERE s.id = ?`,
      )
      .get(surveyId) as
      | { id: string; survey_code: string | null; organization_name: string; request_code: string }
      | undefined;
    if (!survey) return c.json({ error: "Survey not found" }, 404);

    const surveyor = await db
      .prepare(`SELECT id, full_name FROM users WHERE id = ? AND is_active = 1`)
      .get(surveyorId) as { id: string; full_name: string } | undefined;
    if (!surveyor) return c.json({ error: "Surveyor user not found" }, 404);

    await db.prepare(`UPDATE site_surveys SET surveyor_id = ? WHERE id = ?`).run(surveyor.id, surveyId);

    await notify({
      userId: surveyor.id,
      title: "Site survey assigned",
      body: `You are assigned to survey ${survey.organization_name} (${survey.survey_code || survey.request_code}).`,
      category: "site_survey",
      meta: { surveyId },
    });
    await audit(c.get("user").id, "assign", "site_survey", surveyId);
    return c.json({ ok: true, surveyorId: surveyor.id, surveyorName: surveyor.full_name });
  },
);

crmRoutes.post(
  "/site-surveys/:id/complete",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager", "branch_admin"),
  async (c) => {
    const surveyId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as {
      findings?: string;
      entry_exit_observations?: string;
      existing_arrangements?: string;
      risk_observations?: string;
      recommended_guards?: number;
      recommended_supervisors?: number;
      equipment_requirements?: string;
      recommendations?: string;
    };
    const survey = await db.prepare(`SELECT * FROM site_surveys WHERE id = ?`).get(surveyId) as
      | { id: string; deployment_request_id: string }
      | undefined;
    if (!survey) return c.json({ error: "Survey not found" }, 404);

    await db.prepare(
      `UPDATE site_surveys SET
         findings = COALESCE(?, findings),
         entry_exit_observations = ?,
         existing_arrangements = ?,
         risk_observations = ?,
         recommended_guards = ?,
         recommended_supervisors = ?,
         equipment_requirements = ?,
         recommendations = ?,
         status = 'completed',
         completed_by = ?,
         completed_at = ?,
         review_status = 'pending',
         updated_at = ?
       WHERE id = ?`,
    ).run(
      body.findings ?? null,
      body.entry_exit_observations ?? null,
      body.existing_arrangements ?? null,
      body.risk_observations ?? null,
      body.recommended_guards ?? 0,
      body.recommended_supervisors ?? 0,
      body.equipment_requirements ?? null,
      body.recommendations ?? null,
      c.get("user").id,
      nowIso(),
      nowIso(),
      surveyId,
    );

    await db.prepare(
      `UPDATE leads SET status = 'survey_completed', updated_at = ?
       WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
    ).run(nowIso(), survey.deployment_request_id);
    await audit(c.get("user").id, "complete", "site_survey", surveyId);
    return c.json({ ok: true });
  },
);

crmRoutes.post(
  "/site-surveys/:id/review",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const surveyId = c.req.param("id");
    const { decision } = (await c.req.json().catch(() => ({}))) as { decision?: "approved" | "changes_requested" };
    if (!decision || !["approved", "changes_requested"].includes(decision)) {
      return c.json({ error: "Invalid decision" }, 400);
    }
    const survey = await db
      .prepare(`SELECT id, deployment_request_id FROM site_surveys WHERE id = ?`)
      .get(surveyId) as { id: string; deployment_request_id: string } | undefined;
    if (!survey) return c.json({ error: "Survey not found" }, 404);

    const now = nowIso();
    await db.prepare(
      `UPDATE site_surveys
       SET review_status = ?,
           reviewed_by = ?,
           reviewed_at = ?,
           status = CASE WHEN ? = 'changes_requested' THEN 'in_progress' ELSE status END,
           updated_at = ?
       WHERE id = ?`,
    ).run(decision, c.get("user").id, now, decision, now, surveyId);

    if (decision === "approved") {
      await db.prepare(
        `UPDATE deployment_requests SET status = 'survey_approved', updated_at = ?
         WHERE id = ? AND status IN ('submitted', 'site_survey')`,
      ).run(now, survey.deployment_request_id);
    }

    await audit(c.get("user").id, `review_${decision}`, "site_survey", surveyId);
    return c.json({ ok: true, reviewStatus: decision });
  },
);

crmRoutes.post(
  "/quotations/:id/approve",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "finance_manager"),
  async (c) => {
    const quoteId = c.req.param("id");
    const quote = await db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(quoteId) as
      | { id: string; approval_status: string }
      | undefined;
    if (!quote) return c.json({ error: "Quotation not found" }, 404);
    await db.prepare(
      `UPDATE quotations SET approval_status = 'approved', approved_by = ?, approved_at = ? WHERE id = ?`,
    ).run(c.get("user").id, nowIso(), quoteId);
    await audit(c.get("user").id, "approve", "quotation", quoteId);
    return c.json({ ok: true });
  },
);

crmRoutes.post(
  "/quotations/:id/revise",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const prevId = c.req.param("id");
    const prev = await db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(prevId) as
      | Record<string, any>
      | undefined;
    if (!prev) return c.json({ error: "Quotation not found" }, 404);
    if (prev.status === "accepted") {
      return c.json({ error: "Accepted quotations are immutable; create a contract amendment instead." }, 409);
    }

    const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
    const lineItems = body.lineItems as Array<{
      category?: string;
      designation?: string;
      description: string;
      quantity: number;
      unitPrice: number;
      billingUnit?: string;
    }>;
    if (!lineItems || lineItems.length === 0) {
      return c.json({ error: "At least one line item is required" }, 400);
    }

    const discountType = body.discountType || prev.discount_type || "fixed";
    const discountValue = Number(body.discountValue ?? body.discountAmount ?? prev.discount_value ?? 0);
    const taxTreatment = body.taxTreatment || prev.tax_treatment || "gst_18";
    const contractMonths = Number(body.contractMonths ?? prev.contract_months ?? 12);
    const billingCycle = body.billingCycle || prev.billing_cycle || "monthly";

    if (discountType === "percent" && discountValue > 100) {
      return c.json({ error: "Percentage discount cannot exceed 100%" }, 400);
    }

    const totals = calculateQuotationTotals({
      lineItems,
      discountType,
      discountValue,
      taxTreatment,
      contractMonths,
      billingCycle,
    });

    const newId = id("qt_");
    const nextVersion = (prev.version_number || 1) + 1;
    const baseCode = String(prev.quote_code || `QT-${id("").slice(0, 6).toUpperCase()}`).replace(/-V\d+$/, "");
    const newCode = `${baseCode}-V${nextVersion}`;
    const now = nowIso();
    const normalizedItems = lineItems.map((li) => ({
      ...li,
      amount: Math.round((li.quantity * li.unitPrice + Number.EPSILON) * 100) / 100,
    }));
    const nextStatus = "draft";

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO quotations (
           id, deployment_request_id, lead_id, site_survey_id, sales_executive_id,
           quote_code, version_number, parent_quote_id, quotation_date, service_title, service_start_date,
           contract_months, billing_cycle, subtotal, discount_type, discount_value, discount_amount,
           taxable_amount, tax_treatment, tax_rate, tax_amount, monthly_total, contract_total,
           amount, currency, valid_until, payment_terms, service_terms, notes, internal_remarks,
           manpower_override_reason, line_items, status, approval_status, created_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      ).run(
        newId,
        prev.deployment_request_id,
        prev.lead_id ?? null,
        prev.site_survey_id ?? null,
        prev.sales_executive_id ?? null,
        newCode,
        nextVersion,
        prev.id,
        body.quotationDate || now.slice(0, 10),
        body.serviceTitle || prev.service_title || "Manned Guarding & Security Services",
        body.serviceStartDate || prev.service_start_date,
        contractMonths,
        billingCycle,
        totals.subtotal,
        discountType,
        discountValue,
        totals.discountAmount,
        totals.taxableAmount,
        taxTreatment,
        totals.taxRate,
        totals.taxAmount,
        totals.monthlyTotal,
        totals.contractTotal,
        totals.monthlyTotal,
        prev.currency || "INR",
        body.validUntil || prev.valid_until,
        body.paymentTerms ?? prev.payment_terms ?? null,
        body.serviceTerms ?? prev.service_terms ?? null,
        body.notes ?? prev.notes ?? null,
        body.internalRemarks ?? prev.internal_remarks ?? null,
        body.manpowerOverrideReason ?? prev.manpower_override_reason ?? null,
        JSON.stringify(normalizedItems),
        nextStatus,
        c.get("user").id,
        now,
        now,
      );
      await db.prepare(`UPDATE quotations SET status = 'superseded', updated_at = ? WHERE id = ?`).run(now, prevId);
    })();

    await audit(c.get("user").id, "revise", "quotation", newId, { previousId: prevId, version: nextVersion });
    return c.json({ id: newId, quoteCode: newCode, amount: totals.monthlyTotal, status: nextStatus }, 201);
  },
);

crmRoutes.get("/pipeline", requireAuth, async (c) => {
  const result = await db.prepare(`
    SELECT
      (SELECT COALESCE(json_agg(q), '[]'::json)
       FROM (
         SELECT status, COUNT(*) AS count
         FROM leads GROUP BY status
       ) q) AS leads,
      (SELECT COALESCE(json_agg(q), '[]'::json)
       FROM (
         SELECT status, COUNT(*) AS count
         FROM deployment_requests GROUP BY status
       ) q) AS requests,
      (SELECT COALESCE(json_agg(q), '[]'::json)
       FROM (
         SELECT status, COUNT(*) AS count,
                COALESCE(SUM(amount), 0) AS value
         FROM quotations GROUP BY status
       ) q) AS quotes
  `).get();

  if (!result) throw new Error("Pipeline unavailable");

  const leadsByStatus = result.leads ?? [];
  const requestsByStatus = result.requests ?? [];
  const quoteSummary = result.quotes ?? [];

  return c.json({ leadsByStatus, requestsByStatus, quoteSummary });
});
