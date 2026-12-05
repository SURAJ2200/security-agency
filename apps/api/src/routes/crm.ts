import { Hono } from "hono";
import { quotationSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";

export const crmRoutes = new Hono();

crmRoutes.post(
  "/quotations",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const parsed = quotationSchema.safeParse(await c.req.json());
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const req = db
      .prepare(`SELECT * FROM deployment_requests WHERE id = ?`)
      .get(parsed.data.deploymentRequestId) as
      | { id: string; request_code: string; contact_email: string; organization_name: string }
      | undefined;
    if (!req) return c.json({ error: "Deployment request not found" }, 404);

    const quoteId = id("qt_");
    const quoteCode = `QT-${id("").slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO quotations (id, deployment_request_id, quote_code, amount, currency, valid_until, notes, line_items, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?)`,
    ).run(
      quoteId,
      req.id,
      quoteCode,
      parsed.data.amount,
      parsed.data.currency,
      parsed.data.validUntil,
      parsed.data.notes || null,
      JSON.stringify(parsed.data.lineItems),
      c.get("user").id,
      nowIso(),
    );
    db.prepare(`UPDATE deployment_requests SET status = 'quotation_sent', updated_at = ? WHERE id = ?`).run(
      nowIso(),
      req.id,
    );
    db.prepare(
      `UPDATE leads SET status = 'quotation_sent', updated_at = ?
       WHERE converted_request_id = ? AND status NOT IN ('won', 'lost')`,
    ).run(nowIso(), req.id);

    const clientUser = db
      .prepare(`SELECT id FROM users WHERE email = ?`)
      .get(req.contact_email) as { id: string } | undefined;
    if (clientUser) {
      notify({
        userId: clientUser.id,
        title: "Quotation ready",
        body: `${quoteCode} for ${req.request_code}`,
        category: "quotation",
        meta: { quoteId },
      });
    }
    audit(c.get("user").id, "create", "quotation", quoteId);
    return c.json({ id: quoteId, quoteCode }, 201);
  },
);

crmRoutes.get("/quotations", requireAuth, (c) => {
  const rows = db
    .prepare(
      `SELECT q.*, dr.request_code, dr.organization_name FROM quotations q
       JOIN deployment_requests dr ON dr.id = q.deployment_request_id
       ORDER BY q.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;
  return c.json({
    quotations: rows.map((r) => ({ ...r, line_items: JSON.parse(String(r.line_items || "[]")) })),
  });
});

crmRoutes.post(
  "/site-surveys",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const body = await c.req.json();
    const surveyId = id("sv_");
    const surveyCode = `SV-${id("").slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO site_surveys (id, survey_code, deployment_request_id, surveyor_id, scheduled_at, findings, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
    ).run(
      surveyId,
      surveyCode,
      body.deploymentRequestId,
      body.surveyorId || null,
      body.scheduledAt,
      body.findings || null,
      nowIso(),
    );
    db.prepare(`UPDATE deployment_requests SET status = 'site_survey', updated_at = ? WHERE id = ?`).run(
      nowIso(),
      body.deploymentRequestId,
    );
    return c.json({ id: surveyId, surveyCode }, 201);
  },
);

crmRoutes.post(
  "/contracts/approve",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager", "finance_manager"),
  async (c) => {
    const body = await c.req.json();
    const quote = db
      .prepare(`SELECT * FROM quotations WHERE id = ?`)
      .get(body.quotationId) as
      | { id: string; deployment_request_id: string; amount: number }
      | undefined;
    if (!quote) return c.json({ error: "Quotation not found" }, 404);
    const req = db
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

    let client = db
      .prepare(`SELECT id FROM clients WHERE name = ?`)
      .get(req.organization_name) as { id: string } | undefined;
    if (!client) {
      const clientId = id("cli_");
      const org = db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
      db.prepare(
        `INSERT INTO clients (id, organization_id, name, industry, status) VALUES (?, ?, ?, ?, 'active')`,
      ).run(clientId, org.id, req.organization_name, req.industry_type);
      client = { id: clientId };
    }

    const siteId = id("site_");
    db.prepare(
      `INSERT INTO client_sites (id, client_id, name, address, city, state, pincode, latitude, longitude, qr_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
    ).run(
      siteId,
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
    const contractId = id("ctr_");
    const contractCode = `CTR-${id("").slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO contracts (id, client_id, quotation_id, deployment_request_id, contract_code, start_date, end_date, amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
    ).run(
      contractId,
      client.id,
      quote.id,
      req.id,
      contractCode,
      req.start_date,
      end.toISOString().slice(0, 10),
      quote.amount,
      nowIso(),
    );
    db.prepare(
      `UPDATE deployment_requests SET status = 'contract_approved', client_id = ?, updated_at = ? WHERE id = ?`,
    ).run(client.id, nowIso(), req.id);
    db.prepare(
      `UPDATE leads SET status = 'won', updated_at = ? WHERE converted_request_id = ?`,
    ).run(nowIso(), req.id);

    notifyRole("operations_manager", {
      title: "Contract approved",
      body: `${contractCode} ready for workforce assignment`,
      category: "contract",
      meta: { contractId, siteId },
    });
    audit(c.get("user").id, "approve", "contract", contractId);
    return c.json({ contractId, contractCode, clientId: client.id, siteId }, 201);
  },
);

crmRoutes.post(
  "/assign-workforce",
  requireAuth,
  requireRoles("super_admin", "operations_manager", "branch_admin"),
  async (c) => {
    const body = await c.req.json();
    const contract = db
      .prepare(`SELECT * FROM contracts WHERE id = ?`)
      .get(body.contractId) as
      | { id: string; client_id: string; start_date: string }
      | undefined;
    if (!contract) return c.json({ error: "Contract not found" }, 404);
    const site = db
      .prepare(`SELECT * FROM client_sites WHERE id = ?`)
      .get(body.siteId) as { id: string } | undefined;
    if (!site) return c.json({ error: "Site not found" }, 404);
    const employee = db
      .prepare(`SELECT * FROM employees WHERE id = ?`)
      .get(body.employeeId) as { id: string; designation: string; user_id: string | null } | undefined;
    if (!employee) return c.json({ error: "Employee not found" }, 404);

    const overlap = db
      .prepare(
        `SELECT id FROM deployments WHERE employee_id = ? AND status = 'active' AND site_id = ?`,
      )
      .get(employee.id, site.id);
    if (overlap) return c.json({ error: "Overlapping active assignment exists" }, 409);

    const deploymentId = id("dep_");
    db.prepare(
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
    db.prepare(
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
      db.prepare(
        `UPDATE deployment_requests SET status = 'workforce_assigned', updated_at = ? WHERE id = ?`,
      ).run(nowIso(), body.deploymentRequestId);
      db.prepare(
        `UPDATE deployment_requests SET status = 'deployment_active', updated_at = ? WHERE id = ?`,
      ).run(nowIso(), body.deploymentRequestId);
    }

    if (employee.user_id) {
      notify({
        userId: employee.user_id,
        title: "New shift assignment",
        body: "You have been assigned to a deployment site.",
        category: "assignment",
        meta: { deploymentId, siteId: site.id },
      });
    }
    const clientAdmins = db
      .prepare(`SELECT id FROM users WHERE client_id = ? AND role LIKE 'client_%'`)
      .all(contract.client_id) as Array<{ id: string }>;
    for (const admin of clientAdmins) {
      notify({
        userId: admin.id,
        title: "Workforce assigned",
        body: "A personnel assignment is now active on your site.",
        category: "deployment",
        meta: { deploymentId },
      });
    }
    audit(c.get("user").id, "assign", "deployment", deploymentId);
    return c.json({ deploymentId }, 201);
  },
);

// --- Stage 2 Extensions: Surveys, Quotation Revisions/Approvals, Pipeline ---
crmRoutes.get(
  "/surveyors",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  (c) => {
    const surveyors = db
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

crmRoutes.get("/site-surveys", requireAuth, (c) => {
  const surveys = db
    .prepare(
      `SELECT s.*, dr.request_code, dr.organization_name, dr.city, dr.state, u.full_name as surveyor_name
       FROM site_surveys s
       JOIN deployment_requests dr ON dr.id = s.deployment_request_id
       LEFT JOIN users u ON u.id = s.surveyor_id
       ORDER BY s.created_at DESC`,
    )
    .all();
  return c.json({ surveys });
});

crmRoutes.post(
  "/site-surveys/:id/assign",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const surveyId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as { surveyorId?: string };
    const surveyorId = body.surveyorId?.trim();
    if (!surveyorId) return c.json({ error: "Surveyor is required" }, 400);

    const survey = db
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

    const surveyor = db
      .prepare(`SELECT id, full_name FROM users WHERE id = ? AND is_active = 1`)
      .get(surveyorId) as { id: string; full_name: string } | undefined;
    if (!surveyor) return c.json({ error: "Surveyor user not found" }, 404);

    db.prepare(`UPDATE site_surveys SET surveyor_id = ? WHERE id = ?`).run(surveyor.id, surveyId);

    notify({
      userId: surveyor.id,
      title: "Site survey assigned",
      body: `You are assigned to survey ${survey.organization_name} (${survey.survey_code || survey.request_code}).`,
      category: "site_survey",
      meta: { surveyId },
    });
    audit(c.get("user").id, "assign", "site_survey", surveyId);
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
    const survey = db.prepare(`SELECT * FROM site_surveys WHERE id = ?`).get(surveyId) as
      | { id: string; deployment_request_id: string }
      | undefined;
    if (!survey) return c.json({ error: "Survey not found" }, 404);

    db.prepare(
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
         completed_at = ?,
         review_status = 'pending'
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
      nowIso(),
      surveyId,
    );

    audit(c.get("user").id, "complete", "site_survey", surveyId);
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
    db.prepare(`UPDATE site_surveys SET review_status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`).run(
      decision,
      c.get("user").id,
      nowIso(),
      surveyId,
    );
    audit(c.get("user").id, `review_${decision}`, "site_survey", surveyId);
    return c.json({ ok: true, reviewStatus: decision });
  },
);

crmRoutes.post(
  "/quotations/:id/approve",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "finance_manager"),
  async (c) => {
    const quoteId = c.req.param("id");
    const quote = db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(quoteId) as
      | { id: string; approval_status: string }
      | undefined;
    if (!quote) return c.json({ error: "Quotation not found" }, 404);
    db.prepare(
      `UPDATE quotations SET approval_status = 'approved', approved_by = ?, approved_at = ? WHERE id = ?`,
    ).run(c.get("user").id, nowIso(), quoteId);
    audit(c.get("user").id, "approve", "quotation", quoteId);
    return c.json({ ok: true });
  },
);

crmRoutes.post(
  "/quotations/:id/revise",
  requireAuth,
  requireRoles("super_admin", "sales_manager"),
  async (c) => {
    const prevId = c.req.param("id");
    const prev = db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(prevId) as
      | {
          id: string;
          deployment_request_id: string;
          version_number: number;
          currency: string;
          valid_until: string;
          notes: string | null;
          status: string;
        }
      | undefined;
    if (!prev) return c.json({ error: "Quotation not found" }, 404);
    if (prev.status === "accepted") {
      return c.json({ error: "Accepted quotations are immutable; create a contract amendment instead." }, 409);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      lineItems: Array<{ description: string; quantity: number; unitPrice: number }>;
      discountAmount?: number;
      taxRate?: number;
      additionalCharges?: number;
      validUntil?: string;
      notes?: string;
    };
    if (!body.lineItems || body.lineItems.length === 0) {
      return c.json({ error: "At least one line item is required" }, 400);
    }

    // Precise monetary calculation in paise (integer cents)
    const subtotalPaise = body.lineItems.reduce(
      (sum, item) => sum + Math.round(item.quantity * item.unitPrice * 100),
      0,
    );
    const discountPaise = Math.round((body.discountAmount || 0) * 100);
    const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
    const taxRate = body.taxRate ?? 18;
    const taxPaise = Math.round((taxablePaise * taxRate) / 100);
    const addPaise = Math.round((body.additionalCharges || 0) * 100);
    const total = (taxablePaise + taxPaise + addPaise) / 100;

    const newId = id("qt_");
    const newCode = `QT-${id("").slice(0, 6).toUpperCase()}-V${(prev.version_number || 1) + 1}`;

    db.prepare(
      `INSERT INTO quotations (
         id, deployment_request_id, quote_code, version_number, subtotal, discount_amount, tax_rate, tax_amount,
         additional_charges, amount, currency, valid_until, notes, line_items, status, approval_status, created_by, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', 'pending', ?, ?)`,
    ).run(
      newId,
      prev.deployment_request_id,
      newCode,
      (prev.version_number || 1) + 1,
      subtotalPaise / 100,
      discountPaise / 100,
      taxRate,
      taxPaise / 100,
      addPaise / 100,
      total,
      prev.currency,
      body.validUntil || prev.valid_until,
      body.notes ?? prev.notes,
      JSON.stringify(body.lineItems),
      c.get("user").id,
      nowIso(),
    );
    db.prepare(`UPDATE quotations SET status = 'superseded' WHERE id = ?`).run(prevId);
    audit(c.get("user").id, "revise", "quotation", newId, { previousId: prevId });
    return c.json({ id: newId, quoteCode: newCode, amount: total }, 201);
  },
);

crmRoutes.get("/pipeline", requireAuth, (c) => {
  const leadsByStatus = db
    .prepare(`SELECT status, COUNT(*) as count FROM leads GROUP BY status`)
    .all() as Array<{ status: string; count: number }>;
  const requestsByStatus = db
    .prepare(`SELECT status, COUNT(*) as count FROM deployment_requests GROUP BY status`)
    .all() as Array<{ status: string; count: number }>;
  const quoteSummary = db
    .prepare(
      `SELECT status, COUNT(*) as count, COALESCE(SUM(amount), 0) as value FROM quotations GROUP BY status`,
    )
    .all() as Array<{ status: string; count: number; value: number }>;

  return c.json({ leadsByStatus, requestsByStatus, quoteSummary });
});
