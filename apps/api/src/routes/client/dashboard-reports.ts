import { Hono } from "hono";
import { z } from "zod";
import { db, id } from "../../db/index.js";
import { assertSiteAllowed, requireClientPerm, resolveClientContext, siteFilterSql } from "../../middleware/client-scope.js";
import { deriveSynchronizedCustomerStatus } from "./attendance-services.js";

export const clientDashboardReportRoutes = new Hono();

// ─── Module 01: Client Dashboard & Live Operations ───────────────────────────

clientDashboardReportRoutes.get("/dashboard", async (c) => {
  const user = c.get("user");
  const ctx = await resolveClientContext(c);
  if ("error" in ctx) return c.json({ error: ctx.error }, ctx.status);

  if (ctx.isProspect || !ctx.clientId) {
    const recentServiceRequests = (await db
      .prepare(
        `SELECT sr.id, sr.request_code, sr.service_type, sr.industry_type, sr.company_name, sr.city, sr.state,
                sr.guards_required, sr.supervisors_required, sr.guards_not_sure, sr.expected_start_date,
                sr.customer_status, sr.approval_status, COALESCE(sr.deployment_request_id, l.converted_request_id) as deployment_request_id, sr.created_at, sr.updated_at,
                l.status as lead_status, l.assigned_to as lead_assigned_to,
                dr.status as dr_status,
                (SELECT ss.status FROM site_surveys ss WHERE ss.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) ORDER BY ss.created_at DESC LIMIT 1) as survey_status,
                (SELECT ss.review_status FROM site_surveys ss WHERE ss.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) ORDER BY ss.created_at DESC LIMIT 1) as survey_review_status,
                (SELECT q.status FROM quotations q WHERE q.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) AND q.status != 'draft' AND q.approval_status = 'approved' ORDER BY q.version_number DESC, q.created_at DESC LIMIT 1) as quote_status,
                (SELECT ct.status FROM contracts ct WHERE ct.deployment_request_id = COALESCE(sr.deployment_request_id, l.converted_request_id) ORDER BY ct.created_at DESC LIMIT 1) as contract_status,
                (SELECT COUNT(*) FROM deployments d WHERE (
                  SELECT linked_contract.deployment_request_id
                  FROM contracts linked_contract
                  WHERE linked_contract.id = d.contract_id
                ) = COALESCE(sr.deployment_request_id, l.converted_request_id) AND d.status = 'active') as active_deployments_count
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
         WHERE (sr.user_id = ? OR sr.created_by = ?)
           AND COALESCE(sr.approval_status, 'pending') != 'cancelled'
         ORDER BY sr.created_at DESC`,
      )
      .all(user.id, user.id)) as Array<Record<string, any>>;

    const syncedRecentRequests: Array<Record<string, any>> = recentServiceRequests.map((r) => ({
      ...r,
      customer_status: deriveSynchronizedCustomerStatus(r),
    }));

    const scheduledSurveys = syncedRecentRequests.filter((r) =>
      ["scheduled", "in_progress", "completed"].includes(String(r.survey_status || "")),
    ).length;
    const receivedQuotations = syncedRecentRequests.filter((r) => Boolean(r.quote_status)).length;
    const pendingContracts = syncedRecentRequests.filter((r) =>
      ["draft", "pending_approval", "signing", "pending_signature"].includes(String(r.contract_status || "")),
    ).length;

    return c.json({
      isProspect: true,
      metrics: {
        submittedRequests: syncedRecentRequests.length,
        scheduledSurveys,
        receivedQuotations,
        pendingContracts,
        activeDeploymentLocations: 0,
        totalAssignedPersonnel: 0,
        currentlyOnDuty: 0,
        absentEmployees: 0,
        attendancePercentage: 0,
        openIncidents: 0,
        pendingReplacements: 0,
        pendingQuotations: receivedQuotations,
        unpaidInvoicesCount: 0,
        outstandingAmount: 0,
        totalServiceRequests: syncedRecentRequests.length,
      },
      attendanceTrend: [],
      recentIncidents: [],
      recentServiceRequests: syncedRecentRequests.slice(0, 10),
    });
  }

  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }
  const effectiveSiteId = siteId && siteId !== "all" ? siteId : undefined;

  const demoClient = await db.prepare(
    `SELECT 1 FROM clients WHERE id = ? AND (name LIKE '%Demo%' OR COALESCE(gstin, '') LIKE '%DEMO%') LIMIT 1`,
  ).get(ctx.clientId) as { 1: number } | undefined;

  if (demoClient) {
    return c.json({
      metrics: {
        activeDeploymentLocations: 0,
        totalAssignedPersonnel: 0,
        currentlyOnDuty: 0,
        absentEmployees: 0,
        attendancePercentage: 0,
        openIncidents: 0,
        pendingReplacements: 0,
        pendingQuotations: 0,
        unpaidInvoicesCount: 0,
        outstandingAmount: 0,
      },
      attendanceTrend: [],
      recentIncidents: [],
    });
  }

  const sFilter = siteFilterSql(ctx, "id");
  const dFilter = siteFilterSql(ctx, "d.site_id");
  const aFilter = siteFilterSql(ctx, "a.site_id");
  const iFilter = siteFilterSql(ctx, "i.site_id");
  const rrFilter = siteFilterSql(ctx, "rr.site_id");

  const sExtra = effectiveSiteId ? " AND id = ?" : "";
  const dExtra = effectiveSiteId ? " AND d.site_id = ?" : "";
  const aExtra = effectiveSiteId ? " AND a.site_id = ?" : "";
  const iExtra = effectiveSiteId ? " AND i.site_id = ?" : "";
  const rrExtra = effectiveSiteId ? " AND rr.site_id = ?" : "";

  const today = new Date().toISOString().slice(0, 10);
  const canViewFinancials =
    ctx.role === "client_org_admin" || ctx.isAdminPreview;

  const dashboard = await db.prepare(`
SELECT
    (SELECT COUNT(*) as c FROM client_sites WHERE client_id = ? AND status = 'active'${sFilter.clause}${sExtra}) AS "activeSites",
    (SELECT COUNT(*) as c FROM deployments d WHERE d.client_id = ? AND d.status = 'active'${dFilter.clause}${dExtra}) AS "assigned",
    (SELECT COUNT(DISTINCT a.employee_id) as c FROM attendance a
         JOIN client_sites s ON s.id = a.site_id
         WHERE s.client_id = ? AND substr(a.recorded_at, 1, 10) = ? AND a.type = 'check_in' AND a.validation_status = 'validated'${aFilter.clause}${aExtra}) AS "present",
    (SELECT COUNT(*) as c FROM incidents i
         JOIN client_sites s ON s.id = i.site_id
         WHERE s.client_id = ? AND COALESCE(i.client_visible, 1) = 1 AND i.status NOT IN ('resolved', 'closed')${iFilter.clause}${iExtra}) AS "openIncidents",
    (SELECT COUNT(*) as c FROM replacement_requests rr
         JOIN client_sites s ON s.id = rr.site_id
         WHERE s.client_id = ? AND rr.status = 'open'${rrFilter.clause}${rrExtra}) AS "pendingReplacements",
    (SELECT CASE WHEN CAST(? AS INTEGER) = 1 THEN (SELECT COUNT(*) as c FROM quotations q
               JOIN deployment_requests dr ON dr.id = q.deployment_request_id
               WHERE dr.client_id = ? AND q.status = 'sent' AND q.approval_status = 'approved') ELSE 0 END) AS "pendingQuotations",
    (SELECT COALESCE(json_agg(q), '[]'::json) FROM (SELECT i.id, i.amount, i.gst_amount, i.status,
                COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0) as paid
         FROM invoices i WHERE CAST(? AS INTEGER) = 1 AND i.client_id = ? AND i.status != 'draft') q) AS "invoices",
    (SELECT COALESCE(json_agg(q ORDER BY q.day ASC), '[]'::json) FROM (SELECT substr(a.recorded_at, 1, 10) as day, COUNT(DISTINCT a.employee_id) as present
       FROM attendance a
       JOIN client_sites s ON s.id = a.site_id
       WHERE s.client_id = ? AND a.type = 'check_in' AND substr(a.recorded_at, 1, 10) >= date('now', '-6 days')${aFilter.clause}${aExtra}
       GROUP BY substr(a.recorded_at, 1, 10)
       ORDER BY day ASC) q) AS "attendanceTrend",
    (SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json) FROM (SELECT i.id, i.incident_code, i.category, i.severity, i.status, i.created_at, s.name as site_name
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE s.client_id = ? AND COALESCE(i.client_visible, 1) = 1${iFilter.clause}${iExtra}
       ORDER BY i.created_at DESC
       LIMIT 5) q) AS "recentIncidents"
  `).get(
    ctx.clientId, ...sFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []),
    ctx.clientId, ...dFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []),
    ctx.clientId, today, ...aFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []),
    ctx.clientId, ...iFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []),
    ctx.clientId, ...rrFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []),
    canViewFinancials, ctx.clientId,
    canViewFinancials, ctx.clientId,
    ctx.clientId, ...aFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []),
    ctx.clientId, ...iFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : [])
  );

  if (!dashboard) throw new Error("Client dashboard unavailable");

  const activeSites = Number(dashboard.activeSites ?? 0);
  const assigned = Number(dashboard.assigned ?? 0);
  const present = Number(dashboard.present ?? 0);
  const openIncidents = Number(dashboard.openIncidents ?? 0);
  const pendingReplacements = Number(dashboard.pendingReplacements ?? 0);
  const pendingQuotations = Number(dashboard.pendingQuotations ?? 0);

  let outstandingAmount = 0;
  let unpaidInvoicesCount = 0;

  if (canViewFinancials) {
    for (const inv of (dashboard.invoices ?? [])) {
      const due = Math.max(
        0,
        Number(inv.amount || 0) +
        Number(inv.gst_amount || 0) -
        Number(inv.paid || 0)
      );

      if (due > 0) {
        outstandingAmount += due;
        unpaidInvoicesCount += 1;
      }
    }
  }

  const attendanceTrend = dashboard.attendanceTrend ?? [];
  const recentIncidents = dashboard.recentIncidents ?? [];

  return c.json({
    metrics: {
      activeDeploymentLocations: activeSites,
      totalAssignedPersonnel: assigned,
      currentlyOnDuty: present,
      absentEmployees: Math.max(assigned - present, 0),
      attendancePercentage: assigned ? Math.round((present / assigned) * 100) : 0,
      openIncidents,
      pendingReplacements,
      pendingQuotations,
      unpaidInvoicesCount,
      outstandingAmount,
    },
    attendanceTrend,
    recentIncidents,
  });
});

clientDashboardReportRoutes.get("/dashboard/live", requireClientPerm("client.operations.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }
  const effectiveSiteId = siteId && siteId !== "all" ? siteId : undefined;
  const today = new Date().toISOString().slice(0, 10);

  const shFilter = siteFilterSql(ctx, "sh.site_id");
  const plFilter = siteFilterSql(ctx, "pc.site_id");
  const iFilter = siteFilterSql(ctx, "i.site_id");

  const activeShifts = await db
    .prepare(
      `SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status, sh.uncovered,
              s.name as site_name, e.full_name as employee_name, e.employee_code
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE s.client_id = ? AND sh.shift_date = ? AND sh.status != 'draft'${shFilter.clause}${effectiveSiteId ? " AND sh.site_id = ?" : ""}
       ORDER BY sh.start_time ASC`,
    )
    .all(ctx.clientId, today, ...shFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []));

  const recentPatrols = await db
    .prepare(
      `SELECT pl.id, pl.scanned_at, pc.name as checkpoint_name, s.name as site_name, e.full_name as employee_name
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       JOIN client_sites s ON s.id = pc.site_id
       JOIN employees e ON e.id = pl.employee_id
       WHERE s.client_id = ?${plFilter.clause}${effectiveSiteId ? " AND pc.site_id = ?" : ""}
       ORDER BY pl.scanned_at DESC
       LIMIT 20`,
    )
    .all(ctx.clientId, ...plFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []));

  const activeIncidents = await db
    .prepare(
      `SELECT i.id, i.incident_code, i.category, i.severity, i.status, i.is_emergency, i.created_at, s.name as site_name
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE s.client_id = ? AND COALESCE(i.client_visible, 1) = 1 AND i.status NOT IN ('resolved', 'closed')${iFilter.clause}${effectiveSiteId ? " AND i.site_id = ?" : ""}
       ORDER BY i.is_emergency DESC, i.created_at DESC`,
    )
    .all(ctx.clientId, ...iFilter.params, ...(effectiveSiteId ? [effectiveSiteId] : []));

  return c.json({ activeShifts, recentPatrols, activeIncidents });
});

// ─── Module 18: Reports & Analytics ──────────────────────────────────────────

clientDashboardReportRoutes.get("/reports", requireClientPerm("client.reports.export"), async (c) => {
  const ctx = c.get("clientCtx");
  const type = c.req.query("type") || "attendance";
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }
  const effectiveSiteId = siteId && siteId !== "all" ? siteId : undefined;

  let rows: any[] = [];
  if (type === "attendance") {
    const f = siteFilterSql(ctx, "a.site_id");
    rows = await db
      .prepare(
        `SELECT substr(a.recorded_at, 1, 10) as date, s.name as site_name, e.employee_code, e.full_name, a.type, a.validation_status, a.late_minutes
         FROM attendance a
         JOIN client_sites s ON s.id = a.site_id
         JOIN employees e ON e.id = a.employee_id
         WHERE s.client_id = ?${f.clause}${effectiveSiteId ? " AND a.site_id = ?" : ""}
         ORDER BY a.recorded_at DESC LIMIT 200`,
      )
      .all(ctx.clientId, ...f.params, ...(effectiveSiteId ? [effectiveSiteId] : []));
  } else if (type === "workforce") {
    const f = siteFilterSql(ctx, "d.site_id");
    rows = await db
      .prepare(
        `SELECT e.employee_code, e.full_name, e.designation, e.training_status, e.verification_status, s.name as site_name, d.shift_start, d.shift_end
         FROM deployments d
         JOIN employees e ON e.id = d.employee_id
         JOIN client_sites s ON s.id = d.site_id
         WHERE d.client_id = ? AND d.status = 'active'${f.clause}${effectiveSiteId ? " AND d.site_id = ?" : ""}`,
      )
      .all(ctx.clientId, ...f.params, ...(effectiveSiteId ? [effectiveSiteId] : []));
  } else if (type === "operations") {
    const f = siteFilterSql(ctx, "i.site_id");
    rows = await db
      .prepare(
        `SELECT i.incident_code, s.name as site_name, i.category, i.severity, i.status, i.created_at
         FROM incidents i
         JOIN client_sites s ON s.id = i.site_id
         WHERE s.client_id = ? AND COALESCE(i.client_visible, 1) = 1${f.clause}${effectiveSiteId ? " AND i.site_id = ?" : ""}
         ORDER BY i.created_at DESC LIMIT 200`,
      )
      .all(ctx.clientId, ...f.params, ...(effectiveSiteId ? [effectiveSiteId] : []));
  } else if (type === "financials") {
    if (ctx.role !== "client_org_admin" && !ctx.isAdminPreview) {
      return c.json({ error: "Financial reports require Client Org Admin permission" }, 403);
    }
    rows = await db
      .prepare(
        `SELECT invoice_code, period_month, amount, gst_amount, status, due_date
         FROM invoices WHERE client_id = ? AND status != 'draft' ORDER BY created_at DESC`,
      )
      .all(ctx.clientId);
  }

  const exportHistory = await db
    .prepare(
      `SELECT id, report_name, format, status, created_at
       FROM export_history
       WHERE client_id = ?
       ORDER BY created_at DESC
       LIMIT 30`,
    )
    .all(ctx.clientId);

  return c.json({ type, rows, exportHistory });
});

const exportSchema = z.object({
  reportName: z.string().min(2).max(120),
  format: z.enum(["csv", "pdf"]).default("csv"),
  filters: z.record(z.any()).optional(),
});

clientDashboardReportRoutes.post("/reports/export", requireClientPerm("client.reports.export"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = exportSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const expId = id("exp_");
  await db.prepare(
    `INSERT INTO export_history (id, report_name, requested_by, format, status, client_id, filters_json)
     VALUES (?, ?, ?, ?, 'completed', ?, ?)`,
  ).run(expId, parsed.data.reportName, actor.id, parsed.data.format, ctx.clientId, JSON.stringify(parsed.data.filters || {}));

  return c.json({ id: expId, status: "completed" }, 201);
});

// ─── Global Client Search ────────────────────────────────────────────────────

clientDashboardReportRoutes.get("/search", async (c) => {
  const ctx = await resolveClientContext(c);
  if ("error" in ctx) return c.json({ error: ctx.error }, ctx.status);
  const q = (c.req.query("q") || "").trim();
  if (q.length < 2) return c.json({ results: [] });

  const like = `%${q}%`;
  const sFilter = siteFilterSql(ctx, "id");
  const sites = (
    await db
      .prepare(`SELECT id, name as title, city as subtitle FROM client_sites WHERE client_id = ? AND name LIKE ?${sFilter.clause} LIMIT 5`)
      .all(ctx.clientId, like, ...sFilter.params) as any[]
  ).map((r) => ({ ...r, type: "site", href: `/app/client/sites/${r.id}` }));

  const dFilter = siteFilterSql(ctx, "d.site_id");
  const personnel = (
    await db
      .prepare(
        `SELECT DISTINCT e.id, e.full_name as title, e.employee_code as subtitle
         FROM deployments d
         JOIN employees e ON e.id = d.employee_id
         WHERE d.client_id = ? AND (e.full_name LIKE ? OR e.employee_code LIKE ?)${dFilter.clause}
         LIMIT 5`,
      )
      .all(ctx.clientId, like, like, ...dFilter.params) as any[]
  ).map((r) => ({ ...r, type: "workforce", href: `/app/client/workforce` }));

  return c.json({ results: [...sites, ...personnel] });
});
