import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import {
  assertBranchAccess,
  isOrgWideUser,
  requireAdmin,
  requirePermission,
} from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { prepareAndActivateSyntheticE2EEmployees } from "../services/data-isolation.js";
import { allocateEmployeeDisplayCode } from "../services/display-id.js";
import { parsePagination } from "../lib/timezone-and-pagination.js";

export const employeeAdminRoutes = new Hono();

employeeAdminRoutes.use("*", requireAdmin);

employeeAdminRoutes.get("/", requirePermission("employees", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);
  if (!user.organization_id || (!orgWide && !user.branch_id)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const status = c.req.query("status");
  const verification = c.req.query("verification");
  const roleFilter = (c.req.query("role") || "").toLowerCase();

  let sql = `
    SELECT e.id, e.employee_code, e.full_name, e.designation, e.phone, e.email,
           e.status, e.training_status, e.verification_status, e.availability_status,
           e.hire_date, e.branch_id, b.name as branch_name,
           (SELECT s.name FROM deployments d JOIN client_sites s ON s.id = d.site_id WHERE d.employee_id = e.id AND d.status = 'active' LIMIT 1) as assigned_site
    FROM employees e
    LEFT JOIN branches b ON b.id = e.branch_id
    WHERE e.organization_id = ?
  `;
  const params: unknown[] = [user.organization_id];
  if (!orgWide && user.branch_id) {
    sql += ` AND e.branch_id = ?`;
    params.push(user.branch_id);
  }
  if (status && status !== "all") {
    sql += ` AND e.status = ?`;
    params.push(status);
  }
  if (verification && verification !== "all") {
    sql += ` AND e.verification_status = ?`;
    params.push(verification);
  }
  if (roleFilter === "guard" || roleFilter === "guards") {
    sql += ` AND UPPER(COALESCE(e.designation, '')) NOT LIKE '%SUPERVISOR%'`;
  } else if (roleFilter === "supervisor" || roleFilter === "supervisors") {
    sql += ` AND UPPER(COALESCE(e.designation, '')) LIKE '%SUPERVISOR%'`;
  }
  const search = (c.req.query("search") || "").trim().slice(0, 150);
  if (search) {
    sql += ` AND (
      STRPOS(LOWER(COALESCE(e.full_name, '')), LOWER(?)) > 0
      OR STRPOS(LOWER(COALESCE(e.employee_code, '')), LOWER(?)) > 0
      OR STRPOS(LOWER(COALESCE(e.designation, '')), LOWER(?)) > 0
      OR STRPOS(LOWER(COALESCE(b.name, '')), LOWER(?)) > 0
    )`;
    params.push(search, search, search, search);
  }
  sql += ` ORDER BY e.created_at DESC, e.id DESC`;
  const rawPage = c.req.query("page");

  if (rawPage === undefined) {
    return c.json({ employees: await db.prepare(sql).all(...params) });
  }

  const page = Number(rawPage);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) {
    return c.json({ error: "Invalid page" }, 400);
  }

  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 100 });
  const pageSize = c.req.query("pageSize") !== undefined ? pagination.pageSize : 50;
  const rows = await db.prepare(
    sql + " LIMIT ? OFFSET ?"
  ).all(...params, pageSize + 1, (page - 1) * pageSize);

  return c.json({
    employees: rows.slice(0, pageSize),
    page,
    pageSize,
    hasMore: rows.length > pageSize
  });
});

const employeeCreateSchema = z.object({
  full_name: z.string().trim().min(1).max(200),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  date_of_birth: z.string().optional().nullable(),
  preferred_language: z.string().optional().nullable(),
  branch_id: z.string().optional().nullable(),
  department_id: z.string().optional().nullable(),
  designation: z.string().trim().min(1).max(120),
  hire_date: z.string().optional().nullable(),
  employment_type: z.string().optional().nullable(),
  status: z.enum(["active", "draft"]).optional(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pin_code: z.string().optional().nullable(),
  emergency_contact_name: z.string().optional().nullable(),
  emergency_contact_relation: z.string().optional().nullable(),
  emergency_contact_phone: z.string().optional().nullable(),
  bank_name: z.string().optional().nullable(),
  account_number_masked: z.string().optional().nullable(),
  ifsc_code: z.string().optional().nullable(),
  uan_number: z.string().optional().nullable(),
  esic_number: z.string().optional().nullable(),
  uniform_size: z.string().optional().nullable(),
  shoe_size: z.string().optional().nullable(),
});

const employeeBulkImportSchema = z.object({
  employees: z.array(employeeCreateSchema).min(1).max(500),
});

async function createEmployeeRecordTx(
  organizationId: string,
  branchId: string | null,
  body: z.infer<typeof employeeCreateSchema>,
): Promise<{ id: string; employeeCode: string; full_name: string; designation: string }> {
  const empId = id("emp_");
  const empCode = await allocateEmployeeDisplayCode(body.designation);

  await db.prepare(
    `INSERT INTO employees (
       id, organization_id, branch_id, department_id, employee_code, full_name, designation,
       phone, email, date_of_birth, preferred_language, employment_type, status,
       training_status, verification_status, availability_status, hire_date
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', 'available', ?)`,
  ).run(
    empId,
    organizationId,
    branchId,
    body.department_id ?? null,
    empCode,
    body.full_name,
    body.designation,
    body.phone ?? null,
    body.email ?? null,
    body.date_of_birth ?? null,
    body.preferred_language ?? "en",
    body.employment_type ?? "full_time",
    body.status === "draft" ? "draft" : "active",
    body.hire_date ?? new Date().toISOString().slice(0, 10),
  );

  await db.prepare(
    `INSERT INTO employee_private_details (
       employee_id, address, city, state, pin_code,
       emergency_contact_name, emergency_contact_relation, emergency_contact_phone,
       bank_name, account_number_masked, ifsc_code, uan_number, esic_number, uniform_size, shoe_size
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    empId,
    body.address ?? null,
    body.city ?? null,
    body.state ?? null,
    body.pin_code ?? null,
    body.emergency_contact_name ?? null,
    body.emergency_contact_relation ?? null,
    body.emergency_contact_phone ?? null,
    body.bank_name ?? null,
    body.account_number_masked ?? null,
    body.ifsc_code ?? null,
    body.uan_number ?? null,
    body.esic_number ?? null,
    body.uniform_size ?? null,
    body.shoe_size ?? null,
  );

  return {
    id: empId,
    employeeCode: empCode,
    full_name: body.full_name,
    designation: body.designation,
  };
}

employeeAdminRoutes.post("/", requirePermission("employees", "create"), async (c) => {
  const user = c.get("user");
  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = employeeCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "full_name and designation are required" }, 400);
  }
  const body = parsed.data;
  const branchId = body.branch_id || user.branch_id || null;
  if (branchId && !(await assertBranchAccess(user, branchId))) {
    return c.json({ error: "Forbidden", message: "Cross-branch employee creation denied" }, 403);
  }
  if (!user.organization_id) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const created = await db.transaction(async () =>
    createEmployeeRecordTx(user.organization_id!, branchId, body),
  )();

  await auditExtended({
    actorUserId: user.id,
    action: "employee_onboarded",
    entityType: "employee",
    entityId: created.id,
    organizationId: user.organization_id,
    branchId,
    newValue: { employeeCode: created.employeeCode, full_name: body.full_name, designation: body.designation },
  });

  return c.json({ id: created.id, employeeCode: created.employeeCode }, 201);
});

employeeAdminRoutes.post("/bulk-import", requirePermission("employees", "create"), async (c) => {
  const user = c.get("user");
  const parsed = employeeBulkImportSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    return c.json({ error: "Invalid bulk import payload", details: parsed.error.flatten() }, 400);
  }
  if (!user.organization_id) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const resolvedBranches: Array<string | null> = [];
  for (const row of parsed.data.employees) {
    const branchId = row.branch_id || user.branch_id || null;
    if (branchId && !(await assertBranchAccess(user, branchId))) {
      return c.json({ error: "Forbidden", message: "Cross-branch employee import denied" }, 403);
    }
    resolvedBranches.push(branchId);
  }

  const created = await db.transaction(async () => {
    const results: Array<{ id: string; employeeCode: string; full_name: string; designation: string }> = [];
    for (let idx = 0; idx < parsed.data.employees.length; idx++) {
      results.push(
        await createEmployeeRecordTx(user.organization_id!, resolvedBranches[idx], parsed.data.employees[idx]),
      );
    }
    return results;
  })();

  await auditExtended({
    actorUserId: user.id,
    action: "employees_bulk_imported",
    entityType: "employees",
    entityId: `batch_${created.length}`,
    organizationId: user.organization_id,
    branchId: user.branch_id ?? null,
    newValue: { count: created.length, employeeCodes: created.map((r) => r.employeeCode) },
  });

  return c.json({ importedCount: created.length, employees: created }, 201);
});


// Scoped HR onboarding for existing employee profiles.
employeeAdminRoutes.get("/:id/hr-onboarding", requirePermission("employees", "view"), async (c) => {
  const user = c.get("user");
  const employee = await db.prepare(
    `SELECT id, full_name, designation, phone, hire_date,
            employment_type, status, verification_status,
            training_status, branch_id
     FROM employees WHERE id = ? AND organization_id = ?`
  ).get(c.req.param("id"), user.organization_id) as any;

  if (!employee) return c.json({ error: "Employee not found" }, 404);

  if (!(await isOrgWideUser(user)) &&
      (!employee.branch_id || !(await assertBranchAccess(user, employee.branch_id)))) {
    return c.json({ error: "Forbidden" }, 403);
  }

  return c.json({ employee });
});

employeeAdminRoutes.post("/:id/hr-onboarding", requirePermission("employees", "approve"), async (c) => {
  const user = c.get("user");
  const employeeId = c.req.param("id");
  const body = await c.req.json().catch(() => ({})) as Record<string, any>;

  const result = await db.transaction(async () => {
    const employee = await db.prepare(
      `SELECT * FROM employees
       WHERE id = ? AND organization_id = ? FOR UPDATE`
    ).get(employeeId, user.organization_id) as any;

    if (!employee) return { error: "Employee not found" };

    if (!(await isOrgWideUser(user)) &&
        (!employee.branch_id || !(await assertBranchAccess(user, employee.branch_id)))) {
      return { error: "Forbidden" };
    }

    if (employee.status !== "draft") {
      return { error: "Only draft employees can use this onboarding workflow" };
    }

    const action = String(body.action || "");
    const notes = String(body.notes || "").trim();
    const now = nowIso();

    if (action === "profile") {
      const name = String(body.full_name || "").trim();
      const phone = String(body.phone || "").trim();
      const hireDate = String(body.hire_date || "");
      const employmentType = String(body.employment_type || "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");

      if (!name) {
        return { error: "Full name is required" };
      }

      if (!phone) {
        return { error: "Phone number is required" };
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(hireDate)) {
        return { error: "Valid joining date is required" };
      }

      if (!["full_time", "contract"].includes(employmentType)) {
        return { error: "Select a valid employment type" };
      }

      const parsedDate = new Date(hireDate);
      if (Number.isNaN(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 10) !== hireDate) {
        return { error: "Invalid joining date" };
      }

      await db.prepare(
        `UPDATE employees SET full_name = ?, phone = ?,
         hire_date = ?, employment_type = ? WHERE id = ?`
      ).run(name, phone, hireDate, employmentType, employeeId);

    } else if (action === "verify") {
      if (body.confirmed !== true || notes.length < 20) {
        return { error: "Actual verification evidence and HR confirmation required" };
      }

      if (employee.verification_status === "verified") {
        return { error: "Employee already verified" };
      }

      await db.prepare(
        `INSERT INTO employee_verifications
         (id, employee_id, verification_type, status,
          reviewer_id, reviewed_at, evidence_notes)
         VALUES (?, ?, ?, 'verified', ?, ?, ?)`
      ).run(id("ver_"), employeeId, "hr_onboarding_review",
            user.id, now, notes);

      await db.prepare(
        `UPDATE employees SET verification_status = 'verified'
         WHERE id = ?`
      ).run(employeeId);

    } else if (action === "training") {
      const title = String(body.title || "").trim();

      if (!title || notes.length < 20 || body.confirmed !== true) {
        return { error: "Actual training details and completion confirmation required" };
      }

      if (employee.training_status === "completed") {
        return { error: "Training already marked completed" };
      }

      await db.prepare(
        `INSERT INTO training_records
         (id, employee_id, title, status, completed_at)
         VALUES (?, ?, ?, 'completed', ?)`
      ).run(id("trn_"), employeeId, title, now);

      await db.prepare(
        `UPDATE employees SET training_status = 'completed'
         WHERE id = ?`
      ).run(employeeId);

    } else if (action === "activate") {
      if (!employee.full_name || !employee.phone || !employee.hire_date ||
          employee.verification_status !== "verified" ||
          employee.training_status !== "completed") {
        return { error: "Complete profile, verification and training first" };
      }

      if (body.confirmed !== true) {
        return { error: "HR activation confirmation required" };
      }

      await db.prepare(
        `UPDATE employees SET status = 'active',
         availability_status = 'available'
         WHERE id = ? AND status = 'draft'`
      ).run(employeeId);

    } else {
      return { error: "Invalid onboarding action" };
    }

    await auditExtended({
      actorUserId: user.id,
      action: "employee_hr_" + action,
      entityType: "employee",
      entityId: employeeId,
      organizationId: user.organization_id,
      newValue: { action, notes: notes || null }
    });

    return { ok: true };
  })();

  if ("error" in result) return c.json(result, 400);
  return c.json(result);
});

employeeAdminRoutes.post("/e2e/prepare-and-activate", async (c) => {
  const user = c.get("user");
  if (user.role !== "super_admin" || !user.organization_id) {
    return c.json({ error: "Forbidden: Super Admin access required" }, 403);
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeIds?: string[];
    activateContracts?: boolean;
    confirmPhrase?: string;
  };
  try {
    const result = await prepareAndActivateSyntheticE2EEmployees({
      actorUserId: user.id,
      organizationId: user.organization_id,
      employeeIds: body.employeeIds,
      activateContracts: Boolean(body.activateContracts),
      confirmPhrase: String(body.confirmPhrase || ""),
    });
    return c.json(result);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Failed to activate E2E records" }, 400);
  }
});

// Documents
employeeAdminRoutes.get("/documents", requirePermission("employees", "view"), async (c) => {
  const docs = await db
    .prepare(
      `SELECT d.*, e.full_name, e.employee_code
       FROM employee_documents d
       JOIN employees e ON e.id = d.employee_id
       ORDER BY d.created_at DESC`,
    )
    .all();
  return c.json({ documents: docs });
});

employeeAdminRoutes.post("/documents", requirePermission("employees", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    docType: string;
    filePath: string;
    issueDate?: string;
    expiresAt?: string;
  };
  if (!body.employeeId || !body.docType || !body.filePath) {
    return c.json({ error: "employeeId, docType, and filePath are required" }, 400);
  }
  const docId = id("edoc_");
  await db.prepare(
    `INSERT INTO employee_documents (id, employee_id, doc_type, file_path, is_sensitive, issue_date, expires_at, review_status)
     VALUES (?, ?, ?, ?, 1, ?, ?, 'pending')`,
  ).run(docId, body.employeeId, body.docType, body.filePath, body.issueDate ?? null, body.expiresAt ?? null);
  return c.json({ id: docId }, 201);
});

// Verifications
employeeAdminRoutes.get("/verifications", requirePermission("employees", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT v.*, e.full_name, e.employee_code, e.verification_status as overall_status
       FROM employee_verifications v
       JOIN employees e ON e.id = v.employee_id
       ORDER BY v.created_at DESC`,
    )
    .all();
  return c.json({ verifications: rows });
});

employeeAdminRoutes.post("/verifications", requirePermission("employees", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    verificationType: string;
    evidenceNotes?: string;
    expiresAt?: string;
  };
  if (!body.employeeId || !body.verificationType) {
    return c.json({ error: "employeeId and verificationType are required" }, 400);
  }
  const vId = id("ver_");
  await db.prepare(
    `INSERT INTO employee_verifications (id, employee_id, verification_type, status, evidence_notes, expires_at)
     VALUES (?, ?, ?, 'under_review', ?, ?)`,
  ).run(vId, body.employeeId, body.verificationType, body.evidenceNotes ?? null, body.expiresAt ?? null);
  return c.json({ id: vId }, 201);
});

employeeAdminRoutes.post("/verifications/:id/review", requirePermission("employees", "approve"), async (c) => {
  const user = c.get("user");
  const vId = c.req.param("id");
  const { status, rejectionReason } = (await c.req.json().catch(() => ({}))) as {
    status: "verified" | "rejected";
    rejectionReason?: string;
  };
  const row = await db.prepare(`SELECT employee_id FROM employee_verifications WHERE id = ?`).get(vId) as
    | { employee_id: string }
    | undefined;
  if (!row) return c.json({ error: "Verification record not found" }, 404);

  await db.transaction(async () => {
    await db.prepare(
      `UPDATE employee_verifications SET status = ?, reviewer_id = ?, reviewed_at = ?, rejection_reason = ? WHERE id = ?`,
    ).run(status, user.id, nowIso(), rejectionReason ?? null, vId);
    await db.prepare(`UPDATE employees SET verification_status = ? WHERE id = ?`).run(status, row.employee_id);
  })();

  await auditExtended({
    actorUserId: user.id,
    action: `verification_${status}`,
    entityType: "employee_verification",
    entityId: vId,
    organizationId: user.organization_id,
    newValue: { employeeId: row.employee_id, status },
  });
  return c.json({ ok: true });
});

// Training
employeeAdminRoutes.get("/training", requirePermission("employees", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT t.*, e.full_name, e.employee_code
       FROM training_records t
       JOIN employees e ON e.id = t.employee_id
       ORDER BY t.id DESC`,
    )
    .all();
  return c.json({ training: rows });
});

employeeAdminRoutes.post("/training", requirePermission("employees", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { employeeId: string; title: string };
  if (!body.employeeId || !body.title) return c.json({ error: "employeeId and title required" }, 400);
  const trId = id("trn_");
  await db.prepare(`INSERT INTO training_records (id, employee_id, title, status) VALUES (?, ?, ?, 'scheduled')`).run(
    trId,
    body.employeeId,
    body.title,
  );
  return c.json({ id: trId }, 201);
});

employeeAdminRoutes.post("/training/:id/complete", requirePermission("employees", "edit"), async (c) => {
  const trId = c.req.param("id");
  const row = await db.prepare(`SELECT employee_id FROM training_records WHERE id = ?`).get(trId) as
    | { employee_id: string }
    | undefined;
  if (!row) return c.json({ error: "Training record not found" }, 404);

  await db.transaction(async () => {
    await db.prepare(`UPDATE training_records SET status = 'completed', completed_at = ? WHERE id = ?`).run(nowIso(), trId);
    await db.prepare(`UPDATE employees SET training_status = 'completed' WHERE id = ?`).run(row.employee_id);
  })();
  return c.json({ ok: true });
});

// Digital ID Cards
employeeAdminRoutes.get("/id-cards", requirePermission("employees", "view"), async (c) => {
  const cards = await db
    .prepare(
      `SELECT c.*, e.full_name, e.employee_code, e.designation, e.photo_url
       FROM employee_id_cards c
       JOIN employees e ON e.id = c.employee_id
       ORDER BY c.created_at DESC`,
    )
    .all();
  return c.json({ cards });
});

employeeAdminRoutes.post("/id-cards", requirePermission("employees", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { employeeId: string; expiresAt?: string };
  if (!body.employeeId) return c.json({ error: "employeeId required" }, 400);
  const cardId = id("idc_");
  const cardNumber = `SC-ID-${id("").slice(0, 6).toUpperCase()}`;
  const verificationRef = `VER-${id("").slice(0, 10).toUpperCase()}`;
  const expiresAt = body.expiresAt || new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);

  await db.prepare(
    `INSERT INTO employee_id_cards (id, employee_id, card_number, issued_at, expires_at, verification_ref, status)
     VALUES (?, ?, ?, ?, ?, ?, 'active')`,
  ).run(cardId, body.employeeId, cardNumber, nowIso(), expiresAt, verificationRef);

  return c.json({ id: cardId, cardNumber, verificationRef }, 201);
});

employeeAdminRoutes.post("/id-cards/:id/revoke", requirePermission("employees", "edit"), async (c) => {
  const { reason } = (await c.req.json().catch(() => ({}))) as { reason?: string };
  await db.prepare(`UPDATE employee_id_cards SET status = 'revoked', revoked_reason = ? WHERE id = ?`).run(
    reason ?? "Revoked by Admin",
    c.req.param("id"),
  );
  return c.json({ ok: true });
});

// Deployment History
employeeAdminRoutes.get("/deployment-history", requirePermission("employees", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT d.*, e.full_name, e.employee_code, s.name as site_name, cl.name as client_name
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       JOIN clients cl ON cl.id = d.client_id
       ORDER BY d.start_date DESC`,
    )
    .all();
  return c.json({ history: rows });
});

// Employee Exit
employeeAdminRoutes.get("/exits", requirePermission("employees", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT x.*, e.full_name, e.employee_code, e.designation
       FROM employee_exit_requests x
       JOIN employees e ON e.id = x.employee_id
       ORDER BY x.created_at DESC`,
    )
    .all();
  return c.json({ exits: rows });
});

employeeAdminRoutes.post("/exits", requirePermission("employees", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    exitType: string;
    exitDate: string;
    reason: string;
    noticePeriodDays?: number;
  };
  if (!body.employeeId || !body.exitType || !body.exitDate || !body.reason) {
    return c.json({ error: "employeeId, exitType, exitDate, and reason are required" }, 400);
  }
  const exitId = id("exit_");
  await db.prepare(
    `INSERT INTO employee_exit_requests (id, employee_id, exit_type, exit_date, reason, notice_period_days, status)
     VALUES (?, ?, ?, ?, ?, ?, 'initiated')`,
  ).run(exitId, body.employeeId, body.exitType, body.exitDate, body.reason, body.noticePeriodDays ?? 30);
  return c.json({ id: exitId }, 201);
});

employeeAdminRoutes.post("/exits/:id/complete", requirePermission("employees", "approve"), async (c) => {
  const user = c.get("user");
  const exitId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { settlementRef?: string };
  const row = await db.prepare(`SELECT employee_id FROM employee_exit_requests WHERE id = ?`).get(exitId) as
    | { employee_id: string }
    | undefined;
  if (!row) return c.json({ error: "Exit request not found" }, 404);

  const emp = await db.prepare(`SELECT user_id FROM employees WHERE id = ?`).get(row.employee_id) as
    | { user_id: string | null }
    | undefined;

  await db.transaction(async () => {
    await db.prepare(
      `UPDATE employee_exit_requests
       SET status = 'completed', clearance_status = 'cleared', equipment_returned = 1,
           settlement_ref = ?, approved_by = ?
       WHERE id = ?`,
    ).run(body.settlementRef ?? `STL-${id("").slice(0, 6).toUpperCase()}`, user.id, exitId);

    // Deactivate employee & login access while preserving all historical payroll/attendance/audit records
    await db.prepare(`UPDATE employees SET status = 'inactive', availability_status = 'exited' WHERE id = ?`).run(
      row.employee_id,
    );
    await db.prepare(`UPDATE deployments SET status = 'released', end_date = ? WHERE employee_id = ? AND status = 'active'`).run(
      new Date().toISOString().slice(0, 10),
      row.employee_id,
    );
    if (emp?.user_id) {
      await db.prepare(`UPDATE users SET is_active = 0 WHERE id = ?`).run(emp.user_id);
      await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(emp.user_id);
    }
  })();

  await auditExtended({
    actorUserId: user.id,
    action: "employee_exit_completed",
    entityType: "employee",
    entityId: row.employee_id,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true });
});

// Employee Detail (MUST stay after static routes)
employeeAdminRoutes.get("/detail/:id", requirePermission("employees", "view"), async (c) => {
  const user = c.get("user");
  const empId = c.req.param("id");
  const employee = await db.prepare(`SELECT * FROM employees WHERE id = ?`).get(empId) as
    | { id: string; branch_id: string | null }
    | undefined;
  if (!employee) return c.json({ error: "Employee not found" }, 404);
  if (!await assertBranchAccess(user, employee.branch_id)) {
    return c.json({ error: "Forbidden", message: "Cross-branch employee access denied" }, 403);
  }

  const canSeeConfidential =
    user.role === "super_admin" || user.role === "hr_manager";
  const details = await db.prepare(`
    SELECT
      CASE WHEN CAST(? AS INTEGER) = 1 THEN (
        SELECT row_to_json(q)
        FROM (
          SELECT * FROM employee_private_details
          WHERE employee_id = ? LIMIT 1
        ) q
      ) ELSE NULL END AS private_details,
      CASE WHEN CAST(? AS INTEGER) = 1 THEN (
        SELECT COALESCE(json_agg(q), '[]'::json)
        FROM employee_documents q
        WHERE q.employee_id = ?
      ) ELSE '[]'::json END AS documents,
      (
        SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json)
        FROM employee_verifications q
        WHERE q.employee_id = ?
      ) AS verifications,
      (
        SELECT COALESCE(json_agg(q), '[]'::json)
        FROM training_records q
        WHERE q.employee_id = ?
      ) AS training,
      (
        SELECT COALESCE(json_agg(q), '[]'::json)
        FROM (
          SELECT d.*, s.name AS site_name
          FROM deployments d
          JOIN client_sites s ON s.id = d.site_id
          WHERE d.employee_id = ?
        ) q
      ) AS deployments,
      (
        SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json)
        FROM employee_id_cards q
        WHERE q.employee_id = ?
      ) AS id_cards
  `).get(
    canSeeConfidential, empId,
    canSeeConfidential, empId,
    empId, empId, empId, empId
  );

  if (!details) throw new Error("Employee details unavailable");

  const privateDetails = details.private_details ?? null;
  const documents = details.documents ?? [];
  const verifications = details.verifications ?? [];
  const training = details.training ?? [];
  const deployments = details.deployments ?? [];
  const idCards = details.id_cards ?? [];

  return c.json({
    employee,
    privateDetails,
    documents,
    verifications,
    training,
    deployments,
    idCards,
  });
});
