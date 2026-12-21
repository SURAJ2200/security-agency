import { Hono } from "hono";
import { z } from "zod";
import { db, id } from "../../db/index.js";
import { assertSiteAllowed, requireClientPerm, siteFilterSql } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";
import { buildPaginationMeta, paginateArray, parsePagination, todayInTimezone } from "../../lib/timezone-and-pagination.js";

export const clientWorkforceRoutes = new Hono();

// ─── Module 07: Deployments & Change Requests ────────────────────────────────

clientWorkforceRoutes.get("/deployments", requireClientPerm("client.deployments.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 100 });
  if (siteId && siteId !== "all" && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const today = todayInTimezone();
  const filter = siteFilterSql(ctx, "d.site_id");
  const siteClause = siteId && siteId !== "all" ? " AND d.site_id = ?" : "";
  const searchClause = pagination.search
    ? " AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?))"
    : "";
  const params: any[] = [today, ctx.clientId, ...filter.params];
  if (siteId && siteId !== "all") params.push(siteId);
  if (pagination.search) {
    const pat = `%${pagination.search}%`;
    params.push(pat, pat, pat);
  }

  const rawDeployments = (await db
    .prepare(
      `SELECT d.id, d.contract_id, d.client_id, d.site_id, s.name as site_name,
              d.employee_id, e.employee_code, e.full_name, e.designation as employee_designation,
              e.photo_url, e.training_status, e.verification_status,
              d.designation as role_on_site,
              COALESCE(sh.start_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_start END) as shift_start,
              COALESCE(sh.end_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_end END) as shift_end,
              sh.id as active_shift_id, sh.name as active_shift_name, sh.shift_date as active_shift_date,
              d.pending_shift_assignment,
              d.start_date, d.end_date, d.status,
              sup.full_name as supervisor_name
       FROM deployments d
       JOIN client_sites s ON s.id = d.site_id
       JOIN employees e ON e.id = d.employee_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       LEFT JOIN LATERAL (
         SELECT sh1.id, sh1.name, sh1.shift_date, sh1.start_time, sh1.end_time
         FROM shifts sh1
         WHERE sh1.employee_id = d.employee_id AND sh1.site_id = d.site_id
           AND sh1.shift_date >= ? AND sh1.status != 'cancelled'
         ORDER BY sh1.shift_date ASC, sh1.start_time ASC
         LIMIT 1
       ) sh ON true
       WHERE d.client_id = ?${filter.clause}${siteClause}${searchClause}
       ORDER BY d.status ASC, s.name ASC, e.full_name ASC`,
    )
    .all(...params)) as Array<Record<string, any>>;

  const paged = paginateArray(rawDeployments, pagination);
  const crFilter = siteFilterSql(ctx, "dcr.site_id");
  const changeRequests = await db
    .prepare(
      `SELECT dcr.*, s.name as site_name
       FROM deployment_change_requests dcr
       LEFT JOIN client_sites s ON s.id = dcr.site_id
       WHERE dcr.client_id = ?${crFilter.clause}
       ORDER BY dcr.created_at DESC`,
    )
    .all(ctx.clientId, ...crFilter.params);

  return c.json({
    deployments: pagination.hasExplicitPagination ? paged.items : rawDeployments,
    pagination: paged.pagination,
    changeRequests,
  });
});

const deploymentChangeSchema = z.object({
  siteId: z.string().min(1),
  changeType: z.enum(["add_guards", "reduce_guards", "shift_timing", "post_change", "other"]).default("add_guards"),
  requestedGuards: z.coerce.number().int().min(0).max(500).optional().nullable(),
  description: z.string().min(4).max(1000),
});

clientWorkforceRoutes.post("/deployments/change-requests", requireClientPerm("client.requests.create"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = deploymentChangeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (!await assertSiteAllowed(ctx, d.siteId)) return c.json({ error: "Forbidden for this site" }, 403);
  const site = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(d.siteId, ctx.clientId);
  if (!site) return c.json({ error: "Site not found" }, 404);

  const crId = id("dcr_");
  await db.prepare(
    `INSERT INTO deployment_change_requests (
       id, client_id, site_id, requested_by, change_type, description, requested_guards, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(crId, ctx.clientId, d.siteId, actor.id, d.changeType, d.description.trim(), d.requestedGuards ?? null);

  await auditExtended({
    actorUserId: actor.id,
    action: "client_deployment_change_requested",
    entityType: "deployment_change_request",
    entityId: crId,
    newValue: { clientId: ctx.clientId, siteId: d.siteId, changeType: d.changeType },
  });

  return c.json({ id: crId, status: "pending" }, 201);
});

// ─── Module 08: Security Workforce (Client-Safe Profiles & Feedback) ──────────

clientWorkforceRoutes.get("/workforce", requireClientPerm("client.workforce.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 100 });
  if (siteId && siteId !== "all" && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const today = todayInTimezone();
  const filter = siteFilterSql(ctx, "d.site_id");
  const siteClause = siteId && siteId !== "all" ? " AND d.site_id = ?" : "";
  const searchClause = pagination.search
    ? " AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?))"
    : "";
  const params: any[] = [today, ctx.clientId, ...filter.params];
  if (siteId && siteId !== "all") params.push(siteId);
  if (pagination.search) {
    const pat = `%${pagination.search}%`;
    params.push(pat, pat, pat);
  }

  // Strictly client-safe columns: NO Aadhaar, PAN, bank, private address, salary, or payslips
  const workforce = (await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.gender, e.photo_url,
              e.training_status, e.verification_status, e.hire_date,
              d.id as deployment_id, d.site_id, s.name as site_name,
              d.designation as role_on_site,
              COALESCE(sh.start_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_start END) as shift_start,
              COALESCE(sh.end_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_end END) as shift_end,
              sh.id as active_shift_id, sh.name as active_shift_name, sh.shift_date as active_shift_date,
              d.pending_shift_assignment, d.start_date,
              sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       LEFT JOIN LATERAL (
         SELECT sh1.id, sh1.name, sh1.shift_date, sh1.start_time, sh1.end_time
         FROM shifts sh1
         WHERE sh1.employee_id = d.employee_id AND sh1.site_id = d.site_id
           AND sh1.shift_date >= ? AND sh1.status != 'cancelled'
         ORDER BY sh1.shift_date ASC, sh1.start_time ASC
         LIMIT 1
       ) sh ON true
       WHERE d.client_id = ? AND d.status = 'active'${filter.clause}${siteClause}${searchClause}
       ORDER BY s.name ASC, e.full_name ASC`,
    )
    .all(...params)) as Array<Record<string, any>>;

  const paged = paginateArray(workforce, pagination);
  return c.json({
    workforce: pagination.hasExplicitPagination ? paged.items : workforce,
    pagination: paged.pagination,
  });
});

clientWorkforceRoutes.get("/supervisors", requireClientPerm("client.workforce.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const filter = siteFilterSql(ctx, "d.site_id");
  const supervisors = await db
    .prepare(
      `SELECT DISTINCT sup.id, sup.employee_code, sup.full_name, sup.designation, sup.phone, sup.photo_url,
              s.id as site_id, s.name as site_name
       FROM deployments d
       JOIN employees sup ON sup.id = d.supervisor_id
       JOIN client_sites s ON s.id = d.site_id
       WHERE d.client_id = ? AND d.status = 'active'${filter.clause}
       ORDER BY sup.full_name ASC`,
    )
    .all(ctx.clientId, ...filter.params);

  return c.json({ supervisors });
});

clientWorkforceRoutes.get("/workforce/:employeeId", requireClientPerm("client.workforce.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const employeeId = c.req.param("employeeId") ?? "";
  const filter = siteFilterSql(ctx, "d.site_id");

  const today = todayInTimezone();
  const deployment = await db
    .prepare(
      `SELECT d.id as deployment_id, d.site_id, s.name as site_name, d.designation as role_on_site,
              COALESCE(sh.start_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_start END) as shift_start,
              COALESCE(sh.end_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_end END) as shift_end,
              sh.name as active_shift_name,
              d.pending_shift_assignment, d.start_date, d.status as deployment_status,
              e.id, e.employee_code, e.full_name, e.designation, e.gender, e.photo_url,
              e.training_status, e.verification_status, e.hire_date
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN LATERAL (
         SELECT sh1.name, sh1.start_time, sh1.end_time
         FROM shifts sh1
         WHERE sh1.employee_id = d.employee_id AND sh1.site_id = d.site_id
           AND sh1.shift_date >= ? AND sh1.status != 'cancelled'
         ORDER BY sh1.shift_date ASC, sh1.start_time ASC
         LIMIT 1
       ) sh ON true
       WHERE d.client_id = ? AND d.employee_id = ?${filter.clause}
       ORDER BY d.created_at DESC
       LIMIT 1`,
    )
    .get(today, ctx.clientId, employeeId, ...filter.params);

  if (!deployment) return c.json({ error: "Personnel not found for your sites" }, 404);

  const trainings = await db
    .prepare(
      `SELECT id, title as course_name, completed_at, status, certificate_url
       FROM training_records
       WHERE employee_id = ?
       ORDER BY completed_at DESC`,
    )
    .all(employeeId);

  const feedback = await db
    .prepare(
      `SELECT f.id, f.rating, f.comments, f.created_at, u.full_name as submitted_by_name
       FROM client_workforce_feedback f
       LEFT JOIN users u ON u.id = f.submitted_by
       WHERE f.client_id = ? AND f.employee_id = ?
       ORDER BY f.created_at DESC`,
    )
    .all(ctx.clientId, employeeId);

  return c.json({ profile: deployment, trainings, feedback });
});

const workforceFeedbackSchema = z.object({
  siteId: z.string().optional().nullable(),
  rating: z.coerce.number().int().min(1).max(5),
  comments: z.string().min(3).max(1000),
});

clientWorkforceRoutes.post("/workforce/:employeeId/feedback", requireClientPerm("client.workforce.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const employeeId = c.req.param("employeeId") ?? "";
  const parsed = workforceFeedbackSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const filter = siteFilterSql(ctx, "d.site_id");
  const dep = await db
    .prepare(
      `SELECT d.id, d.site_id FROM deployments d WHERE d.client_id = ? AND d.employee_id = ?${filter.clause} LIMIT 1`,
    )
    .get(ctx.clientId, employeeId, ...filter.params) as { id: string; site_id: string } | undefined;
  if (!dep) return c.json({ error: "Personnel not assigned to your sites" }, 404);

  const fid = id("cwf_");
  await db.prepare(
    `INSERT INTO client_workforce_feedback (id, client_id, site_id, employee_id, deployment_id, rating, comments, submitted_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(fid, ctx.clientId, parsed.data.siteId || dep.site_id, employeeId, dep.id, parsed.data.rating, parsed.data.comments.trim(), actor.id);

  return c.json({ id: fid }, 201);
});

// ─── Module 09: Duty Roster ──────────────────────────────────────────────────

clientWorkforceRoutes.get("/rosters", requireClientPerm("client.rosters.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const siteId = c.req.query("siteId");
  const date = c.req.query("date");
  if (siteId && !await assertSiteAllowed(ctx, siteId)) {
    return c.json({ error: "Forbidden for this site" }, 403);
  }

  const filter = siteFilterSql(ctx, "sh.site_id");
  const extraClauses: string[] = [];
  const params: any[] = [ctx.clientId, ...filter.params];
  if (siteId) {
    extraClauses.push("sh.site_id = ?");
    params.push(siteId);
  }
  if (date) {
    extraClauses.push("sh.shift_date = ?");
    params.push(date);
  }
  const extraSql = extraClauses.length ? " AND " + extraClauses.join(" AND ") : "";

  const shifts = await db
    .prepare(
      `SELECT sh.id, sh.deployment_id, sh.site_id, s.name as site_name,
              sh.employee_id, e.employee_code, e.full_name, e.designation,
              sh.shift_date, sh.start_time, sh.end_time, sh.status, sh.uncovered
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE s.client_id = ? AND sh.status != 'draft'${filter.clause}${extraSql}
       ORDER BY sh.shift_date DESC, sh.start_time ASC
       LIMIT 200`,
    )
    .all(...params);

  const shiftChangeRequests = await db
    .prepare(
      `SELECT scr.*, sh.shift_date, sh.start_time, sh.end_time, s.name as site_name
       FROM shift_change_requests scr
       JOIN shifts sh ON sh.id = scr.shift_id
       JOIN client_sites s ON s.id = sh.site_id
       WHERE s.client_id = ?${siteFilterSql(ctx, "sh.site_id").clause}
       ORDER BY scr.created_at DESC
       LIMIT 50`,
    )
    .all(ctx.clientId, ...siteFilterSql(ctx, "sh.site_id").params);

  return c.json({ shifts, shiftChangeRequests });
});

const shiftChangeSchema = z.object({
  changeType: z.enum(["reschedule", "reassign", "extend", "cancel"]).default("reassign"),
  reason: z.string().min(4).max(500),
});

clientWorkforceRoutes.post("/rosters/:shiftId/change-request", requireClientPerm("client.requests.create"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const shiftId = c.req.param("shiftId") ?? "";
  const parsed = shiftChangeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const shift = await db
    .prepare(
      `SELECT sh.id, sh.site_id FROM shifts sh JOIN client_sites s ON s.id = sh.site_id WHERE sh.id = ? AND s.client_id = ?`,
    )
    .get(shiftId, ctx.clientId) as { id: string; site_id: string } | undefined;
  if (!shift) return c.json({ error: "Shift not found" }, 404);
  if (!await assertSiteAllowed(ctx, shift.site_id)) return c.json({ error: "Forbidden for this site" }, 403);

  const scrId = id("scr_");
  await db.prepare(
    `INSERT INTO shift_change_requests (id, shift_id, change_type, reason, status) VALUES (?, ?, ?, ?, 'pending')`,
  ).run(scrId, shiftId, parsed.data.changeType, parsed.data.reason.trim());

  await auditExtended({
    actorUserId: actor.id,
    action: "client_shift_change_requested",
    entityType: "shift_change_request",
    entityId: scrId,
    newValue: { shiftId, changeType: parsed.data.changeType },
  });

  return c.json({ id: scrId, status: "pending" }, 201);
});
