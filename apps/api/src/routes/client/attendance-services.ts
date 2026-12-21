import { clientServiceRequestCreateSchema, type ClientServiceRequestStage } from "@sentricore/shared";
import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../../db/index.js";
import { assertSiteAllowed, requireClientPerm, resolveClientContext, siteFilterSql } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";
import { notifyRole } from "../../services/notifications.js";
import { buildPaginationMeta, parsePagination, pgIstDateExpr, todayInTimezone } from "../../lib/timezone-and-pagination.js";

export function deriveSynchronizedCustomerStatus(row: Record<string, any>): ClientServiceRequestStage {
  if (row.approval_status === "cancelled" || row.customer_status === "cancelled") return "cancelled";

  const drStatus = String(row.dr_status || "");
  const contractStatus = String(row.contract_status || "");
  const quoteStatus = String(row.quote_status || "");
  const surveyStatus = String(row.survey_status || "");
  const leadStatus = String(row.lead_status || "");
  const activeDepCount = Number(row.active_deployments_count || 0);

  if (activeDepCount > 0 || drStatus === "deployment_active" || drStatus === "completed" || drStatus === "renewed") {
    return "service_started";
  }
  if (drStatus === "workforce_assigned") return "deployment_scheduled";
  if (drStatus === "contract_approved" || contractStatus === "active") return "contract_activated";
  if (contractStatus === "signing" || contractStatus === "pending_signature") return "contract_signing";
  if (contractStatus === "draft" || contractStatus === "pending_approval") return "contract_preparation";
  if (quoteStatus === "accepted") return "quotation_accepted";
  if (["sent", "negotiation", "revision_requested", "rejected"].includes(quoteStatus)) {
    return "quotation_received";
  }
  if (surveyStatus === "completed" || row.survey_review_status === "approved") return "site_survey_completed";
  if (surveyStatus === "scheduled" || surveyStatus === "in_progress" || drStatus === "site_survey" || leadStatus === "survey_scheduled") {
    return "site_survey_scheduled";
  }
  if (row.deployment_request_id || row.dr_id || drStatus === "submitted" || drStatus === "under_review") {
    return "deployment_request_created";
  }
  if (leadStatus === "qualified") return "requirement_confirmed";
  if (leadStatus === "contacted" || leadStatus === "follow_up") return "requirement_discussion";
  if (leadStatus === "assigned" || row.lead_assigned_to) return "sales_executive_assigned";
  if (row.approval_status === "under_review") return "under_review";
  return "request_submitted";
}

export const clientAttendanceServiceRoutes = new Hono();

// ─── Module 10: Attendance & Discrepancies ────────────────────────────────────

clientAttendanceServiceRoutes.get("/attendance", requireClientPerm("client.attendance.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  const statusFilter = c.req.query("status");
  const shiftId = c.req.query("shiftId");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 200 });
  if (siteId && siteId !== "all" && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const today = todayInTimezone();
  const from = c.req.query("from") || today;
  const to = c.req.query("to") || today;
  const dutyDateExpr = `COALESCE(NULLIF(a.duty_date, ''), ${pgIstDateExpr("a.recorded_at")})`;

  const filter = siteFilterSql(ctx, "a.site_id");
  let whereExtra = "";
  const params: any[] = [ctx.clientId, from, to, ...filter.params];
  if (siteId && siteId !== "all") {
    whereExtra += " AND a.site_id = ?";
    params.push(siteId);
  }
  if (statusFilter && statusFilter !== "all") {
    whereExtra += " AND a.validation_status = ?";
    params.push(statusFilter);
  }
  if (shiftId && shiftId !== "all") {
    whereExtra += " AND a.shift_id = ?";
    params.push(shiftId);
  }
  if (pagination.search) {
    whereExtra += " AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?))";
    const pat = `%${pagination.search}%`;
    params.push(pat, pat, pat);
  }

  const allMatching = (await db
    .prepare(
      `SELECT a.id, a.employee_id, e.full_name, e.employee_code, e.designation,
              a.site_id, s.name as site_name, a.shift_id, sh.name as shift_name,
              sh.start_time as scheduled_start_time, sh.end_time as scheduled_end_time,
              a.type, a.recorded_at, ${dutyDateExpr} as duty_date,
              a.validation_status, a.qr_verified, a.late_minutes, a.overtime_minutes,
              a.actual_work_minutes, a.check_in_id, a.check_out_id
       FROM attendance a
       JOIN client_sites s ON s.id = a.site_id
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN shifts sh ON sh.id = a.shift_id
       WHERE s.client_id = ? AND ${dutyDateExpr} BETWEEN ? AND ?${filter.clause}${whereExtra}
       ORDER BY a.recorded_at DESC
       LIMIT 500`,
    )
    .all(...params)) as any[];

  const paged = allMatching.slice(pagination.offset, pagination.offset + pagination.limit);

  const dFilter = siteFilterSql(ctx, "cad.site_id");
  const disputes = await db
    .prepare(
      `SELECT cad.*, s.name as site_name, e.full_name as employee_name, e.employee_code
       FROM client_attendance_disputes cad
       JOIN client_sites s ON s.id = cad.site_id
       JOIN employees e ON e.id = cad.employee_id
       WHERE cad.client_id = ?${dFilter.clause}
       ORDER BY cad.created_at DESC
       LIMIT 100`,
    )
    .all(ctx.clientId, ...dFilter.params);

  const presentToday = new Set(
    allMatching
      .filter((r) => String(r.duty_date) === today && r.type === "check_in" && r.validation_status === "validated")
      .map((r) => r.employee_id),
  ).size;
  const lateToday = allMatching.filter((r) => String(r.duty_date) === today && (r.late_minutes || 0) > 0).length;

  return c.json({
    records: pagination.hasExplicitPagination ? paged : allMatching,
    disputes,
    today,
    pagination: buildPaginationMeta(allMatching.length, pagination.page, pagination.pageSize),
    summary: {
      totalRecords: allMatching.length,
      presentToday,
      lateToday,
      openDisputes: (disputes as any[]).filter((d) => d.status === "open").length,
    },
  });
});

const disputeSchema = z.object({
  siteId: z.string().min(1),
  attendanceId: z.string().optional().nullable(),
  employeeId: z.string().min(1),
  shiftDate: z.string().min(4),
  discrepancyType: z.enum(["missing_checkin", "wrong_time", "early_departure", "absent_marked", "other"]).default("wrong_time"),
  description: z.string().min(4).max(1000),
  evidenceUrl: z.string().max(400).optional().nullable(),
});

clientAttendanceServiceRoutes.post("/attendance/disputes", requireClientPerm("client.attendance.dispute"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = disputeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
  const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  const disputeId = id("cad_");
  await db.prepare(
    `INSERT INTO client_attendance_disputes (
       id, client_id, site_id, attendance_id, employee_id, shift_date,
       discrepancy_type, description, evidence_url, reported_by, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
  ).run(
    disputeId,
    ctx.clientId,
    d.siteId,
    d.attendanceId || null,
    d.employeeId,
    d.shiftDate,
    d.discrepancyType,
    d.description.trim(),
    d.evidenceUrl?.trim() || null,
    actor.id,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: "client_attendance_dispute_created",
    entityType: "client_attendance_dispute",
    entityId: disputeId,
    newValue: { clientId: ctx.clientId, siteId: d.siteId, discrepancyType: d.discrepancyType },
  });

  return c.json({ id: disputeId, status: "open" }, 201);
});

// ─── Module 11: Service Requests ─────────────────────────────────────────────

clientAttendanceServiceRoutes.get("/service-requests", requireClientPerm("client.requests.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const filter = siteFilterSql(ctx, "sr.site_id");

  const baseSelect = `
    SELECT sr.*, s.name as site_name, u.full_name as created_by_name,
           l.lead_code, l.status as lead_status, l.assigned_to as lead_assigned_to,
           dr.id as linked_dr_id, dr.request_code as dr_code, dr.status as dr_status,
           (SELECT ss.status FROM site_surveys ss WHERE ss.deployment_request_id = dr.id ORDER BY ss.created_at DESC LIMIT 1) as survey_status,
           (SELECT ss.review_status FROM site_surveys ss WHERE ss.deployment_request_id = dr.id ORDER BY ss.created_at DESC LIMIT 1) as survey_review_status,
           (SELECT q.status FROM quotations q WHERE q.deployment_request_id = dr.id ORDER BY q.created_at DESC LIMIT 1) as quote_status,
           (SELECT ct.status FROM contracts ct WHERE ct.client_id = sr.client_id ORDER BY ct.created_at DESC LIMIT 1) as contract_status,
           (SELECT COUNT(*) FROM deployments d WHERE d.client_id = sr.client_id AND d.status = 'active') as active_deployments_count
    FROM service_requests sr
    LEFT JOIN client_sites s ON s.id = sr.site_id
    LEFT JOIN users u ON u.id = sr.created_by
    LEFT JOIN leads l ON (l.id = sr.lead_id OR l.service_request_id = sr.id)
    LEFT JOIN deployment_requests dr ON (dr.id = sr.deployment_request_id OR dr.id = l.converted_request_id)
  `;

  let rows: Array<Record<string, any>>;
  if (ctx.isProspect || !ctx.clientId) {
    rows = (await db
      .prepare(`${baseSelect} WHERE sr.user_id = ? OR sr.created_by = ? ORDER BY sr.created_at DESC`)
      .all(actor.id, actor.id)) as Array<Record<string, any>>;
  } else {
    rows = (await db
      .prepare(`${baseSelect} WHERE (sr.client_id = ? OR sr.user_id = ? OR sr.created_by = ?)${filter.clause} ORDER BY sr.created_at DESC`)
      .all(ctx.clientId, actor.id, actor.id, ...filter.params)) as Array<Record<string, any>>;
  }

  const requests = rows.map((r) => ({
    ...r,
    supporting_attachments: (() => {
      try {
        return JSON.parse(String(r.supporting_attachments || "[]"));
      } catch {
        return [];
      }
    })(),
    customer_status: deriveSynchronizedCustomerStatus(r),
  }));

  return c.json({ requests });
});

const legacyServiceRequestSchema = z.object({
  siteId: z.string().optional().nullable(),
  requestType: z.string().min(2).max(80),
  description: z.string().min(4).max(1000),
  effectiveDate: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
});

clientAttendanceServiceRoutes.post("/service-requests", async (c) => {
  const ctx = await resolveClientContext(c);
  if ("error" in ctx) return c.json({ error: ctx.error }, ctx.status);
  const actor = c.get("user");
  const rawBody = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;

  const isLegacyQuick =
    typeof rawBody.requestType === "string" &&
    typeof rawBody.description === "string" &&
    !rawBody.companyName;

  if (isLegacyQuick) {
    if (ctx.isProspect || !ctx.clientId) {
      return c.json({ error: "Complete the security service request form to submit as a new client." }, 400);
    }
    const parsed = legacyServiceRequestSchema.safeParse(rawBody);
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const d = parsed.data;
    if (d.siteId) {
      if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
      const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
      if (!site) return c.json({ error: "Site not found" }, 404);
    }

    const srId = id("sr_");
    const requestCode = `SR-${new Date().getFullYear()}-${id("").slice(0, 6).toUpperCase()}`;
    await db.prepare(
      `INSERT INTO service_requests (
         id, request_code, client_id, user_id, site_id, request_type, service_type, description,
         effective_date, priority, approval_status, customer_status, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'request_submitted', ?)`,
    ).run(srId, requestCode, ctx.clientId, actor.id, d.siteId || null, d.requestType.trim(), d.requestType.trim(), d.description.trim(), d.effectiveDate || null, d.priority, actor.id);

    await auditExtended({
      actorUserId: actor.id,
      action: "client_service_request_created",
      entityType: "service_request",
      entityId: srId,
      newValue: { requestCode, clientId: ctx.clientId, requestType: d.requestType },
    });

    return c.json({ id: srId, request_code: requestCode, approval_status: "pending", customer_status: "request_submitted" }, 201);
  }

  const parsed = clientServiceRequestCreateSchema.safeParse(rawBody);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (d.siteId && ctx.clientId) {
    if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
    const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
    if (!site) return c.json({ error: "Site not found" }, 404);
  }

  // Prevent duplicate active submissions within 10 minutes
  const cutoffIso = new Date(Date.now() - 10 * 60_000).toISOString();
  const recentDup = await db
    .prepare(
      `SELECT id, request_code FROM service_requests
       WHERE created_by = ?
         AND LOWER(COALESCE(company_name, '')) = LOWER(?)
         AND LOWER(COALESCE(service_type, request_type)) = LOWER(?)
         AND LOWER(COALESCE(city, '')) = LOWER(?)
         AND approval_status != 'cancelled'
         AND created_at >= ?
       LIMIT 1`,
    )
    .get(actor.id, d.companyName, d.serviceType, d.city, cutoffIso) as { id: string; request_code: string } | undefined;

  if (recentDup) {
    return c.json(
      { error: `A matching service request (${recentDup.request_code}) was already submitted recently.` },
      409,
    );
  }

  const srId = id("sr_");
  const requestCode = `SR-${new Date().getFullYear()}-${id("").slice(0, 6).toUpperCase()}`;
  const leadId = id("lead_");
  const leadCode = `LD-${id("").slice(0, 6).toUpperCase()}`;
  const now = nowIso();
  const manpowerTotal = d.guardsNotSure ? 0 : d.guardsRequired + d.supervisorsRequired;

  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO service_requests (
         id, request_code, client_id, user_id, lead_id, site_id, request_type, service_type, industry_type,
         company_name, contact_name, contact_phone, contact_email, service_location, city, state, pincode,
         guards_required, supervisors_required, guards_not_sure, shift_requirements, expected_start_date,
         expected_duration_months, description, effective_date, supporting_attachments, priority,
         approval_status, customer_status, created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'request_submitted', ?, ?, ?)`,
    ).run(
      srId,
      requestCode,
      ctx.clientId ?? null,
      actor.id,
      leadId,
      d.siteId || null,
      d.serviceType,
      d.serviceType,
      d.industryType,
      d.companyName,
      d.contactPerson,
      d.phoneNumber,
      d.emailAddress.toLowerCase(),
      d.serviceLocation,
      d.city,
      d.state,
      d.pincode,
      d.guardsNotSure ? 0 : d.guardsRequired,
      d.guardsNotSure ? 0 : d.supervisorsRequired,
      d.guardsNotSure ? 1 : 0,
      d.shiftRequirements,
      d.expectedStartDate,
      d.expectedDurationMonths,
      d.additionalRequirements || `${d.serviceType} at ${d.serviceLocation}, ${d.city}`,
      d.expectedStartDate,
      JSON.stringify(d.supportingAttachments || []),
      d.priority,
      actor.id,
      now,
      now,
    );

    await db.prepare(
      `INSERT INTO leads (
         id, lead_code, name, email, phone, organization, industry, service_requirement,
         estimated_manpower, location, priority, source, status, assigned_to,
         service_request_id, customer_user_id, message, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Client Portal', 'new', NULL, ?, ?, ?, ?, ?)`,
    ).run(
      leadId,
      leadCode,
      d.contactPerson,
      d.emailAddress.toLowerCase(),
      d.phoneNumber,
      d.companyName,
      d.industryType,
      d.serviceType,
      manpowerTotal,
      `${d.city}, ${d.state} (${d.pincode})`,
      d.priority === "urgent" || d.priority === "high" ? "high" : "medium",
      srId,
      actor.id,
      `Client Portal Service Request ${requestCode}: ${d.serviceType} · Shifts: ${d.shiftRequirements} · Start: ${d.expectedStartDate}`,
      now,
      now,
    );
  })();

  await auditExtended({
    actorUserId: actor.id,
    action: "client_service_request_submitted",
    entityType: "service_request",
    entityId: srId,
    newValue: { requestCode, leadId, leadCode, clientId: ctx.clientId, isProspect: ctx.isProspect },
  });

  await notifyRole("sales_manager", {
    title: "New Client Portal Service Request",
    body: `${requestCode} from ${d.companyName} (${d.city}) — Lead ${leadCode} created`,
    category: "lead",
    meta: { serviceRequestId: srId, requestCode, leadId, leadCode },
  }, c.get("user").organization_id);

  return c.json(
    {
      id: srId,
      request_code: requestCode,
      lead_id: leadId,
      lead_code: leadCode,
      approval_status: "pending",
      customer_status: "request_submitted",
    },
    201,
  );
});

clientAttendanceServiceRoutes.post("/service-requests/:id/cancel", requireClientPerm("client.services.request"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const srId = c.req.param("id");

  const existing = (await db.prepare(`SELECT * FROM service_requests WHERE id = ?`).get(srId)) as
    | Record<string, any>
    | undefined;
  if (!existing) return c.json({ error: "Service request not found" }, 404);

  const owns =
    existing.user_id === actor.id ||
    existing.created_by === actor.id ||
    (ctx.clientId && existing.client_id === ctx.clientId);
  if (!owns) return c.json({ error: "Forbidden" }, 403);

  const curStatus = String(existing.customer_status || "submitted");
  if (!["submitted", "under_review", "requirement_discussion", "pending"].includes(curStatus)) {
    return c.json({ error: "Cancellation is only permitted before site survey or quotation stages begin." }, 409);
  }

  const now = nowIso();
  await db.transaction(async () => {
    await db.prepare(
      `UPDATE service_requests SET approval_status = 'cancelled', customer_status = 'cancelled', updated_at = ? WHERE id = ?`,
    ).run(now, srId);
    if (existing.lead_id) {
      await db.prepare(
        `UPDATE leads SET status = 'lost', lost_reason = 'Cancelled by customer in Client Portal', updated_at = ? WHERE id = ? AND converted_request_id IS NULL`,
      ).run(now, existing.lead_id);
    }
  })();

  await auditExtended({
    actorUserId: actor.id,
    action: "client_service_request_cancelled",
    entityType: "service_request",
    entityId: srId,
    newValue: { requestCode: existing.request_code },
  });

  return c.json({ ok: true, customer_status: "cancelled" });
});

// ─── Module 12: Replacements ─────────────────────────────────────────────────

clientAttendanceServiceRoutes.get("/replacements", requireClientPerm("client.attendance.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const filter = siteFilterSql(ctx, "rr.site_id");
  const replacements = await db
    .prepare(
      `SELECT rr.*, s.name as site_name,
              ae.full_name as assigned_employee_name, ae.employee_code as assigned_employee_code
       FROM replacement_requests rr
       JOIN client_sites s ON s.id = rr.site_id
       LEFT JOIN employees ae ON ae.id = rr.assigned_employee_id
       WHERE s.client_id = ?${filter.clause}
       ORDER BY rr.created_at DESC`,
    )
    .all(ctx.clientId, ...filter.params);

  return c.json({ replacements });
});

const replacementSchema = z.object({
  siteId: z.string().min(1),
  shiftId: z.string().optional().nullable(),
  reason: z.string().min(4).max(1000),
});

clientAttendanceServiceRoutes.post("/replacements", requireClientPerm("client.replacements.request"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = replacementSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
  const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  if (d.shiftId) {
    const dup = await db
      .prepare(`SELECT id FROM replacement_requests WHERE site_id = ? AND shift_id = ? AND status = 'open'`)
      .get(d.siteId, d.shiftId);
    if (dup) {
      return c.json({ error: "An open replacement request already exists for this shift" }, 409);
    }
  }

  const rrId = id("rr_");
  await db.prepare(
    `INSERT INTO replacement_requests (id, site_id, shift_id, reason, status) VALUES (?, ?, ?, ?, 'open')`,
  ).run(rrId, d.siteId, d.shiftId || null, d.reason.trim());

  await auditExtended({
    actorUserId: actor.id,
    action: "client_replacement_requested",
    entityType: "replacement_request",
    entityId: rrId,
    newValue: { clientId: ctx.clientId, siteId: d.siteId, shiftId: d.shiftId },
  });

  return c.json({ id: rrId, status: "open" }, 201);
});
