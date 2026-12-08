import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../../db/index.js";
import { assertSiteAllowed, requireClientPerm, siteFilterSql } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";
import { notifyRole } from "../../services/notifications.js";
import { deriveSynchronizedCustomerStatus } from "./attendance-services.js";

export const clientCommercialRoutes = new Hono();

// ─── Module 03: My Sites ──────────────────────────────────────────────────────

clientCommercialRoutes.get("/sites", requireClientPerm("client.sites.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const filter = siteFilterSql(ctx, "s.id");
  const sites = await db
    .prepare(
      `SELECT s.id, s.site_code, s.name, s.address, s.city, s.state, s.pincode,
              s.geofence_radius_m, s.required_guards, s.required_supervisors,
              s.security_instructions, s.emergency_contacts, s.status, s.created_at,
              u.full_name as supervisor_name, u.phone as supervisor_phone,
              (SELECT COUNT(*) FROM deployments d WHERE d.site_id = s.id AND d.status = 'active') as active_deployments
       FROM client_sites s
       LEFT JOIN users u ON u.id = s.supervisor_id
       WHERE s.client_id = ?${filter.clause}
       ORDER BY s.name ASC`,
    )
    .all(ctx.clientId, ...filter.params);

  return c.json({ sites });
});

clientCommercialRoutes.get("/sites/requests", requireClientPerm("client.sites.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const filter = siteFilterSql(ctx, "r.site_id");
  const requests = await db
    .prepare(
      `SELECT r.*, u.full_name as requested_by_name, rev.full_name as reviewed_by_name
       FROM client_site_requests r
       LEFT JOIN users u ON u.id = r.requested_by
       LEFT JOIN users rev ON rev.id = r.reviewed_by
       WHERE r.client_id = ?${filter.clause}
       ORDER BY r.created_at DESC`,
    )
    .all(ctx.clientId, ...filter.params);

  return c.json({ requests });
});

const siteRequestSchema = z.object({
  request_type: z.enum(["new_site", "update_site"]).default("new_site"),
  site_id: z.string().optional().nullable(),
  site_name: z.string().min(2).max(160),
  address: z.string().min(4).max(400),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  pincode: z.string().max(20).optional().nullable(),
  site_type: z.string().max(80).optional().nullable(),
  contact_person: z.string().max(120).optional().nullable(),
  contact_phone: z.string().max(30).optional().nullable(),
  required_service: z.string().max(160).optional().nullable(),
  estimated_guards: z.coerce.number().int().min(0).max(500).default(0),
  estimated_supervisors: z.coerce.number().int().min(0).max(100).default(0),
  required_start_date: z.string().optional().nullable(),
  special_instructions: z.string().max(1000).optional().nullable(),
  requested_changes: z.string().max(1000).optional().nullable(),
});

clientCommercialRoutes.post("/sites/requests", requireClientPerm("client.sites.request_update"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = siteRequestSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (d.request_type === "update_site") {
    if (!d.site_id) return c.json({ error: "site_id is required for update_site requests" }, 400);
    if (!await assertSiteAllowed(ctx, d.site_id)) return c.json({ error: "Forbidden for this site" }, 403);
    const site = await db
      .prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`)
      .get(d.site_id, ctx.clientId);
    if (!site) return c.json({ error: "Site not found" }, 404);
  }

  const reqId = id("csr_");
  await db.prepare(
    `INSERT INTO client_site_requests (
       id, client_id, requested_by, request_type, site_id, site_name, address,
       city, state, pincode, site_type, contact_person, contact_phone, required_service,
       estimated_guards, estimated_supervisors, required_start_date, special_instructions,
       requested_changes, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted')`,
  ).run(
    reqId,
    ctx.clientId,
    actor.id,
    d.request_type,
    d.site_id || null,
    d.site_name.trim(),
    d.address.trim(),
    d.city?.trim() || null,
    d.state?.trim() || null,
    d.pincode?.trim() || null,
    d.site_type?.trim() || null,
    d.contact_person?.trim() || null,
    d.contact_phone?.trim() || null,
    d.required_service?.trim() || null,
    d.estimated_guards,
    d.estimated_supervisors,
    d.required_start_date || null,
    d.special_instructions?.trim() || null,
    d.requested_changes?.trim() || null,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: "client_site_request_created",
    entityType: "client_site_request",
    entityId: reqId,
    newValue: { clientId: ctx.clientId, request_type: d.request_type, site_name: d.site_name },
  });

  return c.json({ id: reqId, status: "submitted" }, 201);
});

clientCommercialRoutes.get("/sites/:siteId", requireClientPerm("client.sites.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.param("siteId") ?? "";
  if (!siteId || !await assertSiteAllowed(ctx, siteId)) return c.json({ error: "Forbidden for this site" }, 403);

  const site = await db
    .prepare(
      `SELECT s.id, s.site_code, s.name, s.address, s.city, s.state, s.pincode,
              s.geofence_radius_m, s.required_guards, s.required_supervisors,
              s.security_instructions, s.emergency_contacts, s.status, s.created_at,
              u.full_name as supervisor_name, u.phone as supervisor_phone
       FROM client_sites s
       LEFT JOIN users u ON u.id = s.supervisor_id
       WHERE s.id = ? AND s.client_id = ?`,
    )
    .get(siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  const deployments = await db
    .prepare(
      `SELECT d.id, d.designation, d.shift_start, d.shift_end, d.start_date, d.end_date, d.status,
              e.id as employee_id, e.employee_code, e.full_name, e.designation as employee_designation, e.photo_url
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       WHERE d.site_id = ? AND d.status = 'active'
       ORDER BY d.designation DESC, e.full_name ASC`,
    )
    .all(siteId);

  const recentIncidents = await db
    .prepare(
      `SELECT id, incident_code, category as title, severity, status, created_at as occurred_at
       FROM incidents
       WHERE site_id = ? AND COALESCE(client_visible, 1) = 1
       ORDER BY created_at DESC
       LIMIT 10`,
    )
    .all(siteId);

  const today = new Date().toISOString().slice(0, 10);
  const attendanceToday = await db
    .prepare(
      `SELECT type, validation_status, COUNT(*) as count
       FROM attendance
       WHERE site_id = ? AND substr(recorded_at, 1, 10) = ?
       GROUP BY type, validation_status`,
    )
    .all(siteId, today);

  return c.json({ site, deployments, recentIncidents, attendanceToday });
});

// ─── Module 04: Deployment Requests ──────────────────────────────────────────

clientCommercialRoutes.get("/deployment-requests", requireClientPerm("client.requests.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const scopeClause = ctx.clientId ? "dr.client_id = ?" : "dr.created_by = ?";
  const scopeParam = ctx.clientId || actor.id;

  const rows = (await db
    .prepare(
      `SELECT dr.*,
              l.status as lead_status,
              (SELECT ss.status FROM site_surveys ss WHERE ss.deployment_request_id = dr.id ORDER BY ss.created_at DESC LIMIT 1) as survey_status,
              (SELECT ss.review_status FROM site_surveys ss WHERE ss.deployment_request_id = dr.id ORDER BY ss.created_at DESC LIMIT 1) as survey_review_status,
              (SELECT q.status FROM quotations q WHERE q.deployment_request_id = dr.id AND q.status != 'draft' AND q.approval_status = 'approved' ORDER BY q.version_number DESC, q.created_at DESC LIMIT 1) as quote_status,
              (SELECT ct.status FROM contracts ct WHERE ct.deployment_request_id = dr.id ORDER BY ct.created_at DESC LIMIT 1) as contract_status,
              (SELECT COUNT(*) FROM deployments d WHERE d.deployment_request_id = dr.id AND d.status = 'active') as active_deployments_count,
              (SELECT COUNT(*) FROM quotations q WHERE q.deployment_request_id = dr.id AND q.status != 'draft' AND q.approval_status = 'approved') as quotation_count
       FROM deployment_requests dr
       LEFT JOIN leads l ON l.id = dr.lead_id
       WHERE ${scopeClause}
       ORDER BY dr.created_at DESC`,
    )
    .all(scopeParam)) as Array<Record<string, any>>;

  const requests = rows.map((r) => ({
    ...r,
    supporting_attachments: JSON.parse(String(r.supporting_attachments || "[]")),
    additional_services: JSON.parse(String(r.additional_services || "[]")),
    customer_status: deriveSynchronizedCustomerStatus({
      ...r,
      dr_status: r.status,
    }),
  }));

  return c.json({ requests });
});

const createDeploymentReqSchema = z.object({
  service_type: z.string().min(2).max(120).default("Manned Guarding"),
  industry_type: z.string().min(2).max(100).default("Corporate & Commercial"),
  organization_name: z.string().min(2).max(160).optional(),
  contact_name: z.string().min(2).max(120),
  contact_email: z.string().email(),
  contact_phone: z.string().min(6).max(30),
  location_address: z.string().min(4).max(400),
  city: z.string().min(2).max(100),
  state: z.string().min(2).max(100),
  pincode: z.string().min(4).max(20),
  guards_required: z.coerce.number().int().min(0).max(500).default(0),
  supervisors_required: z.coerce.number().int().min(0).max(100).default(0),
  guards_not_sure: z.boolean().default(false),
  gender_preference: z.enum(["any", "male", "female"]).default("any"),
  shift_duration_hours: z.coerce.number().int().min(4).max(24).default(8),
  shift_type: z.string().min(2).max(80).default("24x7 (3 Shifts × 8 Hours)"),
  coverage_notes: z.string().max(1000).optional().nullable(),
  start_date: z.string().min(4),
  contract_months: z.coerce.number().int().min(1).max(120).default(12),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  training_requirements: z.string().max(500).optional().nullable(),
  additional_services: z.array(z.string()).default([]),
  site_requirements: z.string().max(1500).optional().nullable(),
  access_instructions: z.string().max(1000).optional().nullable(),
  supporting_attachments: z.array(z.object({ name: z.string(), url: z.string() })).default([]),
});

clientCommercialRoutes.post("/deployment-requests", requireClientPerm("client.requests.create"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = createDeploymentReqSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const recentDup = await db
    .prepare(
      `SELECT id, request_code FROM deployment_requests
       WHERE created_by = ?
         AND LOWER(location_address) = LOWER(?)
         AND LOWER(city) = LOWER(?)
         AND start_date = ?
         AND created_at >= ?
       LIMIT 1`,
    )
    .get(
      actor.id,
      d.location_address.trim(),
      d.city.trim(),
      d.start_date,
      new Date(Date.now() - 10 * 60_000).toISOString(),
    ) as { id: string; request_code: string } | undefined;

  if (recentDup) {
    return c.json(
      { error: `Duplicate submission detected (already submitted as ${recentDup.request_code}).` },
      409,
    );
  }

  const clientRow = ctx.clientId
    ? ((await db.prepare(`SELECT name FROM clients WHERE id = ?`).get(ctx.clientId)) as { name: string } | undefined)
    : undefined;

  const reqId = id("dr_");
  const reqCode = `DR-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const isProspectSubmission = Boolean(ctx.isProspect || !ctx.clientId);
  const orgName = (d.organization_name || clientRow?.name || `${d.contact_name.trim()} Enterprise`).trim();
  const guardsCount = d.guards_not_sure ? 0 : d.guards_required;
  const supervisorsCount = d.guards_not_sure ? 0 : d.supervisors_required;
  const ts = nowIso();
  let leadId: string | null = null;
  let leadCode: string | null = null;

  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO deployment_requests (
         id, request_code, client_id, status, customer_status, is_promoted,
         service_type, priority, guards_not_sure, supporting_attachments,
         industry_type, organization_name, contact_name, contact_email, contact_phone,
         location_address, city, state, pincode,
         guards_required, supervisors_required, gender_preference, shift_duration_hours,
         shift_type, coverage_notes, start_date, contract_months, training_requirements,
         additional_services, site_requirements, access_instructions, created_by, created_at, updated_at
       ) VALUES (?, ?, ?, 'submitted', 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      reqId,
      reqCode,
      ctx.clientId || null,
      isProspectSubmission ? 0 : 1,
      d.service_type.trim(),
      d.priority,
      d.guards_not_sure ? 1 : 0,
      JSON.stringify(d.supporting_attachments),
      d.industry_type.trim(),
      orgName,
      d.contact_name.trim(),
      d.contact_email.trim(),
      d.contact_phone.trim(),
      d.location_address.trim(),
      d.city.trim(),
      d.state.trim(),
      d.pincode.trim(),
      guardsCount,
      supervisorsCount,
      d.gender_preference,
      d.shift_duration_hours,
      d.shift_type.trim(),
      d.coverage_notes?.trim() || null,
      d.start_date,
      d.contract_months,
      d.training_requirements?.trim() || null,
      JSON.stringify(d.additional_services),
      d.site_requirements?.trim() || null,
      d.access_instructions?.trim() || null,
      actor.id,
      ts,
      ts,
    );

    if (isProspectSubmission) {
      leadId = id("lead_");
      leadCode = `LD-${id("").slice(0, 6).toUpperCase()}`;
      const manpowerEst = Math.max(1, guardsCount + supervisorsCount);
      await db.prepare(
        `INSERT INTO leads (
           id, lead_code, name, organization, phone, email, service_requirement,
           industry, location, estimated_manpower, source, priority, status,
           assigned_to, notes, deployment_request_id, customer_user_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Client Portal', ?, 'new', NULL, ?, ?, ?, ?, ?)`,
      ).run(
        leadId,
        leadCode,
        d.contact_name.trim(),
        orgName,
        d.contact_phone.trim(),
        d.contact_email.trim(),
        `${d.service_type.trim()} (${d.guards_not_sure ? "Need Consultation" : `${guardsCount}G/${supervisorsCount}S`})`,
        d.industry_type.trim(),
        `${d.location_address.trim()}, ${d.city.trim()}, ${d.state.trim()} - ${d.pincode.trim()}`,
        manpowerEst,
        d.priority,
        d.site_requirements?.trim() || d.coverage_notes?.trim() || null,
        reqId,
        actor.id,
        ts,
        ts,
      );
      await db.prepare(`UPDATE deployment_requests SET lead_id = ? WHERE id = ?`).run(leadId, reqId);
    }
  })();

  await notifyRole("sales_manager", {
    title: isProspectSubmission ? "New Client Portal Lead & Deployment Request" : "New Active Client Deployment Request",
    body: `${reqCode} from ${orgName} (${d.city.trim()}, ${d.state.trim()})`,
    category: "deployment_request",
    meta: { deploymentRequestId: reqId, requestCode: reqCode, leadId, leadCode },
  });

  if (!isProspectSubmission) {
    await notifyRole("operations_manager", {
      title: "Client Deployment Request Submitted",
      body: `${reqCode} from ${orgName} awaiting operational review`,
      category: "deployment_request",
      meta: { deploymentRequestId: reqId, requestCode: reqCode },
    });
  }

  await auditExtended({
    actorUserId: actor.id,
    action: "client_deployment_request_submitted",
    entityType: "deployment_request",
    entityId: reqId,
    newValue: {
      request_code: reqCode,
      clientId: ctx.clientId,
      isProspect: isProspectSubmission,
      leadId,
      leadCode,
      guards: guardsCount,
    },
  });

  return c.json(
    {
      id: reqId,
      request_code: reqCode,
      lead_id: leadId,
      lead_code: leadCode,
      status: "submitted",
      customer_status: "submitted",
    },
    201,
  );
});

clientCommercialRoutes.get("/deployment-requests/:id", requireClientPerm("client.requests.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const reqId = c.req.param("id");
  const scopeClause = ctx.clientId ? "dr.client_id = ?" : "dr.created_by = ?";
  const scopeParam = ctx.clientId || actor.id;

  const request = (await db
    .prepare(
      `SELECT dr.*,
              l.status as lead_status
       FROM deployment_requests dr
       LEFT JOIN leads l ON l.id = dr.lead_id
       WHERE dr.id = ? AND ${scopeClause}`,
    )
    .get(reqId, scopeParam)) as Record<string, any> | undefined;
  if (!request) return c.json({ error: "Deployment request not found" }, 404);

  const surveys = (await db
    .prepare(
      `SELECT id, survey_code, status, review_status, scheduled_at, completed_at, recommended_guards, recommended_supervisors, recommendations
       FROM site_surveys
       WHERE deployment_request_id = ?
       ORDER BY created_at DESC`,
    )
    .all(reqId)) as Array<Record<string, any>>;

  const quotations = (await db
    .prepare(
      `SELECT id, quote_code, version_number, service_title, monthly_total, contract_total, amount, currency, valid_until, status, created_at
       FROM quotations
       WHERE deployment_request_id = ? AND status != 'draft' AND approval_status = 'approved'
       ORDER BY version_number DESC, created_at DESC`,
    )
    .all(reqId)) as Array<Record<string, any>>;

  const contracts = (await db
    .prepare(
      `SELECT id, contract_code, title, status, start_date, end_date, created_at
       FROM contracts
       WHERE deployment_request_id = ?
       ORDER BY created_at DESC`,
    )
    .all(reqId)) as Array<Record<string, any>>;

  const deployments = (await db
    .prepare(
      `SELECT d.id, d.deployment_code, d.status, d.start_date, cs.name as site_name
       FROM deployments d
       LEFT JOIN client_sites cs ON cs.id = d.site_id
       WHERE d.deployment_request_id = ?
       ORDER BY d.created_at DESC`,
    )
    .all(reqId)) as Array<Record<string, any>>;

  const history = (await db
    .prepare(
      `SELECT id, action, created_at
       FROM audit_logs
       WHERE entity_type = 'deployment_request' AND entity_id = ?
       ORDER BY created_at DESC
       LIMIT 20`,
    )
    .all(reqId)) as Array<Record<string, any>>;

  const activeDeploymentsCount = deployments.filter((d) => d.status === "active").length;
  const customerStatus = deriveSynchronizedCustomerStatus({
    dr_status: request.status,
    lead_status: request.lead_status,
    survey_status: surveys[0]?.status,
    survey_review_status: surveys[0]?.review_status,
    quote_status: quotations[0]?.status,
    contract_status: contracts[0]?.status,
    active_deployments_count: activeDeploymentsCount,
  });

  return c.json({
    request: {
      ...request,
      supporting_attachments: JSON.parse(String(request.supporting_attachments || "[]")),
      additional_services: JSON.parse(String(request.additional_services || "[]")),
      customer_status: customerStatus,
    },
    surveys,
    quotations,
    contracts,
    deployments,
    history,
  });
});

// ─── Module 05: Quotations ───────────────────────────────────────────────────

clientCommercialRoutes.get("/quotations", requireClientPerm("client.quotations.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const quotations = await db
    .prepare(
      `SELECT q.id, q.quote_code, q.version_number, q.deployment_request_id, q.quotation_date,
              q.service_title, q.service_start_date, q.contract_months, q.billing_cycle,
              q.subtotal, q.discount_type, q.discount_value, q.discount_amount,
              q.taxable_amount, q.tax_treatment, q.tax_rate, q.tax_amount,
              q.monthly_total, q.contract_total, q.amount, q.currency, q.valid_until,
              q.payment_terms, q.service_terms, q.notes, q.customer_response_notes,
              q.line_items, q.status, q.approval_status, q.created_at,
              dr.request_code, dr.organization_name, dr.city, dr.state,
              se.full_name as sales_executive_name
       FROM quotations q
       JOIN deployment_requests dr ON dr.id = q.deployment_request_id
       LEFT JOIN users se ON se.id = q.sales_executive_id
       WHERE dr.client_id = ?
         AND q.status != 'draft'
         AND q.approval_status = 'approved'
       ORDER BY q.created_at DESC`,
    )
    .all(ctx.clientId);

  return c.json({ quotations });
});

clientCommercialRoutes.get("/quotations/:id", requireClientPerm("client.quotations.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const quoteId = c.req.param("id");
  const quotation = await db
    .prepare(
      `SELECT q.id, q.quote_code, q.version_number, q.deployment_request_id, q.quotation_date,
              q.service_title, q.service_start_date, q.contract_months, q.billing_cycle,
              q.subtotal, q.discount_type, q.discount_value, q.discount_amount,
              q.taxable_amount, q.tax_treatment, q.tax_rate, q.tax_amount,
              q.monthly_total, q.contract_total, q.amount, q.currency, q.valid_until,
              q.payment_terms, q.service_terms, q.notes, q.customer_response_notes,
              q.line_items, q.status, q.approval_status, q.created_at,
              dr.request_code, dr.organization_name, dr.location_address, dr.city, dr.state, dr.pincode,
              dr.contact_name, dr.contact_email, dr.contact_phone,
              se.full_name as sales_executive_name, se.email as sales_executive_email
       FROM quotations q
       JOIN deployment_requests dr ON dr.id = q.deployment_request_id
       LEFT JOIN users se ON se.id = q.sales_executive_id
       WHERE q.id = ? AND dr.client_id = ? AND q.status != 'draft' AND q.approval_status = 'approved'`,
    )
    .get(quoteId, ctx.clientId);

  if (!quotation) return c.json({ error: "Quotation not found" }, 404);
  return c.json({ quotation });
});

const quoteResponseSchema = z.object({
  action: z.enum(["accept", "reject", "request_revision"]),
  notes: z.string().max(1000).optional().nullable(),
});

clientCommercialRoutes.post("/quotations/:id/respond", requireClientPerm("client.quotations.respond"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const quoteId = c.req.param("id");
  const parsed = quoteResponseSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { action, notes } = parsed.data;

  const quote = await db
    .prepare(
      `SELECT q.id, q.status, q.approval_status, q.quote_code
       FROM quotations q
       JOIN deployment_requests dr ON dr.id = q.deployment_request_id
       WHERE q.id = ? AND dr.client_id = ?`,
    )
    .get(quoteId, ctx.clientId) as { id: string; status: string; approval_status: string; quote_code: string } | undefined;

  if (!quote || quote.status === "draft" || quote.approval_status !== "approved") {
    return c.json({ error: "Issued quotation not found" }, 404);
  }
  if (!["sent", "revision_requested"].includes(quote.status)) {
    return c.json({ error: `Quotation in status '${quote.status}' cannot be responded to` }, 400);
  }

  const nextStatus = action === "accept" ? "accepted" : action === "reject" ? "rejected" : "revision_requested";
  await db.prepare(
    `UPDATE quotations
     SET status = ?, customer_response_notes = COALESCE(?, customer_response_notes), updated_at = ?
     WHERE id = ?`,
  ).run(nextStatus, notes?.trim() || null, nowIso(), quoteId);

  await auditExtended({
    actorUserId: actor.id,
    action: `client_quotation_${action}`,
    entityType: "quotation",
    entityId: quoteId,
    previousValue: { status: quote.status },
    newValue: { status: nextStatus, notes },
  });

  return c.json({ ok: true, status: nextStatus });
});

// ─── Module 06: Contracts & Renewals ─────────────────────────────────────────

clientCommercialRoutes.get("/contracts", requireClientPerm("client.contracts.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const contracts = await db
    .prepare(
      `SELECT ct.*, se.full_name as sales_executive_name
       FROM contracts ct
       LEFT JOIN users se ON se.id = ct.sales_executive_id
       WHERE ct.client_id = ? AND ct.status != 'draft'
       ORDER BY ct.created_at DESC`,
    )
    .all(ctx.clientId);

  const renewals = await db
    .prepare(
      `SELECT cr.*, ct.contract_code, ct.end_date
       FROM contract_renewals cr
       JOIN contracts ct ON ct.id = cr.contract_id
       WHERE cr.client_id = ?
       ORDER BY cr.created_at DESC`,
    )
    .all(ctx.clientId);

  return c.json({ contracts, renewals });
});

clientCommercialRoutes.get("/contracts/:id", requireClientPerm("client.contracts.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const contractId = c.req.param("id");
  const contract = await db
    .prepare(
      `SELECT ct.*, se.full_name as sales_executive_name
       FROM contracts ct
       LEFT JOIN users se ON se.id = ct.sales_executive_id
       WHERE ct.id = ? AND ct.client_id = ? AND ct.status != 'draft'`,
    )
    .get(contractId, ctx.clientId);
  if (!contract) return c.json({ error: "Contract not found" }, 404);
  return c.json({ contract });
});

const renewalRequestSchema = z.object({
  proposed_amount: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

clientCommercialRoutes.post("/contracts/:id/renew", requireClientPerm("client.contracts.respond"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const contractId = c.req.param("id");
  const parsed = renewalRequestSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const contract = await db
    .prepare(`SELECT id, contract_code, amount, status FROM contracts WHERE id = ? AND client_id = ? AND status != 'draft'`)
    .get(contractId, ctx.clientId) as { id: string; contract_code: string; amount: number; status: string } | undefined;
  if (!contract) return c.json({ error: "Contract not found" }, 404);

  const existing = await db
    .prepare(`SELECT id FROM contract_renewals WHERE contract_id = ? AND renewal_status IN ('upcoming', 'client_requested')`)
    .get(contractId) as { id: string } | undefined;
  if (existing) {
    await db.prepare(
      `UPDATE contract_renewals SET renewal_status = 'client_requested', proposed_amount = COALESCE(?, proposed_amount), notes = COALESCE(?, notes), updated_at = ? WHERE id = ?`,
    ).run(parsed.data.proposed_amount ?? contract.amount, parsed.data.notes?.trim() || null, nowIso(), existing.id);
    return c.json({ id: existing.id, renewal_status: "client_requested" });
  }

  const rid = id("ren_");
  await db.prepare(
    `INSERT INTO contract_renewals (id, contract_id, client_id, responsible_user_id, renewal_status, proposed_amount, notes)
     VALUES (?, ?, ?, ?, 'client_requested', ?, ?)`,
  ).run(rid, contractId, ctx.clientId, actor.id, parsed.data.proposed_amount ?? contract.amount, parsed.data.notes?.trim() || null);

  await auditExtended({
    actorUserId: actor.id,
    action: "client_contract_renewal_requested",
    entityType: "contract",
    entityId: contractId,
    newValue: { renewalId: rid, notes: parsed.data.notes },
  });

  return c.json({ id: rid, renewal_status: "client_requested" }, 201);
});
