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

  // 1. Original customer security requests (shown immediately upon submission, linked to DR once qualified)
  const srScopeClause = ctx.clientId ? "(sr.client_id = ? OR sr.user_id = ? OR sr.created_by = ?)" : "(sr.user_id = ? OR sr.created_by = ?)";
  const srParams = ctx.clientId ? [ctx.clientId, actor.id, actor.id] : [actor.id, actor.id];

  const srRows = (await db
    .prepare(
      `SELECT sr.id, sr.request_code, sr.service_type, sr.industry_type, sr.company_name,
              sr.service_location, sr.city, sr.state, sr.pincode,
              sr.guards_required, sr.supervisors_required, sr.guards_not_sure,
              sr.expected_start_date, sr.expected_duration_months, sr.approval_status,
              sr.customer_status as stored_customer_status, COALESCE(sr.deployment_request_id, l.converted_request_id) as deployment_request_id,
              sr.supporting_attachments, sr.created_at, sr.updated_at,
              l.status as lead_status, l.assigned_to as lead_assigned_to,
              dr.status as dr_status, dr.request_code as dr_request_code,
              dr.guards_required as dr_guards_required, dr.supervisors_required as dr_supervisors_required,
              dr.start_date as dr_start_date,
              (SELECT ss.status FROM site_surveys ss WHERE ss.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) ORDER BY ss.created_at DESC LIMIT 1) as survey_status,
              (SELECT ss.review_status FROM site_surveys ss WHERE ss.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) ORDER BY ss.created_at DESC LIMIT 1) as survey_review_status,
              (SELECT q.status FROM quotations q WHERE q.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) AND q.status != 'draft' AND q.approval_status = 'approved' ORDER BY q.version_number DESC, q.created_at DESC LIMIT 1) as quote_status,
              (SELECT ct.status FROM contracts ct WHERE ct.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) ORDER BY ct.created_at DESC LIMIT 1) as contract_status,
              (SELECT COUNT(*) FROM deployments d WHERE (
                  SELECT linked_contract.deployment_request_id
                  FROM contracts linked_contract
                  WHERE linked_contract.id = d.contract_id
                ) = COALESCE(sr.deployment_request_id, l.converted_request_id) AND d.status = 'active') as active_deployments_count,
              (SELECT COUNT(*) FROM quotations q WHERE q.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) AND q.status != 'draft' AND q.approval_status = 'approved') as quotation_count
       FROM service_requests sr
       LEFT JOIN leads l ON l.id = COALESCE(
           sr.lead_id,
           (
             SELECT legacy_lead.id
             FROM leads legacy_lead
             WHERE legacy_lead.service_request_id = sr.id
             ORDER BY legacy_lead.created_at DESC, legacy_lead.id DESC
             LIMIT 1
           )
         )
       LEFT JOIN deployment_requests dr ON dr.id = COALESCE(sr.deployment_request_id, l.converted_request_id)
       WHERE ${srScopeClause}
         AND COALESCE(sr.approval_status, 'pending') != 'cancelled'
       ORDER BY sr.updated_at DESC, sr.created_at DESC`,
    )
    .all(...srParams)) as Array<Record<string, any>>;

  const linkedDrIds = new Set(srRows.map((r) => r.deployment_request_id).filter(Boolean));

  // 2. Direct & public-website deployment requests scoped cleanly to the authenticated client/prospect
  const drWhere = ctx.clientId
    ? "(dr.client_id = ? OR dr.created_by = ? OR l.customer_user_id = ?)"
    : "(dr.created_by = ? OR l.customer_user_id = ?)";
  const drWhereParams = ctx.clientId ? [ctx.clientId, actor.id, actor.id] : [actor.id, actor.id];
  const drRows = (await db
    .prepare(
      `SELECT dr.*,
              l.status as lead_status, l.assigned_to as lead_assigned_to,
              (SELECT ss.status FROM site_surveys ss WHERE ss.deployment_request_id = dr.id ORDER BY ss.created_at DESC LIMIT 1) as survey_status,
              (SELECT ss.review_status FROM site_surveys ss WHERE ss.deployment_request_id = dr.id ORDER BY ss.created_at DESC LIMIT 1) as survey_review_status,
              (SELECT q.status FROM quotations q WHERE q.deployment_request_id = dr.id AND q.status != 'draft' AND q.approval_status = 'approved' ORDER BY q.version_number DESC, q.created_at DESC LIMIT 1) as quote_status,
              (SELECT ct.status FROM contracts ct WHERE ct.deployment_request_id = dr.id ORDER BY ct.created_at DESC LIMIT 1) as contract_status,
              (SELECT COUNT(*) FROM deployments d WHERE (
                SELECT linked_contract.deployment_request_id
                FROM contracts linked_contract
                WHERE linked_contract.id = d.contract_id
              ) = dr.id AND d.status = 'active') as active_deployments_count,
              (SELECT COUNT(*) FROM quotations q WHERE q.deployment_request_id = dr.id AND q.status != 'draft' AND q.approval_status = 'approved') as quotation_count
       FROM deployment_requests dr
       LEFT JOIN leads l ON l.id = dr.lead_id
       WHERE ${drWhere}
       ORDER BY dr.updated_at DESC, dr.created_at DESC`,
    )
    .all(...drWhereParams)) as Array<Record<string, any>>;

  const mappedSr = srRows.map((r) => ({
    id: r.id,
    request_code: r.request_code,
    deployment_request_id: r.deployment_request_id || null,
    dr_request_code: r.dr_request_code || null,
    service_type: r.service_type || "Security Services",
    location_address: r.service_location || "",
    city: r.city || "—",
    state: r.state || "",
    guards_required: r.dr_guards_required ?? r.guards_required ?? 0,
    supervisors_required: r.dr_supervisors_required ?? r.supervisors_required ?? 0,
    guards_not_sure: Boolean(r.guards_not_sure),
    start_date: r.dr_start_date || r.expected_start_date || "TBD",
    quotation_count: Number(r.quotation_count || 0),
    quote_status: r.quote_status || null,
    updated_at: r.updated_at || r.created_at,
    created_at: r.created_at,
    customer_status: deriveSynchronizedCustomerStatus({
      ...r,
      customer_status: r.stored_customer_status,
    }),
  }));

  const mappedDr = drRows
    .filter((r) => !linkedDrIds.has(r.id))
    .map((r) => ({
      id: r.id,
      request_code: r.request_code,
      deployment_request_id: r.id,
      dr_request_code: r.request_code,
      service_type: r.service_type || r.industry_type || "Deployment Request",
      location_address: r.location_address || "",
      city: r.city || "—",
      state: r.state || "",
      guards_required: r.guards_required ?? 0,
      supervisors_required: r.supervisors_required ?? 0,
      guards_not_sure: Boolean(r.guards_not_sure),
      start_date: r.start_date || "TBD",
      quotation_count: Number(r.quotation_count || 0),
      quote_status: r.quote_status || null,
      updated_at: r.updated_at || r.created_at,
      created_at: r.created_at,
      customer_status: deriveSynchronizedCustomerStatus({
        ...r,
        dr_id: r.id,
        dr_status: r.status,
      }),
    }));

  const requests = [...mappedSr, ...mappedDr].sort((a, b) =>
    String(b.updated_at || "").localeCompare(String(a.updated_at || "")),
  );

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
  if (["client_org_admin", "client_site_manager"].includes(actor.role)) {
    return c.json(
      {
        error:
          "Internal deployment requests can only be created by authorized RajCommando staff after lead qualification. Use Request Security Services on the Dashboard.",
      },
      403,
    );
  }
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
           assigned_to, message, deployment_request_id, customer_user_id, created_at, updated_at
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
        d.site_requirements?.trim() || d.coverage_notes?.trim() || `${d.service_type.trim()} request (${reqCode})`,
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
  }, c.get("user").organization_id);

  if (!isProspectSubmission) {
    await notifyRole("operations_manager", {
      title: "Client Deployment Request Submitted",
      body: `${reqCode} from ${orgName} awaiting operational review`,
      category: "deployment_request",
      meta: { deploymentRequestId: reqId, requestCode: reqCode },
    }, c.get("user").organization_id);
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

  const srScopeClause = ctx.clientId ? "(sr.client_id = ? OR sr.user_id = ? OR sr.created_by = ?)" : "(sr.user_id = ? OR sr.created_by = ?)";
  const srParams = ctx.clientId ? [reqId, ctx.clientId, actor.id, actor.id] : [reqId, actor.id, actor.id];
  let sr = (await db
    .prepare(
      `SELECT sr.*,
              COALESCE(sr.deployment_request_id, l.converted_request_id) as resolved_deployment_request_id,
              l.status as lead_status, l.assigned_to as lead_assigned_to
       FROM service_requests sr
       LEFT JOIN leads l ON l.id = COALESCE(
           sr.lead_id,
           (
             SELECT legacy_lead.id
             FROM leads legacy_lead
             WHERE legacy_lead.service_request_id = sr.id
             ORDER BY legacy_lead.created_at DESC, legacy_lead.id DESC
             LIMIT 1
           )
         )
       WHERE sr.id = ? AND ${srScopeClause}`,
    )
    .get(...srParams)) as Record<string, any> | undefined;

  if (!sr) {
    sr = (await db
      .prepare(
        `SELECT sr.*,
              COALESCE(sr.deployment_request_id, l.converted_request_id) as resolved_deployment_request_id,
              l.status as lead_status, l.assigned_to as lead_assigned_to
         FROM service_requests sr
         LEFT JOIN leads l ON l.id = COALESCE(
           sr.lead_id,
           (
             SELECT legacy_lead.id
             FROM leads legacy_lead
             WHERE legacy_lead.service_request_id = sr.id
             ORDER BY legacy_lead.created_at DESC, legacy_lead.id DESC
             LIMIT 1
           )
         )
         WHERE COALESCE(sr.deployment_request_id, l.converted_request_id) = ? AND ${srScopeClause}`,
      )
      .get(...srParams)) as Record<string, any> | undefined;
  }

  const drIdToLoad = sr?.resolved_deployment_request_id || sr?.deployment_request_id || (!sr ? reqId : null);
  const drScopeClause = ctx.clientId
    ? "(dr.client_id = ? OR dr.created_by = ? OR dr.id IN (SELECT deployment_request_id FROM leads WHERE customer_user_id = ? AND deployment_request_id IS NOT NULL))"
    : "(dr.created_by = ? OR dr.id IN (SELECT deployment_request_id FROM leads WHERE customer_user_id = ? AND deployment_request_id IS NOT NULL) OR dr.id IN (SELECT deployment_request_id FROM service_requests WHERE user_id = ? OR created_by = ?))";
  const drParams = ctx.clientId ? [drIdToLoad, ctx.clientId, actor.id, actor.id] : [drIdToLoad, actor.id, actor.id, actor.id, actor.id];
  const dr = drIdToLoad
    ? ((await db
        .prepare(
          sr
            ? `SELECT dr.*, l.status as lead_status, l.assigned_to as lead_assigned_to FROM deployment_requests dr LEFT JOIN leads l ON l.id = dr.lead_id WHERE dr.id = ?`
            : `SELECT dr.*, l.status as lead_status, l.assigned_to as lead_assigned_to FROM deployment_requests dr LEFT JOIN leads l ON l.id = dr.lead_id WHERE dr.id = ? AND ${drScopeClause}`,
        )
        .get(...(sr ? [drIdToLoad] : drParams))) as Record<string, any> | undefined)
    : undefined;

  if (!sr && !dr) return c.json({ error: "Deployment request not found" }, 404);

  const effectiveDrId = dr?.id || sr?.resolved_deployment_request_id || sr?.deployment_request_id || null;

  const surveys = effectiveDrId
    ? ((await db
        .prepare(
          `SELECT id, survey_code, status, review_status, scheduled_at, completed_at,
           CASE WHEN review_status = 'approved'
             THEN recommended_guards ELSE NULL END AS recommended_guards,
           CASE WHEN review_status = 'approved'
             THEN recommended_supervisors ELSE NULL END AS recommended_supervisors
           FROM site_surveys
           WHERE deployment_request_id = ?
           ORDER BY created_at DESC`,
        )
        .all(effectiveDrId)) as Array<Record<string, any>>)
    : [];

  const quotations = effectiveDrId
    ? ((await db
        .prepare(
          `SELECT id, quote_code, version_number, service_title, monthly_total, contract_total, amount, currency, valid_until, status, created_at
           FROM quotations
           WHERE deployment_request_id = ? AND status != 'draft' AND approval_status = 'approved'
           ORDER BY version_number DESC, created_at DESC`,
        )
        .all(effectiveDrId)) as Array<Record<string, any>>)
    : [];

  const contracts = effectiveDrId
    ? ((await db
        .prepare(
          `SELECT id, contract_code, contract_title as title, status, start_date, end_date, created_at
           FROM contracts
           WHERE deployment_request_id = ?
           ORDER BY created_at DESC`,
        )
        .all(effectiveDrId)) as Array<Record<string, any>>)
    : [];

  const deployments = effectiveDrId
    ? ((await db
        .prepare(
          `SELECT d.id, d.id as deployment_code, d.status, d.start_date, cs.name as site_name
           FROM deployments d
           LEFT JOIN client_sites cs ON cs.id = d.site_id
           WHERE (
                  SELECT linked_contract.deployment_request_id
                  FROM contracts linked_contract
                  WHERE linked_contract.id = d.contract_id
                ) = ?
           ORDER BY d.created_at DESC`,
        )
        .all(effectiveDrId)) as Array<Record<string, any>>)
    : [];

  const auditIds = [sr?.id, effectiveDrId].filter(Boolean) as string[];
  const history = auditIds.length
    ? ((await db
        .prepare(
          `SELECT id, action, created_at
           FROM audit_logs
           WHERE entity_id IN (${auditIds.map(() => "?").join(", ")})
           ORDER BY created_at DESC
           LIMIT 20`,
        )
        .all(...auditIds)) as Array<Record<string, any>>)
    : [];

  const activeDeploymentsCount = deployments.filter((d) => d.status === "active").length;
  const customerStatus = deriveSynchronizedCustomerStatus({
    approval_status: sr?.approval_status,
    customer_status: sr?.customer_status,
    deployment_request_id: effectiveDrId,
    dr_id: dr?.id,
    dr_status: dr?.status,
    lead_status: sr?.lead_status || dr?.lead_status,
    lead_assigned_to: sr?.lead_assigned_to || dr?.lead_assigned_to,
    survey_status: surveys[0]?.status,
    survey_review_status: surveys[0]?.review_status,
    quote_status: quotations[0]?.status,
    contract_status: contracts[0]?.status,
    active_deployments_count: activeDeploymentsCount,
  });

  const confirmedGuards =
    surveys[0]?.recommended_guards ?? null;
  const confirmedSupervisors =
    surveys[0]?.recommended_supervisors ?? null;

  return c.json({
    request: {
      id: sr?.id || dr?.id,
      request_code: sr?.request_code || dr?.request_code,
      dr_request_code: dr?.request_code || null,
      service_type: sr?.service_type || dr?.service_type || dr?.industry_type || "Security Services",
      industry_type: sr?.industry_type || dr?.industry_type || "",
      organization_name: sr?.company_name || dr?.organization_name || "",
      contact_name: sr?.contact_name || dr?.contact_name || "",
      contact_phone: sr?.contact_phone || dr?.contact_phone || "",
      contact_email: sr?.contact_email || dr?.contact_email || "",
      location_address: sr?.service_location || dr?.location_address || "",
      city: sr?.city || dr?.city || "",
      state: sr?.state || dr?.state || "",
      pincode: sr?.pincode || dr?.pincode || "",
      guards_required: sr?.guards_required ?? dr?.guards_required ?? 0,
      supervisors_required: sr?.supervisors_required ?? dr?.supervisors_required ?? 0,
      guards_not_sure: Boolean(sr?.guards_not_sure ?? dr?.guards_not_sure),
      confirmed_guards: confirmedGuards,
      confirmed_supervisors: confirmedSupervisors,
      shift_type: sr?.shift_requirements || dr?.shift_type || "",
      start_date: deployments[0]?.start_date || dr?.start_date || sr?.expected_start_date || "",
      expected_start_date: sr?.expected_start_date || dr?.start_date || "",
      contract_months: sr?.expected_duration_months || dr?.contract_months || 12,
      site_requirements: sr?.description || dr?.site_requirements || "",
      supporting_attachments: JSON.parse(String(sr?.supporting_attachments || dr?.supporting_attachments || "[]")),
      created_at: sr?.created_at || dr?.created_at,
      updated_at: dr?.updated_at || sr?.updated_at || sr?.created_at,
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
  const quotationScope = ctx.isProspect
    ? `EXISTS (
        SELECT 1 FROM service_requests sr
        WHERE (sr.user_id = ? OR sr.created_by = ?)
          AND (
            sr.deployment_request_id = dr.id
            OR EXISTS (
              SELECT 1 FROM leads l
              WHERE (l.id = sr.lead_id OR l.service_request_id = sr.id)
                AND l.converted_request_id = dr.id
            )
          )
      )`
    : "dr.client_id = ?";
  const quotationParams = ctx.isProspect
    ? [c.get("user").id, c.get("user").id]
    : [ctx.clientId];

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
       WHERE ${quotationScope}
         AND q.status != 'draft'
         AND q.approval_status = 'approved'
       ORDER BY q.created_at DESC`,
    )
    .all(...quotationParams);

  return c.json({ quotations });
});

clientCommercialRoutes.get("/quotations/:id", requireClientPerm("client.quotations.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const quotationScope = ctx.isProspect
    ? `EXISTS (
        SELECT 1 FROM service_requests sr
        WHERE (sr.user_id = ? OR sr.created_by = ?)
          AND (
            sr.deployment_request_id = dr.id
            OR EXISTS (
              SELECT 1 FROM leads l
              WHERE (l.id = sr.lead_id OR l.service_request_id = sr.id)
                AND l.converted_request_id = dr.id
            )
          )
      )`
    : "dr.client_id = ?";
  const quotationParams = ctx.isProspect
    ? [c.get("user").id, c.get("user").id]
    : [ctx.clientId];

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
       WHERE q.id = ? AND ${quotationScope} AND q.status != 'draft' AND q.approval_status = 'approved'`,
    )
    .get(quoteId, ...quotationParams);

  if (!quotation) return c.json({ error: "Quotation not found" }, 404);
  return c.json({ quotation });
});

const quoteResponseSchema = z.object({
  action: z.enum(["accept", "reject", "request_revision"]),
  notes: z.string().max(1000).optional().nullable(),
});

clientCommercialRoutes.post("/quotations/:id/respond", requireClientPerm("client.quotations.respond"), async (c) => {
  const ctx = c.get("clientCtx");
  const quotationScope = ctx.isProspect
    ? `EXISTS (
        SELECT 1 FROM service_requests sr
        WHERE (sr.user_id = ? OR sr.created_by = ?)
          AND (
            sr.deployment_request_id = dr.id
            OR EXISTS (
              SELECT 1 FROM leads l
              WHERE (l.id = sr.lead_id OR l.service_request_id = sr.id)
                AND l.converted_request_id = dr.id
            )
          )
      )`
    : "dr.client_id = ?";
  const quotationParams = ctx.isProspect
    ? [c.get("user").id, c.get("user").id]
    : [ctx.clientId];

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
       WHERE q.id = ? AND ${quotationScope}`,
    )
    .get(quoteId, ...quotationParams) as { id: string; status: string; approval_status: string; quote_code: string } | undefined;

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

  const contractScope = ctx.isProspect
    ? `EXISTS (
        SELECT 1 FROM service_requests sr
        WHERE (sr.user_id = ? OR sr.created_by = ?)
          AND (
            sr.deployment_request_id = ct.deployment_request_id
            OR EXISTS (
              SELECT 1 FROM leads l
              WHERE (l.id = sr.lead_id OR l.service_request_id = sr.id)
                AND l.converted_request_id = ct.deployment_request_id
            )
          )
      )`
    : "ct.client_id = ?";

  const contractParams = ctx.isProspect
    ? [c.get("user").id, c.get("user").id]
    : [ctx.clientId];

  const contracts = await db
    .prepare(
      `SELECT ct.id, ct.contract_code, ct.contract_title,
              ct.start_date, ct.end_date, ct.amount,
              ct.status, ct.approval_status, ct.signing_status,
              ct.billing_cycle, ct.notice_period_days,
              ct.guards_count, ct.supervisors_count,
              ct.payment_terms,
              ct.version_number, ct.company_name,
              ct.contract_type, ct.service_type,
              ct.service_location, ct.billing_address,
              ct.contract_months, ct.line_items,
              ct.subtotal, ct.discount_amount,
              ct.taxable_amount, ct.tax_rate, ct.tax_amount,
              ct.monthly_amount, ct.contract_value,
              ct.scope_of_services, ct.duty_hours,
              ct.service_obligations,
              ct.attendance_requirements,
              ct.replacement_policy,
              ct.client_responsibilities,
              ct.agency_responsibilities,
              ct.sla_requirements,
              ct.termination_conditions,
              ct.renewal_conditions,
              ct.additional_terms,
              ct.customer_rep_name,
              ct.customer_rep_designation,
              ct.company_rep_name,
              ct.company_rep_designation,
              ct.customer_signed_at,
              ct.company_signed_at,
              se.full_name as sales_executive_name
       FROM contracts ct
       LEFT JOIN users se ON se.id = ct.sales_executive_id
       WHERE ${contractScope}
       AND ct.approval_status = 'approved'
       AND ct.status IN ('sent_for_signature', 'signed', 'active')
       ORDER BY ct.created_at DESC`,
    )
    .all(...contractParams);

  const renewals = ctx.isProspect ? [] : await db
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

  const contractScope = ctx.isProspect
    ? `EXISTS (
        SELECT 1 FROM service_requests sr
        WHERE (sr.user_id = ? OR sr.created_by = ?)
          AND (
            sr.deployment_request_id = ct.deployment_request_id
            OR EXISTS (
              SELECT 1 FROM leads l
              WHERE (l.id = sr.lead_id OR l.service_request_id = sr.id)
                AND l.converted_request_id = ct.deployment_request_id
            )
          )
      )`
    : "ct.client_id = ?";

  const contractParams = ctx.isProspect
    ? [c.get("user").id, c.get("user").id]
    : [ctx.clientId];

  const contractId = c.req.param("id");
  const contract = await db
    .prepare(
      `SELECT ct.id, ct.contract_code, ct.contract_title,
              ct.start_date, ct.end_date, ct.amount,
              ct.status, ct.approval_status, ct.signing_status,
              ct.billing_cycle, ct.notice_period_days,
              ct.guards_count, ct.supervisors_count,
              ct.payment_terms,
              ct.version_number, ct.company_name,
              ct.contract_type, ct.service_type,
              ct.service_location, ct.billing_address,
              ct.contract_months, ct.line_items,
              ct.subtotal, ct.discount_amount,
              ct.taxable_amount, ct.tax_rate, ct.tax_amount,
              ct.monthly_amount, ct.contract_value,
              ct.scope_of_services, ct.duty_hours,
              ct.service_obligations,
              ct.attendance_requirements,
              ct.replacement_policy,
              ct.client_responsibilities,
              ct.agency_responsibilities,
              ct.sla_requirements,
              ct.termination_conditions,
              ct.renewal_conditions,
              ct.additional_terms,
              ct.customer_rep_name,
              ct.customer_rep_designation,
              ct.company_rep_name,
              ct.company_rep_designation,
              ct.customer_signed_at,
              ct.company_signed_at,
              se.full_name as sales_executive_name
       FROM contracts ct
       LEFT JOIN users se ON se.id = ct.sales_executive_id
       WHERE ct.id = ? AND ${contractScope}
       AND ct.approval_status = 'approved'
       AND ct.status IN ('sent_for_signature', 'signed', 'active')`,
    )
    .get(contractId, ...contractParams);
  if (!contract) return c.json({ error: "Contract not found" }, 404);
  return c.json({ contract });
});


clientCommercialRoutes.post(
  "/contracts/:id/sign",
  requireClientPerm("client.contracts.read"),
  async (c) => {
    const actor = c.get("user");
    const ctx = c.get("clientCtx");
    const contractId = c.req.param("id");
    const body = await c.req.json().catch(() => null);

    const parsed = z.object({
      signerName: z.string().trim().min(2).max(150),
      consent: z.literal(true),
      version: z.number().int().positive(),
    }).safeParse(body);

    if (!parsed.success) {
      return c.json({ error: "Name, agreement version and consent are required" }, 400);
    }

    const result = await db.transaction(async () => {
      const contract = await db.prepare(`
        SELECT ct.* FROM contracts ct
        WHERE ct.id = ?
          AND EXISTS (
            SELECT 1 FROM service_requests sr
            WHERE (sr.user_id = ? OR sr.created_by = ?)
              AND (
                sr.deployment_request_id = ct.deployment_request_id
                OR EXISTS (
                  SELECT 1 FROM leads l
                  WHERE (l.id = sr.lead_id OR l.service_request_id = sr.id)
                    AND l.converted_request_id = ct.deployment_request_id
                )
              )
          )
        FOR UPDATE
      `).get(contractId, actor.id, actor.id) as any;

      if (!contract) return "not_found";

      if (
        contract.status !== "sent_for_signature" ||
        contract.approval_status !== "approved" ||
        contract.customer_signed_at ||
        Number(contract.version_number) !== parsed.data.version
      ) return "conflict";

      if (!ctx.isProspect && contract.client_id !== ctx.clientId) {
        return "not_found";
      }

      const now = nowIso();
      const history = JSON.parse(
        String(contract.approval_history || "[]")
      );

      history.push({
        action: "customer_typed_signature",
        by: parsed.data.signerName,
        byId: actor.id,
        at: now,
        version: parsed.data.version,
        consent: true,
        method: "typed_name",
        remarks: "Customer consented to the issued agreement electronically",
      });

      await db.prepare(`
        UPDATE contracts SET
          customer_rep_name = ?,
          customer_signed_at = ?,
          signing_status = 'partially_signed',
          approval_history = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        parsed.data.signerName,
        now,
        JSON.stringify(history),
        now,
        contractId
      );

      return "signed";
    })();

    if (result === "not_found") {
      return c.json({ error: "Contract not found" }, 404);
    }

    if (result !== "signed") {
      return c.json({
        error: "Agreement already signed or changed. Refresh and review again."
      }, 409);
    }

    return c.json({
      ok: true,
      signingStatus: "partially_signed"
    });
  }
);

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
