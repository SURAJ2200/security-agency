import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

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

// List all clients with live summary counts
clientAdminRoutes.get("/", requirePermission("clients", "view"), (c) => {
  const user = c.get("user");
  const rows = db
    .prepare(
      `SELECT c.*,
         b.name as branch_name,
         (SELECT COUNT(*) FROM client_sites s WHERE s.client_id = c.id) as active_sites,
         (SELECT COUNT(*) FROM deployments d WHERE d.client_id = c.id AND d.status = 'active') as deployed_workforce,
         (SELECT COUNT(*) FROM contracts ctr WHERE ctr.client_id = c.id AND ctr.status IN ('approved','active')) as active_contracts,
         (SELECT COALESCE(SUM(inv.amount + inv.gst_amount), 0) FROM invoices inv WHERE inv.client_id = c.id AND inv.status != 'paid') as outstanding_balance
       FROM clients c
       LEFT JOIN branches b ON b.id = c.branch_id
       WHERE c.organization_id = ?
       ORDER BY c.created_at DESC`,
    )
    .all(user.organization_id);
  return c.json({ clients: rows });
});

clientAdminRoutes.post("/", requirePermission("clients", "create"), async (c) => {
  const user = c.get("user");
  const body = clientCreateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);
  const d = body.data;
  const clientId = id("cli_");
  const clientCode = `CL-${id("").slice(0, 6).toUpperCase()}`;

  db.prepare(
    `INSERT INTO clients (id, organization_id, client_code, name, industry, gstin, branch_id, billing_address, payment_terms, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    clientId,
    user.organization_id,
    clientCode,
    d.name,
    d.industry ?? null,
    d.gstin ?? null,
    d.branch_id ?? user.branch_id ?? null,
    d.billing_address ?? null,
    d.payment_terms,
    d.status,
  );

  auditExtended({
    actorUserId: user.id,
    action: "client_created",
    entityType: "client",
    entityId: clientId,
    organizationId: user.organization_id,
    newValue: { clientCode, ...d },
  });
  return c.json({ id: clientId, clientCode }, 201);
});

// Contacts
clientAdminRoutes.get("/contacts", requirePermission("clients", "view"), (c) => {
  const clientId = c.req.query("clientId");
  let sql = `
    SELECT cc.*, c.name as client_name
    FROM client_contacts cc
    JOIN clients c ON c.id = cc.client_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (clientId) {
    sql += ` AND cc.client_id = ?`;
    params.push(clientId);
  }
  sql += ` ORDER BY cc.is_primary DESC, cc.name ASC`;
  return c.json({ contacts: db.prepare(sql).all(...params) });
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
  const contactId = id("cc_");
  db.prepare(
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
clientAdminRoutes.get("/all-sites", requirePermission("clients", "view"), (c) => {
  const rows = db
    .prepare(
      `SELECT s.*, c.name as client_name,
         (SELECT COUNT(*) FROM deployments d WHERE d.site_id = s.id AND d.status = 'active') as active_deployments
       FROM client_sites s
       JOIN clients c ON c.id = s.client_id
       ORDER BY s.created_at DESC`,
    )
    .all();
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
  const siteId = id("site_");
  const siteCode = `ST-${id("").slice(0, 6).toUpperCase()}`;
  const qrToken = `SITE-${id("").slice(0, 8).toUpperCase()}`;
  db.prepare(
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
clientAdminRoutes.get("/accounts", requirePermission("clients", "view"), (c) => {
  const accounts = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.role, u.client_id, c.name as client_name, u.is_active, u.last_login_at
       FROM users u
       LEFT JOIN clients c ON c.id = u.client_id
       WHERE u.role IN ('client_org_admin', 'client_site_manager')
       ORDER BY u.created_at DESC`,
    )
    .all();
  return c.json({ accounts });
});

// Service requests
clientAdminRoutes.get("/service-requests", requirePermission("clients", "view"), (c) => {
  const requests = db
    .prepare(
      `SELECT sr.*, c.name as client_name, s.name as site_name
       FROM service_requests sr
       JOIN clients c ON c.id = sr.client_id
       LEFT JOIN client_sites s ON s.id = sr.site_id
       ORDER BY sr.created_at DESC`,
    )
    .all();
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
  const srId = id("sr_");
  const requestCode = `SR-${id("").slice(0, 6).toUpperCase()}`;
  db.prepare(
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
  db.prepare(
    `UPDATE service_requests SET approval_status = ?, resolution = ?, updated_at = ? WHERE id = ?`,
  ).run(status, resolution ?? null, nowIso(), c.req.param("id"));
  return c.json({ ok: true });
});

// Contracts & Renewals
clientAdminRoutes.get("/contracts", requirePermission("clients", "view"), (c) => {
  const contracts = db
    .prepare(
      `SELECT ctr.*, c.name as client_name, q.quote_code
       FROM contracts ctr
       JOIN clients c ON c.id = ctr.client_id
       LEFT JOIN quotations q ON q.id = ctr.quotation_id
       ORDER BY ctr.created_at DESC`,
    )
    .all();
  return c.json({ contracts });
});

clientAdminRoutes.get("/renewals", requirePermission("clients", "view"), (c) => {
  const expiringContracts = db
    .prepare(
      `SELECT ctr.*, c.name as client_name,
         CAST(julianday(ctr.end_date) - julianday('now') AS INTEGER) as days_remaining
       FROM contracts ctr
       JOIN clients c ON c.id = ctr.client_id
       WHERE ctr.status IN ('approved', 'active')
       ORDER BY ctr.end_date ASC`,
    )
    .all();
  const renewals = db
    .prepare(
      `SELECT r.*, ctr.contract_code, c.name as client_name
       FROM contract_renewals r
       JOIN contracts ctr ON ctr.id = r.contract_id
       JOIN clients c ON c.id = r.client_id
       ORDER BY r.created_at DESC`,
    )
    .all();
  return c.json({ expiringContracts, renewals });
});

clientAdminRoutes.post("/contracts/:id/renew", requirePermission("clients", "create"), async (c) => {
  const user = c.get("user");
  const contractId = c.req.param("id");
  const ctr = db.prepare(`SELECT * FROM contracts WHERE id = ?`).get(contractId) as
    | { id: string; client_id: string; amount: number; end_date: string }
    | undefined;
  if (!ctr) return c.json({ error: "Contract not found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as { proposedAmount?: number; notes?: string };
  const renId = id("ren_");
  db.prepare(
    `INSERT INTO contract_renewals (id, contract_id, client_id, responsible_user_id, renewal_status, proposed_amount, notes)
     VALUES (?, ?, ?, ?, 'in_progress', ?, ?)`,
  ).run(renId, ctr.id, ctr.client_id, user.id, body.proposedAmount ?? ctr.amount, body.notes ?? null);
  return c.json({ id: renId }, 201);
});

// Client detail (MUST stay after static sub-routes)
clientAdminRoutes.get("/detail/:id", requirePermission("clients", "view"), (c) => {
  const cid = c.req.param("id");
  const client = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(cid);
  if (!client) return c.json({ error: "Client not found" }, 404);

  const contacts = db.prepare(`SELECT * FROM client_contacts WHERE client_id = ?`).all(cid);
  const sites = db.prepare(`SELECT * FROM client_sites WHERE client_id = ?`).all(cid);
  const contracts = db.prepare(`SELECT * FROM contracts WHERE client_id = ? ORDER BY created_at DESC`).all(cid);
  const workforce = db
    .prepare(
      `SELECT d.*, e.full_name, e.employee_code, s.name as site_name
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       WHERE d.client_id = ?`,
    )
    .all(cid);
  const invoices = db.prepare(`SELECT * FROM invoices WHERE client_id = ? ORDER BY created_at DESC`).all(cid);
  const incidents = db
    .prepare(
      `SELECT i.*, s.name as site_name FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE s.client_id = ? ORDER BY i.created_at DESC`,
    )
    .all(cid);
  const serviceRequests = db
    .prepare(`SELECT * FROM service_requests WHERE client_id = ? ORDER BY created_at DESC`)
    .all(cid);

  return c.json({ client, contacts, sites, contracts, workforce, invoices, incidents, serviceRequests });
});
