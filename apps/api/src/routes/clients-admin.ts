import { Hono } from "hono";
import { contractSchema } from "@sentricore/shared";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission, isOrgWideUser, assertBranchAccess } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { allocateClientDisplayCode } from "../services/display-id.js";
import { notifyRole } from "../services/notifications.js";
import { buildPaginationMeta, parsePagination } from "../lib/timezone-and-pagination.js";

export const clientAdminRoutes = new Hono();

clientAdminRoutes.use("*", requireAdmin);

const clientCreateSchema = z.object({
  name: z.string().min(2).max(200),
  industry: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  branch_id: z.string().optional().nullable(),
  billing_address: z.string().optional().nullable(),
  payment_terms: z.string().default("Net 30"),
  status: z.enum(["active", "inactive", "archived"]).default("active"),
});

const clientBulkImportSchema = z.object({
  clients: z.array(clientCreateSchema).min(1).max(500),
});

async function createClientRecordTx(
  organizationId: string,
  branchId: string | null,
  d: z.infer<typeof clientCreateSchema>,
): Promise<{ id: string; clientCode: string; name: string }> {
  const clientId = id("cli_");
  const clientCode = await allocateClientDisplayCode();

  await db.prepare(
    `INSERT INTO clients (id, organization_id, client_code, name, industry, gstin, branch_id, billing_address, payment_terms, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    clientId,
    organizationId,
    clientCode,
    d.name,
    d.industry ?? null,
    d.gstin ?? null,
    branchId,
    d.billing_address ?? null,
    d.payment_terms,
    d.status,
  );

  return { id: clientId, clientCode, name: d.name };
}

// List all clients with live summary counts
clientAdminRoutes.get("/", requirePermission("clients", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);

  if (!user.organization_id || (!orgWide && !user.branch_id)) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const scopeParams = orgWide
    ? [user.organization_id]
    : [user.organization_id, user.branch_id];

  const search = (c.req.query("search") || "").trim().slice(0, 150);
  const statusFilter = (c.req.query("status") || "").trim();
  const contractStatusFilter = (c.req.query("contractStatus") || "").trim();
  const searchParams = search ? [search, search, search] : [];
  const filterParams: unknown[] = [...scopeParams];
  const filterClauses: string[] = [];
  if (statusFilter && statusFilter !== "all") {
    filterClauses.push("c.status = ?");
    filterParams.push(statusFilter);
  }
  if (contractStatusFilter === "active") {
    filterClauses.push(`EXISTS (SELECT 1 FROM contracts ctr WHERE ctr.client_id = c.id AND ctr.status IN ('approved','active'))`);
  } else if (contractStatusFilter === "none") {
    filterClauses.push(`NOT EXISTS (SELECT 1 FROM contracts ctr WHERE ctr.client_id = c.id AND ctr.status IN ('approved','active'))`);
  }
  const extraWhereSql = filterClauses.length ? " AND " + filterClauses.join(" AND ") : "";
  const rawPage = c.req.query("page");
  const page = rawPage === undefined ? null : Number(rawPage);
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 100 });
  const pageSize = c.req.query("pageSize") !== undefined ? pagination.pageSize : 50;

  if (page !== null &&
      (!Number.isSafeInteger(page) || page < 1 || page > 100000)) {
    return c.json({ error: "Invalid page" }, 400);
  }

  // ① Aggregated stats CTE — replaces N+9 correlated subqueries per client row
  const aggregates = await db.prepare(`
    WITH client_contracts AS (
      SELECT ctr.client_id,
             COUNT(DISTINCT ct.id)          AS total_contracts,
             COUNT(DISTINCT CASE WHEN ct.status IN ('approved','active') THEN ct.id END) AS active_contracts,
             MAX(ct.id) KEEP (DENSE_RANK FIRST ORDER BY CASE WHEN ct.status IN ('active','approved') THEN 0 ELSE 1 END, ct.created_at DESC) AS latest_contract_id,
             COALESCE(SUM(COALESCE(ctr.guards_count, 0)), 0) AS total_guards,
             COALESCE(SUM(ctr.supervisors_count), 0) AS total_supervisors
      FROM contracts ct
      LEFT JOIN contracts ctr ON ctr.client_id = ct.client_id AND ctr.status IN ('approved','active')
      LEFT JOIN deployment_requests dr ON dr.id = ctr.deployment_request_id
      GROUP BY ctr.client_id
    ),
    client_deployments AS (
      SELECT d.client_id,
             COUNT(DISTINCT d.id) FILTER (WHERE d.status = 'active') AS deployed_workforce,
             COUNT(DISTINCT CASE WHEN d.status = 'active' AND UPPER(COALESCE(e.designation, d.designation, '')) NOT LIKE '%SUPERVISOR%' THEN d.id END) AS assigned_guards,
             COUNT(DISTINCT CASE WHEN d.status = 'active' AND UPPER(COALESCE(e.designation, d.designation, '')) LIKE '%SUPERVISOR%' THEN d.id END) AS assigned_supervisors
      FROM deployments d
      JOIN employees e ON e.id = d.employee_id
      GROUP BY d.client_id
    ),
    client_sites AS (
      SELECT client_id, COUNT(DISTINCT id) AS active_sites
      FROM client_sites
      GROUP BY client_id
    ),
    client_invoices AS (
      SELECT client_id, COALESCE(SUM(amount + gst_amount), 0) AS outstanding_balance
      FROM invoices
      WHERE status != 'paid'
      GROUP BY client_id
    )
    SELECT
      c.id,
      COALESCE(sa.active_sites, 0)           AS active_sites,
      COALESCE(sd.deployed_workforce, 0)    AS deployed_workforce,
      COALESCE(cc.active_contracts, 0)      AS active_contracts,
      (SELECT status FROM contracts WHERE id = cc.latest_contract_id ORDER BY CASE WHEN status IN ('active','approved') THEN 0 ELSE 1 END, created_at DESC LIMIT 1) AS active_contract_status,
      COALESCE(cc.total_guards, 0)          AS required_guards,
      COALESCE(sd.assigned_guards, 0)       AS assigned_guards,
      COALESCE(sd.assigned_supervisors, 0)  AS assigned_supervisors,
      COALESCE(cc.total_supervisors, 0)     AS required_supervisors,
      COALESCE(ci.outstanding_balance, 0)   AS outstanding_balance
    FROM clients c
    LEFT JOIN client_sites sa       ON sa.client_id = c.id
    LEFT JOIN client_deployments sd ON sd.client_id = c.id
    LEFT JOIN client_contracts  cc  ON cc.client_id = c.id
    LEFT JOIN client_invoices     ci  ON ci.client_id = c.id
    WHERE c.organization_id = ?
      AND (c.branch_id = ? OR ?)
      ${extraWhereSql}
      ${search ? `AND (
        STRPOS(LOWER(COALESCE(c.name, '')), LOWER(?)) > 0
        OR STRPOS(LOWER(COALESCE(c.client_code, '')), LOWER(?)) > 0
        OR STRPOS(LOWER(COALESCE(c.industry, '')), LOWER(?)) > 0
      )` : ""}
    ORDER BY c.created_at DESC, c.id DESC
    ${page === null ? "" : "LIMIT ? OFFSET ?"}
  `).all(...scopeParams, ...scopeParams, ...scopeParams,
    ...searchParams, ...searchParams, ...searchParams,
    ...(page === null ? [] : [pageSize + 1, (page - 1) * pageSize])) as Array<Record<string, any>>;

  const rows = aggregates;

  const enriched = (page === null ? rows : rows.slice(0, pageSize)).map((r) => {
    const reqG = Number(r.required_guards || 0);
    const asgG = Number(r.assigned_guards || 0);
    const reqS = Number(r.required_supervisors || 0);
    const asgS = Number(r.assigned_supervisors || 0);
    const remainingVacancies = Math.max(0, reqG - asgG) + Math.max(0, reqS - asgS);
    return {
      ...r,
      required_guards: reqG,
      assigned_guards: asgG,
      required_supervisors: reqS,
      assigned_supervisors: asgS,
      remaining_vacancies: remainingVacancies,
      active_contract_status: r.active_contract_status || "none",
    };
  });

  return c.json({
    clients: enriched,
    page,
    pageSize,
    hasMore: page !== null && rows.length > pageSize
  });
});

clientAdminRoutes.post("/", requirePermission("clients", "create"), async (c) => {
  const user = c.get("user");
  const body = clientCreateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);
  const d = body.data;
  const orgWide = await isOrgWideUser(user);
  const branchId = d.branch_id ?? user.branch_id ?? null;

  if (!user.organization_id ||
      (!orgWide && !user.branch_id) ||
      (branchId && !(await assertBranchAccess(user, branchId)))) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const created = await db.transaction(async () =>
    createClientRecordTx(user.organization_id!, branchId, d),
  )();

  await auditExtended({
    actorUserId: user.id,
    action: "client_created",
    entityType: "client",
    entityId: created.id,
    organizationId: user.organization_id,
    newValue: { clientCode: created.clientCode, ...d },
  });
  return c.json({ id: created.id, clientCode: created.clientCode }, 201);
});

clientAdminRoutes.post("/bulk-import", requirePermission("clients", "create"), async (c) => {
  const user = c.get("user");
  const parsed = clientBulkImportSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const orgWide = await isOrgWideUser(user);

  if (!user.organization_id || (!orgWide && !user.branch_id)) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const resolvedBranches: Array<string | null> = [];
  for (const row of parsed.data.clients) {
    const branchId = row.branch_id ?? user.branch_id ?? null;
    if (branchId && !(await assertBranchAccess(user, branchId))) {
      return c.json({ error: "Forbidden" }, 403);
    }
    resolvedBranches.push(branchId);
  }

  const created = await db.transaction(async () => {
    const results: Array<{ id: string; clientCode: string; name: string }> = [];
    for (let idx = 0; idx < parsed.data.clients.length; idx++) {
      results.push(
        await createClientRecordTx(user.organization_id!, resolvedBranches[idx], parsed.data.clients[idx]),
      );
    }
    return results;
  })();

  await auditExtended({
    actorUserId: user.id,
    action: "clients_bulk_imported",
    entityType: "clients",
    entityId: `batch_${created.length}`,
    organizationId: user.organization_id,
    newValue: { count: created.length, clientCodes: created.map((r) => r.clientCode) },
  });

  return c.json({ importedCount: created.length, clients: created }, 201);
});

// Contacts
clientAdminRoutes.get("/contacts", requirePermission("clients", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);

  if (!user.organization_id || (!orgWide && !user.branch_id)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const clientId = c.req.query("clientId");
  let sql = `
    SELECT cc.*, c.name as client_name
    FROM client_contacts cc
    JOIN clients c ON c.id = cc.client_id
    WHERE c.organization_id = ?
    ${orgWide ? "" : "AND c.branch_id = ?"}
  `;
  const params: unknown[] = orgWide
    ? [user.organization_id]
    : [user.organization_id, user.branch_id];
  if (clientId) {
    sql += ` AND cc.client_id = ?`;
    params.push(clientId);
  }
  sql += ` ORDER BY cc.is_primary DESC, cc.name ASC`;
  return c.json({ contacts: await db.prepare(sql).all(...params) });
});

clientAdminRoutes.post("/contacts", requirePermission("clients", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    clientId: string;
    name: string;
    email: string;
    phone?: string;
    title?: string;
    contact_type?: string;
    billing_responsibility?: boolean;
    escalation_responsibility?: boolean;
  };
  if (!body.clientId || !body.name || !body.email) {
    return c.json({ error: "clientId, name, and email are required" }, 400);
  }
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);

  if (!user.organization_id || (!orgWide && !user.branch_id)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const ownedClient = await db.prepare(
    `SELECT id FROM clients
     WHERE id = ? AND organization_id = ?
     ${orgWide ? "" : "AND branch_id = ?"}`
  ).get(body.clientId, user.organization_id,
    ...(orgWide ? [] : [user.branch_id]));

  if (!ownedClient) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const contactId = id("cc_");
  await db.prepare(
    `INSERT INTO client_contacts (id, client_id, name, email, phone, title, contact_type, billing_responsibility, escalation_responsibility, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
  ).run(
    contactId,
    body.clientId,
    body.name,
    body.email,
    body.phone ?? null,
    body.title ?? null,
    body.contact_type ?? "primary",
    body.billing_responsibility ? 1 : 0,
    body.escalation_responsibility ? 1 : 0,
  );
  return c.json({ id: contactId }, 201);
});

// Sites (admin all-sites view + create)
clientAdminRoutes.get("/all-sites", requirePermission("clients", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);

  if (!user.organization_id || (!orgWide && !user.branch_id)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const rows = await db
    .prepare(
      `SELECT s.*, c.name as client_name,
         (SELECT COUNT(*) FROM deployments d WHERE d.site_id = s.id AND d.status = 'active') as active_deployments
       FROM client_sites s
       JOIN clients c ON c.id = s.client_id
       WHERE c.organization_id = ?
       ${orgWide ? "" : "AND s.branch_id = ?"}
       ORDER BY s.created_at DESC`,
    )
    .all(user.organization_id,
      ...(orgWide ? [] : [user.branch_id]));
  return c.json({ sites: rows });
});

clientAdminRoutes.post("/sites", requirePermission("clients", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    clientId: string;
    name: string;
    address: string;
    city: string;
    state: string;
    pincode?: string;
    latitude?: number | null;
    longitude?: number | null;
    geofence_radius_m?: number;
    required_guards?: number;
    required_supervisors?: number;
    security_instructions?: string;
  };
  if (!body.clientId || !body.name || !body.address || !body.city || !body.state) {
    return c.json({ error: "clientId, name, address, city, and state are required" }, 400);
  }
  const orgWide = await isOrgWideUser(user);

  if (!user.organization_id || (!orgWide && !user.branch_id)) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const ownedClient = await db.prepare(
    `SELECT id FROM clients
     WHERE id = ? AND organization_id = ?
     ${orgWide ? "" : "AND branch_id = ?"}`
  ).get(body.clientId, user.organization_id,
    ...(orgWide ? [] : [user.branch_id]));

  if (!ownedClient) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const siteId = id("site_");
  const siteCode = `ST-${id("").slice(0, 6).toUpperCase()}`;
  const qrToken = `SITE-${id("").slice(0, 8).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO client_sites (
       id, site_code, client_id, branch_id, name, address, city, state, pincode,
       latitude, longitude, geofence_radius_m, qr_token, required_guards, required_supervisors, security_instructions, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
  ).run(
    siteId,
    siteCode,
    body.clientId,
    user.branch_id ?? null,
    body.name,
    body.address,
    body.city,
    body.state,
    body.pincode ?? null,
    body.latitude ?? null,
    body.longitude ?? null,
    body.geofence_radius_m ?? 150,
    qrToken,
    body.required_guards ?? 0,
    body.required_supervisors ?? 0,
    body.security_instructions ?? null,
  );
  return c.json({ id: siteId, siteCode, qrToken }, 201);
});

// Client portal accounts
clientAdminRoutes.get("/accounts", requirePermission("clients", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);
  const accounts = await db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.role, u.client_id, c.name as client_name, u.is_active, u.last_login_at
       FROM users u
       LEFT JOIN clients c ON c.id = u.client_id
       WHERE u.role IN ('client_org_admin', 'client_site_manager')
         AND u.organization_id = ?
         AND (u.client_id IS NULL OR c.organization_id = u.organization_id)
         AND (? = 1 OR u.branch_id = ?)
       ORDER BY u.created_at DESC`,
    )
    .all(user.organization_id, orgWide ? 1 : 0, user.branch_id ?? null);
  return c.json({ accounts });
});

// Service requests
clientAdminRoutes.get("/service-requests", requirePermission("clients", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);
  const requests = await db
    .prepare(
      `SELECT sr.*, c.name as client_name, s.name as site_name
       FROM service_requests sr
       JOIN clients c ON c.id = sr.client_id
       LEFT JOIN client_sites s ON s.id = sr.site_id
         AND s.client_id = sr.client_id
       WHERE c.organization_id = ?
         AND (? = 1 OR s.branch_id = ?)
       ORDER BY sr.created_at DESC`,
    )
    .all(user.organization_id, orgWide ? 1 : 0, user.branch_id ?? null);
  return c.json({ serviceRequests: requests });
});

clientAdminRoutes.post("/service-requests", requirePermission("clients", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    clientId: string;
    siteId?: string;
    requestType: string;
    description: string;
    effectiveDate?: string;
    priority?: string;
  };
  if (!body.clientId || !body.requestType || !body.description) {
    return c.json({ error: "clientId, requestType, and description are required" }, 400);
  }
  const orgWide = await isOrgWideUser(user);

  const client = await db.prepare(`
    SELECT id FROM clients
    WHERE id = ? AND organization_id = ?
  `).get(body.clientId, user.organization_id);

  if (!client) {
    return c.json({ error: "Client not found" }, 404);
  }

  if (body.siteId) {
    const site = await db.prepare(`
      SELECT id FROM client_sites
      WHERE id = ? AND client_id = ?
        AND (? = 1 OR branch_id = ?)
    `).get(
      body.siteId, body.clientId,
      orgWide ? 1 : 0, user.branch_id ?? null
    );

    if (!site) {
      return c.json({ error: "Site not found" }, 404);
    }
  } else if (!orgWide) {
    return c.json({ error: "An authorized site is required" }, 403);
  }

  const srId = id("sr_");
  const requestCode = `SR-${id("").slice(0, 6).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO service_requests (id, request_code, client_id, site_id, request_type, description, effective_date, priority, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    srId,
    requestCode,
    body.clientId,
    body.siteId ?? null,
    body.requestType,
    body.description,
    body.effectiveDate ?? null,
    body.priority ?? "medium",
    user.id,
  );
  return c.json({ id: srId, requestCode }, 201);
});

clientAdminRoutes.post("/service-requests/:id/resolve", requirePermission("clients", "approve"), async (c) => {
  const { status, resolution } = (await c.req.json().catch(() => ({}))) as {
    status: "approved" | "rejected";
    resolution?: string;
  };
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);

  if (!["approved", "rejected"].includes(status)) {
    return c.json({ error: "Invalid decision" }, 400);
  }

  const result = await db.prepare(`
    UPDATE service_requests
    SET approval_status = ?, resolution = ?, updated_at = ?
    WHERE id = ?
      AND EXISTS (
        SELECT 1 FROM clients cl
        WHERE cl.id = service_requests.client_id
          AND cl.organization_id = ?
      )
      AND (
        ? = 1 OR EXISTS (
          SELECT 1 FROM client_sites cs
          WHERE cs.id = service_requests.site_id
            AND cs.client_id = service_requests.client_id
            AND cs.branch_id = ?
        )
      )
  `).run(
    status, resolution ?? null, nowIso(),
    c.req.param("id"), user.organization_id,
    orgWide ? 1 : 0, user.branch_id ?? null
  );

  if (!result.changes) {
    return c.json({ error: "Request not found" }, 404);
  }
  return c.json({ ok: true });
});

// Contracts & Renewals
clientAdminRoutes.get("/contracts", requirePermission("clients", "view"), async (c) => {

  const actor = c.get("user");
  if (!actor?.organization_id) {
    return c.json({ error: "Organization required" }, 403);
  }
  if (!(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contracts = await db
    .prepare(
      `SELECT ctr.*,
              COALESCE(c.name, ctr.company_name, dr.organization_name) as client_name,
              COALESCE(ctr.quotation_code, q.quote_code) as quote_code,
              dr.request_code,
              l.lead_code,
              s.survey_code,
              exec.full_name as sales_executive_name,
              ab.full_name as approved_by_name,
              cb.full_name as created_by_name
       FROM contracts ctr
       LEFT JOIN clients c ON c.id = ctr.client_id
       LEFT JOIN quotations q ON q.id = ctr.quotation_id
       LEFT JOIN deployment_requests dr ON dr.id = ctr.deployment_request_id
       LEFT JOIN leads l ON l.id = ctr.lead_id
       LEFT JOIN site_surveys s ON s.id = ctr.site_survey_id
       LEFT JOIN users exec ON exec.id = ctr.sales_executive_id
       LEFT JOIN users ab ON ab.id = ctr.approved_by
       LEFT JOIN users cb ON cb.id = ctr.created_by
       WHERE (
         c.organization_id = ?
         OR (ctr.client_id IS NULL AND cb.organization_id = ?)
       )
       ORDER BY ctr.created_at DESC`,
    )
    .all(actor.organization_id, actor.organization_id) as Array<Record<string, unknown>>;

  return c.json({
    contracts: contracts.map((ctr) => ({
      ...ctr,
      line_items: JSON.parse(String(ctr.line_items || "[]")),
      approval_history: JSON.parse(String(ctr.approval_history || "[]")),
    })),
  });
});

clientAdminRoutes.patch("/contracts/:id", requirePermission("clients", "edit"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contractId = c.req.param("id");
  const existing = await db.prepare(`SELECT ctr.* FROM contracts ctr
    LEFT JOIN clients cl ON cl.id = ctr.client_id
    LEFT JOIN users creator ON creator.id = ctr.created_by
    WHERE ctr.id = ? AND (cl.organization_id = ? OR
      (ctr.client_id IS NULL AND creator.organization_id = ?))`)
    .get(contractId, actor.organization_id, actor.organization_id) as
    | Record<string, any>
    | undefined;
  if (!existing) return c.json({ error: "Contract not found" }, 404);
  if (!["draft", "rejected"].includes(existing.status)) {
    return c.json({ error: "Only draft or rejected contracts can be edited" }, 400);
  }

  const parsed = contractSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const now = nowIso();
  const isDraft = d.mode === "draft";
  const nextStatus = isDraft ? "draft" : "pending_approval";
  const nextApprovalStatus = isDraft ? "pending" : "pending_approval";
  const history = JSON.parse(String(existing.approval_history || "[]")) as any[];
  history.push({
    action: isDraft ? "draft_updated" : "submitted_for_approval",
    by: actor.full_name,
    byId: actor.id,
    at: now,
    remarks: isDraft ? "Draft updated" : "Submitted for management approval",
  });

  await db.prepare(
    `UPDATE contracts SET
       contract_title = ?, contract_type = ?, contract_date = ?, start_date = ?, end_date = ?, contract_months = ?,
       service_type = ?, billing_cycle = ?, billing_frequency = ?, notice_period_days = ?, renewal_terms = ?,
       payment_terms = ?, payment_due_days = ?, scope_of_services = ?, duty_hours = ?, attendance_requirements = ?,
       replacement_policy = ?, client_responsibilities = ?, agency_responsibilities = ?, sla_requirements = ?,
       termination_conditions = ?, renewal_conditions = ?, additional_terms = ?, internal_remarks = ?,
       customer_rep_name = ?, customer_rep_designation = ?, company_rep_name = ?, company_rep_designation = ?,
       supporting_document = ?, signed_document = ?, customer_signed_at = ?, company_signed_at = ?,
       status = ?, approval_status = ?, approval_history = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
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
    d.supportingDocument ?? existing.supporting_document ?? null,
    d.signedDocument ?? existing.signed_document ?? null,
    d.customerSignedAt || null,
    d.companySignedAt || null,
    nextStatus,
    nextApprovalStatus,
    JSON.stringify(history),
    now,
    contractId,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: isDraft ? "contract_updated" : "contract_submitted_for_approval",
    entityType: "contract",
    entityId: contractId,
    organizationId: actor.organization_id,
    newValue: { status: nextStatus },
  });

  return c.json({ ok: true, status: nextStatus });
});

clientAdminRoutes.post("/contracts/:id/submit", requirePermission("clients", "edit"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contractId = c.req.param("id");
  const existing = await db.prepare(`SELECT ctr.* FROM contracts ctr
    LEFT JOIN clients cl ON cl.id = ctr.client_id
    LEFT JOIN users creator ON creator.id = ctr.created_by
    WHERE ctr.id = ? AND (cl.organization_id = ? OR
      (ctr.client_id IS NULL AND creator.organization_id = ?))`)
    .get(contractId, actor.organization_id, actor.organization_id) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Contract not found" }, 404);
  if (existing.status !== "draft") return c.json({ error: "Only draft contracts can be submitted" }, 400);

  const now = nowIso();
  const history = JSON.parse(String(existing.approval_history || "[]")) as any[];
  history.push({ action: "submitted_for_approval", by: actor.full_name, byId: actor.id, at: now, remarks: "Submitted for approval" });

  await db.prepare(
    `UPDATE contracts SET status = 'pending_approval', approval_status = 'pending_approval', approval_history = ?, updated_at = ? WHERE id = ?`,
  ).run(JSON.stringify(history), now, contractId);
  await auditExtended({
    actorUserId: actor.id,
    action: "contract_submitted_for_approval",
    entityType: "contract",
    entityId: contractId,
    organizationId: actor.organization_id,
  });
  return c.json({ ok: true, status: "pending_approval" });
});

clientAdminRoutes.post("/contracts/:id/approve", requirePermission("clients", "approve"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contractId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    decision?: "approve" | "reject";
    remarks?: string;
  };
  if (!body.decision || !["approve", "reject"].includes(body.decision)) {
    return c.json({ error: "Decision must be approve or reject" }, 400);
  }
  const existing = await db.prepare(`SELECT ctr.* FROM contracts ctr
    LEFT JOIN clients cl ON cl.id = ctr.client_id
    LEFT JOIN users creator ON creator.id = ctr.created_by
    WHERE ctr.id = ? AND (cl.organization_id = ? OR
      (ctr.client_id IS NULL AND creator.organization_id = ?))`)
    .get(contractId, actor.organization_id, actor.organization_id) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Contract not found" }, 404);
  if (existing.status !== "pending_approval") {
    return c.json({ error: "Only contracts pending approval can be reviewed" }, 400);
  }
  if (body.decision === "reject" && !body.remarks?.trim()) {
    return c.json({ error: "Rejection reason / requested changes remarks are required" }, 400);
  }

  const now = nowIso();
  const approved = body.decision === "approve";
  const nextStatus = approved ? "approved" : "draft";
  const nextApprovalStatus = approved ? "approved" : "rejected";
  const history = JSON.parse(String(existing.approval_history || "[]")) as any[];
  history.push({
    action: approved ? "approved" : "rejected",
    by: actor.full_name,
    byId: actor.id,
    at: now,
    remarks: body.remarks?.trim() || (approved ? "Approved by management" : "Changes requested"),
  });

  await db.prepare(
    `UPDATE contracts SET
       status = ?,
       approval_status = ?,
       approved_by = CASE WHEN ? = 1 THEN ? ELSE approved_by END,
       approved_at = CASE WHEN ? = 1 THEN ? ELSE approved_at END,
       approval_remarks = CASE WHEN ? = 1 THEN ? ELSE approval_remarks END,
       rejection_reason = CASE WHEN ? = 0 THEN ? ELSE NULL END,
       approval_history = ?,
       updated_at = ?
     WHERE id = ?`,
  ).run(
    nextStatus,
    nextApprovalStatus,
    approved ? 1 : 0,
    actor.id,
    approved ? 1 : 0,
    now,
    approved ? 1 : 0,
    body.remarks?.trim() || null,
    approved ? 1 : 0,
    body.remarks?.trim() || null,
    JSON.stringify(history),
    now,
    contractId,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: approved ? "contract_approved" : "contract_rejected",
    entityType: "contract",
    entityId: contractId,
    organizationId: actor.organization_id,
    newValue: { status: nextStatus, approvalStatus: nextApprovalStatus, remarks: body.remarks ?? null },
  });
  return c.json({ ok: true, status: nextStatus, approvalStatus: nextApprovalStatus });
});

clientAdminRoutes.post("/contracts/:id/send-signature", requirePermission("clients", "edit"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contractId = c.req.param("id");
  const existing = await db.prepare(`SELECT ctr.* FROM contracts ctr
    LEFT JOIN clients cl ON cl.id = ctr.client_id
    LEFT JOIN users creator ON creator.id = ctr.created_by
    WHERE ctr.id = ? AND (cl.organization_id = ? OR
      (ctr.client_id IS NULL AND creator.organization_id = ?))`)
    .get(contractId, actor.organization_id, actor.organization_id) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Contract not found" }, 404);
  if (existing.status !== "approved" || existing.approval_status !== "approved") {
    return c.json({ error: "Contract must be approved before sending for signature" }, 400);
  }
  const now = nowIso();
  const history = JSON.parse(String(existing.approval_history || "[]")) as any[];
  history.push({ action: "sent_for_signature", by: actor.full_name, byId: actor.id, at: now, remarks: "Sent for customer & company signatures" });
  await db.prepare(
    `UPDATE contracts SET status = 'sent_for_signature', signing_status = 'sent_for_signature', approval_history = ?, updated_at = ? WHERE id = ?`,
  ).run(JSON.stringify(history), now, contractId);
  await auditExtended({
    actorUserId: actor.id,
    action: "contract_sent_for_signature",
    entityType: "contract",
    entityId: contractId,
    organizationId: actor.organization_id,
  });
  return c.json({ ok: true, status: "sent_for_signature" });
});

clientAdminRoutes.post("/contracts/:id/sign", requirePermission("clients", "edit"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contractId = c.req.param("id");
  const existing = await db.prepare(`SELECT ctr.* FROM contracts ctr
    LEFT JOIN clients cl ON cl.id = ctr.client_id
    LEFT JOIN users creator ON creator.id = ctr.created_by
    WHERE ctr.id = ? AND (cl.organization_id = ? OR
      (ctr.client_id IS NULL AND creator.organization_id = ?))`)
    .get(contractId, actor.organization_id, actor.organization_id) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Contract not found" }, 404);
  if (existing.status !== "sent_for_signature" || existing.approval_status !== "approved") {
    return c.json({ error: "Contract must be approved and issued before signing" }, 400);
  }

  const customerHistory = JSON.parse(
    String(existing.approval_history || "[]")
  ) as any[];

  const typedSignature = customerHistory.some((h) =>
    h.action === "customer_typed_signature" &&
    h.consent === true &&
    h.method === "typed_name" &&
    Boolean(h.byId) &&
    h.by === existing.customer_rep_name &&
    h.at === existing.customer_signed_at &&
    Number(h.version) === Number(existing.version_number)
  );

  if (!existing.customer_signed_at ||
      (!existing.signed_document && !typedSignature)) {
    return c.json({ error: "Awaiting customer signed agreement" }, 409);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    customerRepName?: string;
    customerRepDesignation?: string;
    companyRepName?: string;
    companyRepDesignation?: string;
    customerSignedAt?: string;
    companySignedAt?: string;
    signedDocument?: string | null;
  };

  const customerSignedAt = existing.customer_signed_at;
  if (
    typeof body.companyRepName !== "string" ||
    body.companyRepName.trim().length < 2 ||
    body.companyRepName.trim().toLowerCase() !==
      String(actor.full_name || "").trim().toLowerCase() ||
    body.companyRepName.trim().toLowerCase() !==
      String(existing.company_rep_name || "").trim().toLowerCase()
  ) {
    return c.json({
      error: "The designated company representative must sign using their own account and full name"
    }, 400);
  }

  const companySignedAt = nowIso();
  const bothSigned = Boolean(customerSignedAt && companySignedAt);
  const signingStatus = bothSigned ? "signed" : customerSignedAt || companySignedAt ? "partially_signed" : existing.signing_status;
  const nextStatus = bothSigned ? "signed" : existing.status;
  const now = nowIso();
  const history = JSON.parse(String(existing.approval_history || "[]")) as any[];
  history.push({
    action: bothSigned ? "company_typed_signature" : "signature_recorded",
    method: "typed_name",
    consent: true,
    version: Number(existing.version_number),
    by: actor.full_name,
    byId: actor.id,
    at: now,
    remarks: bothSigned ? "Signed by both customer and company" : "Partial signature recorded",
  });

  await db.prepare(
    `UPDATE contracts SET
       customer_rep_name = COALESCE(?, customer_rep_name),
       customer_rep_designation = COALESCE(?, customer_rep_designation),
       company_rep_name = COALESCE(?, company_rep_name),
       company_rep_designation = COALESCE(?, company_rep_designation),
       customer_signed_at = ?,
       company_signed_at = ?,
       signed_document = COALESCE(?, signed_document),
       signing_status = ?,
       status = ?,
       signed_at = CASE WHEN ? = 1 THEN ? ELSE signed_at END,
       approval_history = ?,
       updated_at = ?
     WHERE id = ?`,
  ).run(
    existing.customer_rep_name || null,
    existing.customer_rep_designation || null,
    body.companyRepName?.trim() || null,
    body.companyRepDesignation?.trim() || null,
    customerSignedAt,
    companySignedAt,
    body.signedDocument || null,
    signingStatus,
    nextStatus,
    bothSigned ? 1 : 0,
    now,
    JSON.stringify(history),
    now,
    contractId,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: bothSigned ? "contract_signed" : "contract_partially_signed",
    entityType: "contract",
    entityId: contractId,
    organizationId: actor.organization_id,
    newValue: { signingStatus, status: nextStatus },
  });
  return c.json({ ok: true, status: nextStatus, signingStatus });
});

clientAdminRoutes.post("/contracts/:id/activate", requirePermission("clients", "approve"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contractId = c.req.param("id");
  const ctr = await db.prepare(`SELECT ctr.* FROM contracts ctr
    LEFT JOIN clients cl ON cl.id = ctr.client_id
    LEFT JOIN users creator ON creator.id = ctr.created_by
    WHERE ctr.id = ? AND (cl.organization_id = ? OR
      (ctr.client_id IS NULL AND creator.organization_id = ?))`)
    .get(contractId, actor.organization_id, actor.organization_id) as Record<string, any> | undefined;
  if (!ctr) return c.json({ error: "Contract not found" }, 404);
  if (ctr.approval_status !== "approved") {
    return c.json({ error: "Contract must be approved before activation" }, 400);
  }
  const signatureHistory = JSON.parse(
    String(ctr.approval_history || "[]")
  ) as any[];

  const customerSignature = signatureHistory.find((h) =>
    h.action === "customer_typed_signature" &&
    h.method === "typed_name" &&
    h.consent === true &&
    h.byId &&
    h.by === ctr.customer_rep_name &&
    h.at === ctr.customer_signed_at &&
    Number(h.version) === Number(ctr.version_number)
  );

  const companySignature = signatureHistory.find((h) =>
    h.action === "company_typed_signature" &&
    h.method === "typed_name" &&
    h.consent === true &&
    h.byId &&
    Number(h.version) === Number(ctr.version_number)
  );

  if (
    ctr.signing_status !== "signed" ||
    ctr.status !== "signed" ||
    !ctr.customer_signed_at ||
    !ctr.company_signed_at ||
    (!ctr.signed_document && !(customerSignature && companySignature))
  ) {
    return c.json({ error: "Contract must be signed by both parties before activation" }, 400);
  }
  if (ctr.status === "active") {
    return c.json({ error: "Contract is already active" }, 409);
  }

  const req = ctr.deployment_request_id
    ? (await db.prepare(`SELECT * FROM deployment_requests WHERE id = ?`).get(ctr.deployment_request_id) as Record<string, any> | undefined)
    : undefined;
  const companyName = String(ctr.company_name || req?.organization_name || "Client");
  const now = nowIso();

  if (!actor.organization_id) {
    return c.json({ error: "Organization context required" }, 403);
  }

  if (!customerSignature || !ctr.deployment_request_id) {
    return c.json({
      error: "Verified customer account and linked deployment request required"
    }, 409);
  }

  const customer = await db.prepare(`
    SELECT u.id, u.client_id, u.organization_id
    FROM users u
    WHERE u.id = ?
      AND u.role = 'client_org_admin'
      AND u.is_active = 1
      AND EXISTS (
        SELECT 1 FROM service_requests sr
        WHERE sr.user_id = u.id
          AND (
            sr.deployment_request_id = ?
            OR EXISTS (
              SELECT 1 FROM leads l
              WHERE (l.id = sr.lead_id OR l.service_request_id = sr.id)
                AND l.converted_request_id = sr.id
            )
          )
      )
  `).get(
    customerSignature.byId,
    ctr.deployment_request_id,
    ctr.deployment_request_id
  ) as any;

  if (!customer ||
      (customer.organization_id &&
       customer.organization_id !== actor.organization_id)) {
    return c.json({ error: "Customer ownership verification failed" }, 409);
  }

  if (customer.client_id && customer.client_id !== ctr.client_id) {
    return c.json({ error: "Customer already linked to another client" }, 409);
  }

  let clientId = ctr.client_id as string | null;

  if (clientId) {
    const linked = await db.prepare(`
      SELECT id FROM clients
      WHERE id = ? AND organization_id = ?
    `).get(clientId, actor.organization_id);

    if (!linked || customer.client_id !== clientId) {
      return c.json({ error: "Existing client link requires review" }, 409);
    }
  }
  await db.transaction(async () => {
    const locked = await db.prepare(`
      SELECT status, approval_history, updated_at
      FROM contracts WHERE id = ? FOR UPDATE
    `).get(contractId) as any;

    if (!locked || locked.status !== "signed" ||
        locked.approval_history !== ctr.approval_history ||
        locked.updated_at !== ctr.updated_at) {
      throw new Error("Contract changed. Refresh before activation.");
    }

    const lockedCustomer = await db.prepare(`
      SELECT client_id FROM users WHERE id = ? FOR UPDATE
    `).get(customer.id) as any;

    if (!lockedCustomer ||
        lockedCustomer.client_id !== customer.client_id) {
      throw new Error("Customer account changed. Review before activation.");
    }

    if (!clientId) {
      // Never link an account to another company by name alone.
      const existingClient = undefined as { id: string } | undefined;
      if (existingClient) {
        clientId = existingClient.id;
      } else {
        clientId = id("cli_");
        const org = { id: actor.organization_id };
        const clientCode = await allocateClientDisplayCode();
        await db.prepare(
          `INSERT INTO clients (id, organization_id, client_code, name, industry, billing_address, payment_terms, account_manager_id, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        ).run(
          clientId,
          org.id,
          clientCode,
          companyName,
          req?.industry_type || "Commercial",
          ctr.billing_address || ctr.service_location || null,
          ctr.payment_terms || "Net 15",
          ctr.sales_executive_id || null,
        );
      }
    }

    const existingSite = await db
      .prepare(`SELECT id FROM client_sites WHERE client_id = ? LIMIT 1`)
      .get(clientId) as { id: string } | undefined;
    if (!existingSite) {
      const siteId = id("site_");
      await db.prepare(
        `INSERT INTO client_sites (
           id, client_id, site_code, name, address, city, state, pincode,
           required_guards, required_supervisors, qr_token, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      ).run(
        siteId,
        clientId,
        `ST-${id("").slice(0, 6).toUpperCase()}`,
        `${companyName} Site`,
        req?.location_address || ctr.service_location || "",
        req?.city || "",
        req?.state || "",
        req?.pincode || "",
        Number(ctr.guards_count || req?.guards_required || 0),
        Number(ctr.supervisors_count || req?.supervisors_required || 0),
        `SITE-${id("").slice(0, 8).toUpperCase()}`,
      );
    }

    await db.prepare(`
      INSERT INTO client_account_memberships
        (id, user_id, client_id, role, status)
      VALUES (?, ?, ?, 'client_org_admin', 'active')
      ON CONFLICT (user_id, client_id) DO NOTHING
    `).run(id("cam_"), customer.id, clientId);

    await db.prepare(`
      UPDATE users SET client_id = ? WHERE id = ?
    `).run(clientId, customer.id);

    const history = JSON.parse(String(ctr.approval_history || "[]")) as any[];
    history.push({ action: "activated", by: actor.full_name, byId: actor.id, at: now, remarks: "Contract activated and client linked" });

    await db.prepare(`UPDATE contracts SET client_id = ?, status = 'active', approval_history = ?, updated_at = ? WHERE id = ?`).run(
      clientId,
      JSON.stringify(history),
      now,
      contractId,
    );

    if (ctr.deployment_request_id) {
      await db.prepare(`UPDATE deployment_requests SET status = 'contract_approved', client_id = ?, updated_at = ? WHERE id = ?`).run(
        clientId,
        now,
        ctr.deployment_request_id,
      );
      await db.prepare(`UPDATE leads SET status = 'won', updated_at = ? WHERE converted_request_id = ?`).run(
        now,
        ctr.deployment_request_id,
      );
    } else if (ctr.lead_id) {
      await db.prepare(`UPDATE leads SET status = 'won', updated_at = ? WHERE id = ?`).run(now, ctr.lead_id);
    }
  })();

  await notifyRole("operations_manager", {
    title: "Contract activated — deployment planning ready",
    body: `${ctr.contract_code} (${companyName}) is active (${ctr.guards_count || 0}G / ${ctr.supervisors_count || 0}S).`,
    category: "contract",
    meta: { contractId, clientId },
  }, c.get("user").organization_id);
  await auditExtended({
    actorUserId: actor.id,
    action: "contract_activated",
    entityType: "contract",
    entityId: contractId,
    organizationId: actor.organization_id,
    newValue: { clientId, status: "active" },
  });

  return c.json({ ok: true, status: "active", clientId });
});

clientAdminRoutes.post("/contracts/:id/terminate", requirePermission("clients", "approve"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const contractId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { status?: "terminated" | "cancelled"; reason?: string };
  const targetStatus = body.status === "cancelled" ? "cancelled" : "terminated";
  const ctr = await db.prepare(`SELECT ctr.* FROM contracts ctr
    LEFT JOIN clients cl ON cl.id = ctr.client_id
    LEFT JOIN users creator ON creator.id = ctr.created_by
    WHERE ctr.id = ? AND (cl.organization_id = ? OR
      (ctr.client_id IS NULL AND creator.organization_id = ?))`)
    .get(contractId, actor.organization_id, actor.organization_id) as Record<string, any> | undefined;
  if (!ctr) return c.json({ error: "Contract not found" }, 404);

  const now = nowIso();
  const history = JSON.parse(String(ctr.approval_history || "[]")) as any[];
  history.push({ action: targetStatus, by: actor.full_name, byId: actor.id, at: now, remarks: body.reason || targetStatus });
  await db.prepare(`UPDATE contracts SET status = ?, approval_history = ?, updated_at = ? WHERE id = ?`).run(
    targetStatus,
    JSON.stringify(history),
    now,
    contractId,
  );
  await auditExtended({
    actorUserId: actor.id,
    action: `contract_${targetStatus}`,
    entityType: "contract",
    entityId: contractId,
    organizationId: actor.organization_id,
    newValue: { status: targetStatus, reason: body.reason ?? null },
  });
  return c.json({ ok: true, status: targetStatus });
});

clientAdminRoutes.get("/renewals", requirePermission("clients", "view"), async (c) => {

  const actor = c.get("user");
  if (!actor?.organization_id) {
    return c.json({ error: "Organization required" }, 403);
  }
  if (!(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const expiringContracts = await db
    .prepare(
      `SELECT ctr.*, c.name as client_name,
         (NULLIF(ctr.end_date, '')::date - CURRENT_DATE) as days_remaining
       FROM contracts ctr
       JOIN clients c ON c.id = ctr.client_id
       WHERE ctr.status IN ('approved', 'active') AND c.organization_id = ?
       ORDER BY ctr.end_date ASC`,
    )
    .all(actor.organization_id);
  const renewals = await db
    .prepare(
      `SELECT r.*, ctr.contract_code, c.name as client_name
       FROM contract_renewals r
       JOIN contracts ctr ON ctr.id = r.contract_id
       JOIN clients c ON c.id = r.client_id
       WHERE c.organization_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(actor.organization_id);
  return c.json({ expiringContracts, renewals });
});

clientAdminRoutes.post("/contracts/:id/renew", requirePermission("clients", "create"), async (c) => {
  const user = c.get("user");
  const actor = c.get("user");
  if (!actor?.organization_id) {
    return c.json({ error: "Organization required" }, 403);
  }
  if (!(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }

  const contractId = c.req.param("id");
  const ctr = await db.prepare(`SELECT ctr.* FROM contracts ctr
              JOIN clients cl ON cl.id = ctr.client_id
              WHERE ctr.id = ? AND cl.organization_id = ?`).get(contractId, actor.organization_id) as
    | { id: string; client_id: string; amount: number; end_date: string }
    | undefined;
  if (!ctr) return c.json({ error: "Contract not found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as { proposedAmount?: number; notes?: string };
  const renId = id("ren_");
  await db.prepare(
    `INSERT INTO contract_renewals (id, contract_id, client_id, responsible_user_id, renewal_status, proposed_amount, notes)
     VALUES (?, ?, ?, ?, 'in_progress', ?, ?)`,
  ).run(renId, ctr.id, ctr.client_id, user.id, body.proposedAmount ?? ctr.amount, body.notes ?? null);
  return c.json({ id: renId }, 201);
});

// Client detail (MUST stay after static sub-routes)
clientAdminRoutes.get("/detail/:id", requirePermission("clients", "view"), async (c) => {

  const actor = c.get("user");
  if (!actor?.organization_id) {
    return c.json({ error: "Organization required" }, 403);
  }
  if (!(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const cid = c.req.param("id");
  const client = await db.prepare(`SELECT * FROM clients WHERE id = ? AND organization_id = ?`).get(cid, actor.organization_id);
  if (!client) return c.json({ error: "Client not found" }, 404);

  const contacts = await db.prepare(`SELECT * FROM client_contacts WHERE client_id = ?`).all(cid);
  const sites = await db.prepare(`SELECT * FROM client_sites WHERE client_id = ?`).all(cid);
  const contracts = await db.prepare(`SELECT * FROM contracts WHERE client_id = ? ORDER BY created_at DESC`).all(cid);
  const workforce = await db
    .prepare(
      `SELECT d.*, e.full_name, e.employee_code, e.photo_url, e.designation as employee_designation,
              s.name as site_name, s.address as site_address,
              sup.full_name as supervisor_name, sup.employee_code as supervisor_code,
              ctr.contract_code,
              (SELECT sh.name FROM shifts sh WHERE sh.deployment_id = d.id AND sh.status != 'cancelled' ORDER BY CASE WHEN sh.shift_date >= ? THEN 0 ELSE 1 END, sh.shift_date ASC LIMIT 1) as shift_name,
              (SELECT sh.start_time || ' - ' || sh.end_time FROM shifts sh WHERE sh.deployment_id = d.id AND sh.status != 'cancelled' ORDER BY CASE WHEN sh.shift_date >= ? THEN 0 ELSE 1 END, sh.shift_date ASC LIMIT 1) as shift_timing,
              (SELECT sh.status FROM shifts sh WHERE sh.deployment_id = d.id AND sh.status != 'cancelled' ORDER BY CASE WHEN sh.shift_date >= ? THEN 0 ELSE 1 END, sh.shift_date ASC LIMIT 1) as shift_status
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       LEFT JOIN contracts ctr ON ctr.id = d.contract_id
       WHERE d.client_id = ?
       ORDER BY CASE WHEN d.status = 'active' THEN 0 ELSE 1 END, e.full_name ASC`,
    )
    .all(new Date().toISOString().slice(0, 10), new Date().toISOString().slice(0, 10), new Date().toISOString().slice(0, 10), cid);
  const invoices = await db.prepare(`SELECT * FROM invoices WHERE client_id = ? ORDER BY created_at DESC`).all(cid);
  const incidents = await db
    .prepare(
      `SELECT i.*, s.name as site_name FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE s.client_id = ? ORDER BY i.created_at DESC`,
    )
    .all(cid);
  const serviceRequests = await db
    .prepare(`SELECT * FROM service_requests WHERE client_id = ? ORDER BY created_at DESC`)
    .all(cid);

  const activeContractsForManpower = contracts.filter((ctr: any) => ["approved", "active"].includes(String(ctr.status)) && String(ctr.end_date).slice(0, 10) >= new Date().toISOString().slice(0, 10));
  const manpowerByContract = await Promise.all(activeContractsForManpower.map(async (ctr: any) => {
    const req = ctr.deployment_request_id
      ? await db.prepare(`SELECT guards_required, supervisors_required FROM deployment_requests WHERE id = ?`).get(ctr.deployment_request_id) as { guards_required: number; supervisors_required: number } | undefined
      : undefined;
    const requiredGuards = Number(ctr.guards_count || req?.guards_required || 0);
    const requiredSupervisors = Number(ctr.supervisors_count || req?.supervisors_required || 0);
    const deployed = await db.prepare(`SELECT d.*, e.designation FROM deployments d JOIN employees e ON e.id = d.employee_id WHERE d.contract_id = ? AND d.status = 'active'`).all(ctr.id) as Array<any>;
    const assignedGuards = deployed.filter((d) => !String(d.designation || "").toUpperCase().includes("SUPERVISOR")).length;
    const assignedSupervisors = deployed.filter((d) => String(d.designation || "").toUpperCase().includes("SUPERVISOR")).length;
    const employeesPendingShiftAssignment = deployed.filter((d) => d.pending_shift_assignment === 1).length;
    return {
      contractId: ctr.id,
      contractCode: ctr.contract_code,
      contractStatus: ctr.status,
      startDate: ctr.start_date,
      endDate: ctr.end_date,
      requiredGuards,
      assignedGuards,
      remainingGuardVacancies: Math.max(0, requiredGuards - assignedGuards),
      requiredSupervisors,
      assignedSupervisors,
      remainingSupervisorVacancies: Math.max(0, requiredSupervisors - assignedSupervisors),
      employeesWithShifts: deployed.length - employeesPendingShiftAssignment,
      employeesPendingShiftAssignment,
    };
  }));

  return c.json({ client, contacts, sites, contracts, workforce, invoices, incidents, serviceRequests, manpower: manpowerByContract });
});

clientAdminRoutes.get("/site-requests", requirePermission("clients", "view"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id) {
    return c.json({ error: "Organization required" }, 403);
  }
  if (!(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }

  const requests = await db
    .prepare(
      `SELECT r.*, c.name as client_name, u.full_name as requested_by_name
       FROM client_site_requests r
       JOIN clients c ON c.id = r.client_id
       LEFT JOIN users u ON u.id = r.requested_by
       WHERE c.organization_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(actor.organization_id);
  return c.json({ requests });
});

clientAdminRoutes.patch("/site-requests/:id/review", requirePermission("clients", "edit"), async (c) => {
  const actor = c.get("user");
  if (!actor?.organization_id || !(await isOrgWideUser(actor))) {
    return c.json({ error: "Organization-wide access required" }, 403);
  }
  const reqId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { status?: "approved" | "rejected"; admin_notes?: string };
  if (!body.status || !["approved", "rejected"].includes(body.status)) {
    return c.json({ error: "status must be 'approved' or 'rejected'" }, 400);
  }
  return db.transaction(async () => {
  const req = await db.prepare(`SELECT r.* FROM client_site_requests r
    JOIN clients cl ON cl.id = r.client_id
    WHERE r.id = ? AND cl.organization_id = ? FOR UPDATE OF r`)
    .get(reqId, actor.organization_id) as any;
  if (!req) return c.json({ error: "Site request not found" }, 404);

  if (req.status !== "submitted") return c.json({ error: "Request already reviewed" }, 409);
  let createdOrUpdatedSiteId = req.site_id || null;
  if (body.status === "approved") {
    if (req.request_type === "new_site") {
      createdOrUpdatedSiteId = id("site_");
      const siteCode = `SITE-${Date.now().toString(36).toUpperCase().slice(-5)}`;
      const qrToken = `qr_${createdOrUpdatedSiteId}_${Math.random().toString(36).slice(2, 10)}`;
      await db.prepare(
        `INSERT INTO client_sites (
           id, client_id, site_code, name, address, city, state, pincode,
           required_guards, required_supervisors, security_instructions, status, qr_token
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      ).run(
        createdOrUpdatedSiteId,
        req.client_id,
        siteCode,
        req.site_name,
        req.address,
        req.city || "Bengaluru",
        req.state || "Karnataka",
        req.pincode || null,
        req.estimated_guards || 0,
        req.estimated_supervisors || 0,
        req.special_instructions || null,
        qrToken,
      );
    } else if (req.request_type === "update_site" && req.site_id) {
      await db.prepare(
        `UPDATE client_sites SET
           name = COALESCE(?, name),
           address = COALESCE(?, address),
           city = COALESCE(?, city),
           state = COALESCE(?, state),
           pincode = COALESCE(?, pincode),
           required_guards = COALESCE(?, required_guards),
           required_supervisors = COALESCE(?, required_supervisors),
           security_instructions = COALESCE(?, security_instructions)
         WHERE id = ? AND client_id = ?`,
      ).run(
        req.site_name,
        req.address,
        req.city || null,
        req.state || null,
        req.pincode || null,
        req.estimated_guards,
        req.estimated_supervisors,
        req.special_instructions || null,
        req.site_id,
        req.client_id,
      );
    }
  }

  await db.prepare(
    `UPDATE client_site_requests SET status = ?, admin_notes = ?, reviewed_by = ?, reviewed_at = ?, site_id = COALESCE(?, site_id) WHERE id = ?`,
  ).run(body.status, body.admin_notes?.trim() || null, actor.id, nowIso(), createdOrUpdatedSiteId, reqId);

  await auditExtended({
    actorUserId: actor.id,
    action: `admin_site_request_${body.status}`,
    entityType: "client_site_request",
    entityId: reqId,
    newValue: { status: body.status, siteId: createdOrUpdatedSiteId },
  });

  return c.json({ ok: true, status: body.status, siteId: createdOrUpdatedSiteId });
  })();
});
