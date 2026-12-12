import { EMPLOYEE_PORTAL_MODULES, type EmployeeModuleKey } from "@sentricore/shared";
import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireEmployeePerm } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { buildScopeFilter, hasEmployeePerm } from "../services/rbac.js";
import { employeeSelfServiceRoutes } from "./employee-self-service.js";

export const employeePortalRoutes = new Hono();

employeePortalRoutes.use("*", requireAuth);
employeePortalRoutes.route("/", employeeSelfServiceRoutes);

// ─── Bootstrap: Effective Permissions, Dynamic Nav & Dashboard Config ────────

employeePortalRoutes.get("/bootstrap", async (c) => {
  const user = c.get("user");
  const access = c.get("access");

  const nav = EMPLOYEE_PORTAL_MODULES.filter((m) => hasEmployeePerm(access, m.key, "view")).map((m) => ({
    key: m.key,
    label: m.label,
    category: m.category,
    route: m.route,
    icon: m.icon,
    actions: access.employeeModules[m.key]?.actions ?? [],
    scope: access.employeeModules[m.key]?.scope ?? "own",
  }));

  const employee = user.employee_id
    ? await db
        .prepare(
          `SELECT e.id, e.employee_code, e.full_name, e.designation, e.status, e.branch_id,
                  b.name as branch_name, d.name as department_name
           FROM employees e
           LEFT JOIN branches b ON b.id = e.branch_id
           LEFT JOIN departments d ON d.id = e.department_id
           WHERE e.id = ?`,
        )
        .get(user.employee_id)
    : null;

  return c.json({
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      roles: access.roles,
      portalAccess: access.portalAccess,
      branchId: access.branchId,
      departmentId: access.departmentId,
      employeeId: access.employeeId,
    },
    employee,
    nav,
    employeeModules: access.employeeModules,
    dashboardWidgets: access.dashboardWidgets,
  });
});

// ─── Dynamic Dashboard Data (Strictly Filtered by Widgets & Scopes) ──────────

employeePortalRoutes.get("/my-assignments", async (c) => {
  const user = c.get("user");

  if (!user.employee_id) {
    return c.json({ assignments: [] });
  }

  const assignments = await db.prepare(`
    SELECT
      d.id,
      d.status,
      d.start_date,
      d.shift_start,
      d.shift_end,
      ct.contract_code,
      ct.start_date AS contract_start,
      ct.end_date AS contract_end,
      s.name AS site_name,
      s.address AS site_address
    FROM deployments d
    JOIN employees e ON e.id = d.employee_id
    JOIN contracts ct ON ct.id = d.contract_id
    JOIN client_sites s ON s.id = d.site_id
    WHERE d.employee_id = ?
      AND e.organization_id = ?
      AND e.status = 'active'
      AND d.status = 'active'
      AND ct.status = 'active'
    ORDER BY d.start_date ASC
  `).all(user.employee_id, user.organization_id) as any[];

  const today = new Date().toISOString().slice(0, 10);

  return c.json({
    assignments: assignments.map(row => {
      const start = [
        String(row.start_date).slice(0, 10),
        String(row.contract_start).slice(0, 10)
      ].sort()[1];

      return {
        ...row,
        effective_start: start,
        duty_status: today > String(row.contract_end).slice(0, 10)
          ? "Expired"
          : today < start
            ? "Upcoming"
            : "Assigned"
      };
    })
  });
});

employeePortalRoutes.get("/dashboard", requireEmployeePerm("dashboard", "view"), async (c) => {
  const access = c.get("access");
  const widgets = new Set(access.dashboardWidgets);
  const cards: Record<string, any> = {};
  const charts: Record<string, any[]> = {};
  const tasks: any[] = [];
  const today = new Date().toISOString().slice(0, 10);

  if (widgets.has("kpi_my_leads") && hasEmployeePerm(access, "leads", "view")) {
    const f = buildScopeFilter(access, "leads", { assignedCol: "assigned_to", ownCol: "assigned_to" });
    const row = await db.prepare(`SELECT COUNT(*) as c FROM leads WHERE 1=1${f.clause}`).get(...f.params) as { c: number };
    cards.kpi_my_leads = row.c;
  }

  if (widgets.has("kpi_assigned_surveys") && hasEmployeePerm(access, "site_surveys", "view")) {
    const f = buildScopeFilter(access, "site_surveys", { assignedCol: "surveyor_id", ownCol: "surveyor_id" });
    const row = await db
      .prepare(`SELECT COUNT(*) as c FROM site_surveys WHERE status != 'completed'${f.clause}`)
      .get(...f.params) as { c: number };
    cards.kpi_assigned_surveys = row.c;
  }

  if (widgets.has("kpi_quotations") && hasEmployeePerm(access, "quotations", "view")) {
    const f = buildScopeFilter(access, "quotations", { assignedCol: "sales_executive_id", ownCol: "created_by" });
    const row = await db.prepare(`SELECT COUNT(*) as c FROM quotations WHERE 1=1${f.clause}`).get(...f.params) as { c: number };
    cards.kpi_quotations = row.c;
  }

  if (widgets.has("kpi_employees") && hasEmployeePerm(access, "employees", "view")) {
    const f = buildScopeFilter(access, "employees", { branchCol: "branch_id", departmentCol: "department_id", ownCol: "id" });
    const row = await db.prepare(`SELECT COUNT(*) as c FROM employees WHERE status = 'active'${f.clause}`).get(...f.params) as { c: number };
    cards.kpi_employees = row.c;
  }

  if (widgets.has("kpi_pending_leaves") && hasEmployeePerm(access, "leave", "view")) {
    const f = buildScopeFilter(access, "leave", { ownCol: "lr.employee_id", branchCol: "e.branch_id" });
    const row = await db
      .prepare(
        `SELECT COUNT(*) as c FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id WHERE lr.status = 'pending'${f.clause}`,
      )
      .get(...f.params) as { c: number };
    cards.kpi_pending_leaves = row.c;
  }

  if (widgets.has("kpi_attendance_today") && hasEmployeePerm(access, "attendance", "view")) {
    const f = buildScopeFilter(access, "attendance", { ownCol: "a.employee_id", branchCol: "s.branch_id" });
    const row = await db
      .prepare(
        `SELECT COUNT(DISTINCT a.employee_id) as c FROM attendance a
         JOIN client_sites s ON s.id = a.site_id
         WHERE substr(a.recorded_at, 1, 10) = ? AND a.type = 'check_in'${f.clause}`,
      )
      .get(today, ...f.params) as { c: number };
    cards.kpi_attendance_today = row.c;
  }

  if (widgets.has("kpi_pending_payroll") && hasEmployeePerm(access, "payroll", "view")) {
    const row = await db.prepare(`SELECT COUNT(*) as c FROM payroll_runs`).get() as { c: number };
    cards.kpi_pending_payroll = row.c;
  }

  if (widgets.has("kpi_unpaid_invoices") && hasEmployeePerm(access, "invoices", "view")) {
    const row = await db.prepare(`SELECT COUNT(*) as c FROM invoices WHERE status != 'paid'`).get() as { c: number };
    cards.kpi_unpaid_invoices = row.c;
  }

  if (widgets.has("kpi_open_incidents") && hasEmployeePerm(access, "incidents", "view")) {
    const f = buildScopeFilter(access, "incidents", { ownCol: "i.reporter_user_id", assignedCol: "i.assigned_responder", branchCol: "s.branch_id" });
    const row = await db
      .prepare(
        `SELECT COUNT(*) as c FROM incidents i JOIN client_sites s ON s.id = i.site_id WHERE i.status NOT IN ('resolved', 'closed')${f.clause}`,
      )
      .get(...f.params) as { c: number };
    cards.kpi_open_incidents = row.c;
  }

  if (widgets.has("kpi_my_shift")) {
    cards.kpi_my_shift = access.employeeId
      ? await db
          .prepare(
            `SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, s.name as site_name
             FROM shifts sh JOIN client_sites s ON s.id = sh.site_id
             WHERE sh.employee_id = ? AND sh.shift_date >= ?
             ORDER BY sh.shift_date ASC LIMIT 1`,
          )
          .get(access.employeeId, today) ?? null
      : null;
  }

  if (widgets.has("chart_attendance_7d") && hasEmployeePerm(access, "attendance", "view")) {
    const f = buildScopeFilter(access, "attendance", { ownCol: "a.employee_id", branchCol: "s.branch_id" });
    charts.chart_attendance_7d = await db
      .prepare(
        `SELECT substr(a.recorded_at, 1, 10) as label, COUNT(DISTINCT a.employee_id) as value
         FROM attendance a JOIN client_sites s ON s.id = a.site_id
         WHERE substr(a.recorded_at, 1, 10) >= date('now', '-6 days') AND a.type = 'check_in'${f.clause}
         GROUP BY substr(a.recorded_at, 1, 10) ORDER BY label ASC`,
      )
      .all(...f.params);
  }

  if (widgets.has("chart_sales_pipeline") && hasEmployeePerm(access, "leads", "view")) {
    const f = buildScopeFilter(access, "leads", { assignedCol: "assigned_to", ownCol: "assigned_to" });
    charts.chart_sales_pipeline = await db
      .prepare(`SELECT status as label, COUNT(*) as value FROM leads WHERE 1=1${f.clause} GROUP BY status`)
      .all(...f.params);
  }

  if (widgets.has("notif_tasks")) {
    if (hasEmployeePerm(access, "leads", "view")) {
      const f = buildScopeFilter(access, "leads", { assignedCol: "assigned_to", ownCol: "assigned_to" });
      const leads = await db
        .prepare(`SELECT id, COALESCE(organization, name) as title, status FROM leads WHERE 1=1${f.clause} ORDER BY created_at DESC LIMIT 3`)
        .all(...f.params) as any[];
      for (const l of leads) tasks.push({ module: "leads", id: l.id, title: `Lead: ${l.title}`, status: l.status });
    }
    if (hasEmployeePerm(access, "site_surveys", "view")) {
      const f = buildScopeFilter(access, "site_surveys", { assignedCol: "surveyor_id", ownCol: "surveyor_id" });
      const surveys = await db
        .prepare(`SELECT id, survey_code as title, status FROM site_surveys WHERE 1=1${f.clause} ORDER BY created_at DESC LIMIT 3`)
        .all(...f.params) as any[];
      for (const s of surveys) tasks.push({ module: "site_surveys", id: s.id, title: `Survey: ${s.title}`, status: s.status });
    }
  }

  return c.json({
    widgets: access.dashboardWidgets,
    cards,
    charts,
    tasks,
  });
});

// ─── Dynamic Module Data Endpoint (Strict Permission + Scope Enforcement) ─────

employeePortalRoutes.get("/module/:moduleKey", async (c) => {
  const access = c.get("access");
  const moduleKey = c.req.param("moduleKey") as EmployeeModuleKey;

  if (!hasEmployeePerm(access, moduleKey, "view")) {
    return c.json({ error: "Forbidden", message: `Missing ${moduleKey}:view permission` }, 403);
  }

  const rule = access.employeeModules[moduleKey];
  let rows: any[] = [];

  switch (moduleKey) {
    case "leads": {
      const f = buildScopeFilter(access, "leads", { assignedCol: "l.assigned_to", ownCol: "l.assigned_to" });
      rows = await db
        .prepare(
          `SELECT l.id, l.lead_code, l.organization as company_name, l.name as contact_name, l.email, l.phone, l.status, l.priority, l.assigned_to, u.full_name as assigned_name, l.created_at
           FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
           WHERE 1=1${f.clause} ORDER BY l.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "followups": {
      const f = buildScopeFilter(access, "followups", { assignedCol: "l.assigned_to", ownCol: "lf.completed_by" });
      rows = await db
        .prepare(
          `SELECT lf.id, lf.lead_id, l.organization as company_name, lf.follow_up_type, lf.next_action, lf.conversation_notes, lf.status, lf.scheduled_at
           FROM lead_followups lf JOIN leads l ON l.id = lf.lead_id
           WHERE 1=1${f.clause} ORDER BY lf.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "deployment_requests": {
      const f = buildScopeFilter(access, "deployment_requests", { assignedCol: "dr.assigned_to", ownCol: "dr.created_by" });
      rows = await db
        .prepare(
          `SELECT dr.id, dr.request_code, dr.organization_name, dr.city, dr.state, dr.guards_required, dr.supervisors_required, dr.status, dr.start_date
           FROM deployment_requests dr WHERE 1=1${f.clause} ORDER BY dr.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "site_surveys": {
      const f = buildScopeFilter(access, "site_surveys", { assignedCol: "ss.surveyor_id", ownCol: "ss.surveyor_id" });
      rows = await db
        .prepare(
          `SELECT ss.id, ss.survey_code, ss.status, ss.review_status, ss.scheduled_at, ss.recommended_guards, ss.recommended_supervisors,
                  dr.organization_name, dr.city, u.full_name as surveyor_name
           FROM site_surveys ss
           LEFT JOIN deployment_requests dr ON dr.id = ss.deployment_request_id
           LEFT JOIN users u ON u.id = ss.surveyor_id
           WHERE 1=1${f.clause} ORDER BY ss.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "quotations": {
      const f = buildScopeFilter(access, "quotations", { assignedCol: "q.sales_executive_id", ownCol: "q.created_by" });
      rows = await db
        .prepare(
          `SELECT q.id, q.quote_code, q.version_number, q.service_title, q.monthly_total, q.amount, q.valid_until, q.status, q.approval_status
           FROM quotations q WHERE 1=1${f.clause} ORDER BY q.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "contracts": {
      const f = buildScopeFilter(access, "contracts", { assignedCol: "ct.sales_executive_id", ownCol: "ct.created_by" });
      rows = await db
        .prepare(
          `SELECT ct.id, ct.contract_code, ct.contract_title, ct.company_name, ct.start_date, ct.end_date, ct.amount, ct.status
           FROM contracts ct WHERE 1=1${f.clause} ORDER BY ct.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "recruitment": {
      rows = await db
        .prepare(
          `SELECT ja.id, ja.applicant_code, ja.full_name, ja.phone, ja.email, ja.stage, ja.status, jl.title as job_title
           FROM job_applications ja LEFT JOIN job_listings jl ON jl.id = ja.job_id
           ORDER BY ja.created_at DESC LIMIT 100`,
        )
        .all();
      break;
    }
    case "employees": {
      const f = buildScopeFilter(access, "employees", { branchCol: "e.branch_id", departmentCol: "e.department_id", ownCol: "e.id" });
      rows = await db
        .prepare(
          `SELECT e.id, e.employee_code, e.full_name, e.designation, e.status, e.training_status, e.verification_status, b.name as branch_name
           FROM employees e LEFT JOIN branches b ON b.id = e.branch_id
           WHERE 1=1${f.clause} ORDER BY e.full_name ASC LIMIT 150`,
        )
        .all(...f.params);
      await auditExtended({
        actorUserId: access.userId,
        action: "sensitive_employee_directory_viewed",
        entityType: "employees",
        entityId: "list",
        newValue: { count: rows.length, scope: rule?.scope },
      });
      break;
    }
    case "verification": {
      const f = buildScopeFilter(access, "verification", { branchCol: "e.branch_id", ownCol: "ev.employee_id" });
      rows = await db
        .prepare(
          `SELECT ev.id, ev.employee_id, e.employee_code, e.full_name, ev.verification_type, ev.status, ev.verified_at
           FROM employee_verifications ev JOIN employees e ON e.id = ev.employee_id
           WHERE 1=1${f.clause} ORDER BY ev.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "training": {
      const f = buildScopeFilter(access, "training", { branchCol: "e.branch_id", ownCol: "tr.employee_id" });
      rows = await db
        .prepare(
          `SELECT tr.id, tr.title, tr.status, tr.completed_at, e.employee_code, e.full_name
           FROM training_records tr JOIN employees e ON e.id = tr.employee_id
           WHERE 1=1${f.clause} ORDER BY tr.id DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "leave": {
      const f = buildScopeFilter(access, "leave", { ownCol: "lr.employee_id", branchCol: "e.branch_id" });
      rows = await db
        .prepare(
          `SELECT lr.id, lr.employee_id, e.employee_code, e.full_name, lt.name as leave_type, lr.start_date, lr.end_date, lr.reason, lr.status
           FROM leave_requests lr
           JOIN employees e ON e.id = lr.employee_id
           LEFT JOIN leave_types lt ON lt.id = lr.leave_type_id
           WHERE 1=1${f.clause} ORDER BY lr.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "deployments": {
      const f = buildScopeFilter(access, "deployments", { ownCol: "d.employee_id", branchCol: "s.branch_id" });
      rows = await db
        .prepare(
          `SELECT d.id, s.name as site_name, e.employee_code, e.full_name, d.designation, d.shift_start, d.shift_end, d.status
           FROM deployments d JOIN client_sites s ON s.id = d.site_id JOIN employees e ON e.id = d.employee_id
           WHERE 1=1${f.clause} ORDER BY d.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "shifts": {
      const f = buildScopeFilter(access, "shifts", { ownCol: "sh.employee_id", branchCol: "s.branch_id" });
      rows = await db
        .prepare(
          `SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status, s.name as site_name, e.full_name as employee_name
           FROM shifts sh JOIN client_sites s ON s.id = sh.site_id LEFT JOIN employees e ON e.id = sh.employee_id
           WHERE 1=1${f.clause} ORDER BY sh.shift_date DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "attendance": {
      const f = buildScopeFilter(access, "attendance", { ownCol: "a.employee_id", branchCol: "s.branch_id" });
      rows = await db
        .prepare(
          `SELECT a.id, a.type, a.recorded_at, a.validation_status, a.late_minutes, s.name as site_name, e.employee_code, e.full_name
           FROM attendance a JOIN client_sites s ON s.id = a.site_id JOIN employees e ON e.id = a.employee_id
           WHERE 1=1${f.clause} ORDER BY a.recorded_at DESC LIMIT 150`,
        )
        .all(...f.params);
      break;
    }
    case "replacements": {
      const f = buildScopeFilter(access, "replacements", { branchCol: "s.branch_id" });
      rows = await db
        .prepare(
          `SELECT rr.id, s.name as site_name, rr.reason, rr.status, rr.created_at
           FROM replacement_requests rr JOIN client_sites s ON s.id = rr.site_id
           WHERE 1=1${f.clause} ORDER BY rr.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "incidents": {
      const f = buildScopeFilter(access, "incidents", { ownCol: "i.reporter_user_id", assignedCol: "i.assigned_responder", branchCol: "s.branch_id" });
      rows = await db
        .prepare(
          `SELECT i.id, i.incident_code, s.name as site_name, i.category, i.severity, i.status, i.description, i.created_at
           FROM incidents i JOIN client_sites s ON s.id = i.site_id
           WHERE 1=1${f.clause} ORDER BY i.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "payroll": {
      rows = await db.prepare(`SELECT id, period_month, total_amount, status, created_at FROM payroll_runs ORDER BY created_at DESC LIMIT 50`).all();
      break;
    }
    case "payslips": {
      const f = buildScopeFilter(access, "payslips", { ownCol: "p.employee_id" });
      rows = await db
        .prepare(
          `SELECT p.id, pr.period_month, p.gross, p.deductions, p.net, e.employee_code, e.full_name
           FROM payslips p
           JOIN employees e ON e.id = p.employee_id
           LEFT JOIN payroll_runs pr ON pr.id = p.payroll_run_id
           WHERE 1=1${f.clause} ORDER BY p.created_at DESC LIMIT 100`,
        )
        .all(...f.params);
      break;
    }
    case "invoices": {
      rows = await db
        .prepare(
          `SELECT i.id, i.invoice_code, c.name as client_name, i.amount, i.gst_amount, i.status, i.due_date
           FROM invoices i JOIN clients c ON c.id = i.client_id ORDER BY i.created_at DESC LIMIT 100`,
        )
        .all();
      break;
    }
    case "payments": {
      rows = await db
        .prepare(
          `SELECT p.id, i.invoice_code, p.amount, p.method, p.reference, p.paid_at
           FROM payments p JOIN invoices i ON i.id = p.invoice_id ORDER BY p.paid_at DESC LIMIT 100`,
        )
        .all();
      break;
    }
    case "expenses": {
      rows = await db.prepare(`SELECT id, category, amount, description, expense_date, status FROM expenses ORDER BY created_at DESC LIMIT 100`).all();
      break;
    }
    case "reports": {
      rows = await db.prepare(`SELECT id, report_name, format, status, created_at FROM export_history ORDER BY created_at DESC LIMIT 50`).all();
      break;
    }
    default:
      rows = [];
  }

  return c.json({
    moduleKey,
    actions: rule?.actions ?? [],
    scope: rule?.scope ?? "own",
    rows,
  });
});

// ─── Shared Workflow Actions (Leave Approval, Survey Update, Lead Create) ────

employeePortalRoutes.post("/module/leads", requireEmployeePerm("leads", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as { companyName?: string; contactName?: string; phone?: string; email?: string };
  if (!body.companyName || !body.contactName) return c.json({ error: "companyName and contactName required" }, 400);

  const leadId = id("lead_");
  const code = `LD-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  await db.prepare(
    `INSERT INTO leads (id, lead_code, organization, name, phone, email, status, assigned_to)
     VALUES (?, ?, ?, ?, ?, ?, 'new', ?)`,
  ).run(leadId, code, body.companyName.trim(), body.contactName.trim(), body.phone?.trim() || "", body.email?.trim() || "lead@example.com", user.id);

  await auditExtended({
    actorUserId: user.id,
    action: "employee_lead_created",
    entityType: "lead",
    entityId: leadId,
    newValue: { lead_code: code, companyName: body.companyName },
  });

  return c.json({ id: leadId, lead_code: code }, 201);
});

employeePortalRoutes.post("/module/leave/:id/:decision", async (c) => {
  const access = c.get("access");
  const user = c.get("user");
  const leaveId = c.req.param("id") ?? "";
  const decision = c.req.param("decision");
  if (decision !== "approve" && decision !== "reject") return c.json({ error: "Invalid decision" }, 400);
  if (!hasEmployeePerm(access, "leave", decision)) {
    return c.json({ error: `Forbidden: missing leave:${decision} permission` }, 403);
  }

  const nextStatus = decision === "approve" ? "approved" : "rejected";
  const res = await db
    .prepare(`UPDATE leave_requests SET status = ?, reviewed_by = ? WHERE id = ?`)
    .run(nextStatus, user.id, leaveId);
  if (res.changes === 0) return c.json({ error: "Leave request not found" }, 404);

  await auditExtended({
    actorUserId: user.id,
    action: `employee_leave_${decision}d`,
    entityType: "leave_request",
    entityId: leaveId,
    newValue: { status: nextStatus },
  });

  return c.json({ ok: true, status: nextStatus });
});

employeePortalRoutes.patch("/module/site_surveys/:id", requireEmployeePerm("site_surveys", "edit"), async (c) => {
  const access = c.get("access");
  const user = c.get("user");
  const surveyId = c.req.param("id") ?? "";
  const f = buildScopeFilter(access, "site_surveys", { assignedCol: "surveyor_id", ownCol: "surveyor_id" });
  const survey = await db.prepare(`SELECT id FROM site_surveys WHERE id = ?${f.clause}`).get(surveyId, ...f.params);
  if (!survey) return c.json({ error: "Site survey not found or outside your scope" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as { status?: string; recommendedGuards?: number; recommendations?: string };
  await db.prepare(
    `UPDATE site_surveys SET status = COALESCE(?, status), recommended_guards = COALESCE(?, recommended_guards), recommendations = COALESCE(?, recommendations), updated_at = ? WHERE id = ?`,
  ).run(body.status || null, body.recommendedGuards ?? null, body.recommendations || null, nowIso(), surveyId);

  await auditExtended({
    actorUserId: user.id,
    action: "employee_survey_updated",
    entityType: "site_survey",
    entityId: surveyId,
    newValue: body,
  });

  return c.json({ ok: true });
});
