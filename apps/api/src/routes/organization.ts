import { Hono } from "hono";
import {
  branchSchema,
  departmentSchema,
  designationSchema,
  organizationUpdateSchema,
} from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import {
  assertBranchAccess,
  isOrgWideUser,
  requireAdmin,
  requireAuth,
  requirePermission,
} from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const organizationRoutes = new Hono();

organizationRoutes.use("*", requireAuth, requireAdmin);

// --- Company Profile ---
organizationRoutes.get("/organization", requirePermission("organization", "view"), async (c) => {
  const user = c.get("user");
  const org = await db
    .prepare(`SELECT * FROM organizations WHERE id = ?`)
    .get(user.organization_id || "") as Record<string, unknown> | undefined;
  if (!org) return c.json({ error: "Organization not found" }, 404);

  const activity = await db
    .prepare(
      `SELECT a.*, u.full_name as actor_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
       WHERE a.entity_type = 'organization' AND a.entity_id = ?
       ORDER BY a.created_at DESC LIMIT 25`,
    )
    .all(org.id as string);

  return c.json({ organization: org, activity });
});

organizationRoutes.put("/organization", requirePermission("organization", "edit"), async (c) => {
  const user = c.get("user");
  if (!await isOrgWideUser(user)) {
    return c.json({ error: "Forbidden", message: "Only organization-wide admins can edit company profile" }, 403);
  }
  const body = organizationUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const prev = await db.prepare(`SELECT * FROM organizations WHERE id = ?`).get(user.organization_id || "");
  if (!prev) return c.json({ error: "Organization not found" }, 404);

  const d = body.data;
  await db.prepare(
    `UPDATE organizations SET
       name = ?, legal_name = ?, display_name = ?, tagline = ?, registration_number = ?,
       email = ?, phone = ?, website = ?, registered_office = ?, city = ?, state = ?, pin_code = ?,
       gstin = ?, pan = ?, financial_year = ?, currency = ?, timezone = ?,
       logo_url = ?, invoice_branding = ?, letterhead_branding = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    d.display_name,
    d.legal_name,
    d.display_name,
    d.tagline ?? null,
    d.registration_number ?? null,
    d.email ?? null,
    d.phone ?? null,
    d.website ?? null,
    d.registered_office ?? null,
    d.city ?? null,
    d.state ?? null,
    d.pin_code ?? null,
    d.gstin ?? null,
    d.pan ?? null,
    d.financial_year ?? "2026-27",
    d.currency,
    d.timezone,
    d.logo_url ?? null,
    d.invoice_branding ?? null,
    d.letterhead_branding ?? null,
    nowIso(),
    user.organization_id,
  );

  const updated = await db.prepare(`SELECT * FROM organizations WHERE id = ?`).get(user.organization_id || "");
  await db.prepare(
    `INSERT INTO system_settings (key, value, updated_at) VALUES ('branding', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(
    JSON.stringify({
      name: d.display_name,
      legalName: d.legal_name,
      tagline: d.tagline ?? "Smarter Security. Stronger Protection.",
      email: d.email ?? null,
      phone: d.phone ?? null,
      website: d.website ?? null,
      logoUrl: d.logo_url ?? null,
    }),
    nowIso(),
  );
  await auditExtended({
    actorUserId: user.id,
    action: "organization_updated",
    entityType: "organization",
    entityId: user.organization_id,
    organizationId: user.organization_id,
    previousValue: prev,
    newValue: updated,
  });

  return c.json({ organization: updated });
});

// --- Branches ---
organizationRoutes.get("/branches", requirePermission("organization", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);
  const statusFilter = c.req.query("status");
  const search = c.req.query("q")?.trim().toLowerCase() || "";

  let sql = `
    SELECT b.*,
      u.full_name as manager_name,
      (SELECT COUNT(*) FROM employees e WHERE e.branch_id = b.id AND e.status = 'active') as employee_count,
      (SELECT COUNT(*) FROM users us WHERE us.branch_id = b.id AND us.is_active = 1) as user_count,
      (SELECT COUNT(DISTINCT d.site_id) FROM deployments d JOIN employees e ON e.id = d.employee_id WHERE e.branch_id = b.id AND d.status = 'active') as active_sites
    FROM branches b
    LEFT JOIN users u ON u.id = b.manager_user_id
    WHERE b.organization_id = ?
  `;
  const params: unknown[] = [user.organization_id];

  if (!orgWide && user.branch_id) {
    sql += ` AND b.id = ?`;
    params.push(user.branch_id);
  }
  if (statusFilter && statusFilter !== "all") {
    sql += ` AND b.status = ?`;
    params.push(statusFilter);
  }
  if (search) {
    sql += ` AND (lower(b.name) LIKE ? OR lower(COALESCE(b.code,'')) LIKE ? OR lower(b.city) LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  sql += ` ORDER BY b.name ASC`;

  const branches = await db.prepare(sql).all(...params);
  return c.json({ branches });
});

organizationRoutes.post("/branches", requirePermission("organization", "create"), async (c) => {
  const user = c.get("user");
  if (!await isOrgWideUser(user)) {
    return c.json({ error: "Forbidden", message: "Only organization-wide admins can create branches" }, 403);
  }
  const body = branchSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const d = body.data;
  const dup = await db
    .prepare(`SELECT id FROM branches WHERE organization_id = ? AND lower(code) = lower(?)`)
    .get(user.organization_id, d.code);
  if (dup) return c.json({ error: "Branch code already exists" }, 409);

  const branchId = id("br_");
  await db.prepare(
    `INSERT INTO branches (
       id, organization_id, code, name, address, city, state, pin_code, phone, email, manager_user_id, operating_region, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    branchId,
    user.organization_id,
    d.code.toUpperCase(),
    d.name,
    d.address ?? null,
    d.city,
    d.state,
    d.pin_code ?? null,
    d.phone ?? null,
    d.email || null,
    d.manager_user_id ?? null,
    d.operating_region ?? null,
    d.status,
  );

  const branch = await db.prepare(`SELECT * FROM branches WHERE id = ?`).get(branchId);
  await auditExtended({
    actorUserId: user.id,
    action: "branch_created",
    entityType: "branch",
    entityId: branchId,
    organizationId: user.organization_id,
    branchId,
    newValue: branch,
  });
  return c.json({ branch }, 201);
});

organizationRoutes.get("/branches/:id", requirePermission("organization", "view"), async (c) => {
  const user = c.get("user");
  const branchId = c.req.param("id");
  const branch = await db
    .prepare(`SELECT * FROM branches WHERE id = ? AND organization_id = ?`)
    .get(branchId, user.organization_id) as Record<string, unknown> | undefined;
  if (!branch) return c.json({ error: "Branch not found" }, 404);
  if (!await assertBranchAccess(user, branchId)) {
    return c.json({ error: "Forbidden", message: "Cross-branch access denied" }, 403);
  }

  const admins = await db
    .prepare(`SELECT id, full_name, email, role, is_active FROM users WHERE branch_id = ? AND role IN ('super_admin','branch_admin','operations_manager','hr_manager','finance_manager','sales_manager')`)
    .all(branchId);
  const employees = await db
    .prepare(`SELECT id, employee_code, full_name, designation, status, verification_status FROM employees WHERE branch_id = ? LIMIT 50`)
    .all(branchId);
  const deployments = await db
    .prepare(
      `SELECT d.*, s.name as site_name, e.full_name as employee_name
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       WHERE e.branch_id = ? LIMIT 50`,
    )
    .all(branchId);
  const activity = await db
    .prepare(`SELECT * FROM audit_logs WHERE branch_id = ? ORDER BY created_at DESC LIMIT 30`)
    .all(branchId);

  return c.json({ branch, admins, employees, deployments, activity });
});

organizationRoutes.put("/branches/:id", requirePermission("organization", "edit"), async (c) => {
  const user = c.get("user");
  const branchId = c.req.param("id");
  if (!await assertBranchAccess(user, branchId)) {
    return c.json({ error: "Forbidden", message: "Cross-branch access denied" }, 403);
  }

  const prev = await db
    .prepare(`SELECT * FROM branches WHERE id = ? AND organization_id = ?`)
    .get(branchId, user.organization_id);
  if (!prev) return c.json({ error: "Branch not found" }, 404);

  const body = branchSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const d = body.data;
  await db.prepare(
    `UPDATE branches SET
       code = ?, name = ?, address = ?, city = ?, state = ?, pin_code = ?,
       phone = ?, email = ?, manager_user_id = ?, operating_region = ?, status = ?
     WHERE id = ? AND organization_id = ?`,
  ).run(
    d.code.toUpperCase(),
    d.name,
    d.address ?? null,
    d.city,
    d.state,
    d.pin_code ?? null,
    d.phone ?? null,
    d.email || null,
    d.manager_user_id ?? null,
    d.operating_region ?? null,
    d.status,
    branchId,
    user.organization_id,
  );

  const updated = await db.prepare(`SELECT * FROM branches WHERE id = ?`).get(branchId);
  await auditExtended({
    actorUserId: user.id,
    action: "branch_updated",
    entityType: "branch",
    entityId: branchId,
    organizationId: user.organization_id,
    branchId,
    previousValue: prev,
    newValue: updated,
  });
  return c.json({ branch: updated });
});

organizationRoutes.post("/branches/:id/archive", requirePermission("organization", "archive"), async (c) => {
  const user = c.get("user");
  const branchId = c.req.param("id");
  if (!await isOrgWideUser(user)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const branch = await db
    .prepare(`SELECT * FROM branches WHERE id = ? AND organization_id = ?`)
    .get(branchId, user.organization_id);
  if (!branch) return c.json({ error: "Branch not found" }, 404);

  const activeEmployees = (
    await db.prepare(`SELECT COUNT(*) as c FROM employees WHERE branch_id = ? AND status = 'active'`).get(branchId) as { c: number }
  ).c;
  const activeDeployments = (
    await db
      .prepare(
        `SELECT COUNT(*) as c FROM deployments d JOIN employees e ON e.id = d.employee_id WHERE e.branch_id = ? AND d.status = 'active'`,
      )
      .get(branchId) as { c: number }
  ).c;

  if (activeEmployees > 0 || activeDeployments > 0) {
    return c.json(
      {
        error: "Cannot archive branch with active operational dependencies",
        details: { activeEmployees, activeDeployments },
      },
      409,
    );
  }

  await db.prepare(`UPDATE branches SET status = 'archived', archived_at = ? WHERE id = ?`).run(nowIso(), branchId);
  await auditExtended({
    actorUserId: user.id,
    action: "branch_archived",
    entityType: "branch",
    entityId: branchId,
    organizationId: user.organization_id,
    branchId,
  });
  return c.json({ ok: true });
});

// --- Departments ---
organizationRoutes.get("/departments", requirePermission("organization", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);
  let sql = `
    SELECT d.*, b.name as branch_name, u.full_name as manager_name
    FROM departments d
    LEFT JOIN branches b ON b.id = d.branch_id
    LEFT JOIN users u ON u.id = d.manager_user_id
    WHERE d.organization_id = ?
  `;
  const params: unknown[] = [user.organization_id];
  if (!orgWide && user.branch_id) {
    sql += ` AND (d.branch_id IS NULL OR d.branch_id = ?)`;
    params.push(user.branch_id);
  }
  sql += ` ORDER BY d.name ASC`;
  return c.json({ departments: await db.prepare(sql).all(...params) });
});

organizationRoutes.post("/departments", requirePermission("organization", "create"), async (c) => {
  const user = c.get("user");
  const body = departmentSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);
  const d = body.data;
  if (d.branch_id && !await assertBranchAccess(user, d.branch_id)) {
    return c.json({ error: "Forbidden", message: "Cross-branch access denied" }, 403);
  }
  const dup = await db
    .prepare(`SELECT id FROM departments WHERE organization_id = ? AND lower(code) = lower(?)`)
    .get(user.organization_id, d.code);
  if (dup) return c.json({ error: "Department code already exists" }, 409);

  const deptId = id("dept_");
  await db.prepare(
    `INSERT INTO departments (id, organization_id, branch_id, code, name, manager_user_id, description, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    deptId,
    user.organization_id,
    d.branch_id ?? null,
    d.code.toUpperCase(),
    d.name,
    d.manager_user_id ?? null,
    d.description ?? null,
    d.status,
  );
  const dept = await db.prepare(`SELECT * FROM departments WHERE id = ?`).get(deptId);
  await auditExtended({
    actorUserId: user.id,
    action: "department_created",
    entityType: "department",
    entityId: deptId,
    organizationId: user.organization_id,
    branchId: d.branch_id ?? null,
    newValue: dept,
  });
  return c.json({ department: dept }, 201);
});

organizationRoutes.put("/departments/:id", requirePermission("organization", "edit"), async (c) => {
  const user = c.get("user");
  const deptId = c.req.param("id");
  const prev = await db
    .prepare(`SELECT * FROM departments WHERE id = ? AND organization_id = ?`)
    .get(deptId, user.organization_id) as { branch_id: string | null } | undefined;
  if (!prev) return c.json({ error: "Department not found" }, 404);
  if (!await assertBranchAccess(user, prev.branch_id)) return c.json({ error: "Forbidden" }, 403);

  const body = departmentSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);
  const d = body.data;
  await db.prepare(
    `UPDATE departments SET code = ?, name = ?, branch_id = ?, manager_user_id = ?, description = ?, status = ?, updated_at = ?
     WHERE id = ? AND organization_id = ?`,
  ).run(
    d.code.toUpperCase(),
    d.name,
    d.branch_id ?? null,
    d.manager_user_id ?? null,
    d.description ?? null,
    d.status,
    nowIso(),
    deptId,
    user.organization_id,
  );
  const updated = await db.prepare(`SELECT * FROM departments WHERE id = ?`).get(deptId);
  await auditExtended({
    actorUserId: user.id,
    action: "department_updated",
    entityType: "department",
    entityId: deptId,
    organizationId: user.organization_id,
    previousValue: prev,
    newValue: updated,
  });
  return c.json({ department: updated });
});

organizationRoutes.post("/departments/:id/archive", requirePermission("organization", "archive"), async (c) => {
  const user = c.get("user");
  const deptId = c.req.param("id");
  const prev = await db
    .prepare(`SELECT * FROM departments WHERE id = ? AND organization_id = ?`)
    .get(deptId, user.organization_id);
  if (!prev) return c.json({ error: "Department not found" }, 404);
  await db.prepare(`UPDATE departments SET status = 'archived', updated_at = ? WHERE id = ?`).run(nowIso(), deptId);
  await auditExtended({
    actorUserId: user.id,
    action: "department_archived",
    entityType: "department",
    entityId: deptId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true });
});

// --- Designations ---
organizationRoutes.get("/designations", requirePermission("organization", "view"), async (c) => {
  const user = c.get("user");
  const rows = await db
    .prepare(
      `SELECT g.*, d.name as department_name
       FROM designations g
       LEFT JOIN departments d ON d.id = g.department_id
       WHERE g.organization_id = ?
       ORDER BY g.name ASC`,
    )
    .all(user.organization_id);
  return c.json({ designations: rows });
});

organizationRoutes.post("/designations", requirePermission("organization", "create"), async (c) => {
  const user = c.get("user");
  const body = designationSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);
  const d = body.data;
  const dup = await db
    .prepare(`SELECT id FROM designations WHERE organization_id = ? AND lower(code) = lower(?)`)
    .get(user.organization_id, d.code);
  if (dup) return c.json({ error: "Designation code already exists" }, 409);

  const desId = id("des_");
  await db.prepare(
    `INSERT INTO designations (id, organization_id, department_id, code, name, grade, description, required_qualifications, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    desId,
    user.organization_id,
    d.department_id ?? null,
    d.code.toUpperCase(),
    d.name,
    d.grade ?? null,
    d.description ?? null,
    d.required_qualifications ?? null,
    d.status,
  );
  const designation = await db.prepare(`SELECT * FROM designations WHERE id = ?`).get(desId);
  await auditExtended({
    actorUserId: user.id,
    action: "designation_created",
    entityType: "designation",
    entityId: desId,
    organizationId: user.organization_id,
    newValue: designation,
  });
  return c.json({ designation }, 201);
});

organizationRoutes.put("/designations/:id", requirePermission("organization", "edit"), async (c) => {
  const user = c.get("user");
  const desId = c.req.param("id");
  const prev = await db
    .prepare(`SELECT * FROM designations WHERE id = ? AND organization_id = ?`)
    .get(desId, user.organization_id);
  if (!prev) return c.json({ error: "Designation not found" }, 404);

  const body = designationSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);
  const d = body.data;
  await db.prepare(
    `UPDATE designations SET code = ?, name = ?, department_id = ?, grade = ?, description = ?, required_qualifications = ?, status = ?, updated_at = ?
     WHERE id = ? AND organization_id = ?`,
  ).run(
    d.code.toUpperCase(),
    d.name,
    d.department_id ?? null,
    d.grade ?? null,
    d.description ?? null,
    d.required_qualifications ?? null,
    d.status,
    nowIso(),
    desId,
    user.organization_id,
  );
  const updated = await db.prepare(`SELECT * FROM designations WHERE id = ?`).get(desId);
  await auditExtended({
    actorUserId: user.id,
    action: "designation_updated",
    entityType: "designation",
    entityId: desId,
    organizationId: user.organization_id,
    previousValue: prev,
    newValue: updated,
  });
  return c.json({ designation: updated });
});

organizationRoutes.post("/designations/:id/archive", requirePermission("organization", "archive"), async (c) => {
  const user = c.get("user");
  const desId = c.req.param("id");
  const prev = await db
    .prepare(`SELECT * FROM designations WHERE id = ? AND organization_id = ?`)
    .get(desId, user.organization_id);
  if (!prev) return c.json({ error: "Designation not found" }, 404);
  await db.prepare(`UPDATE designations SET status = 'archived', updated_at = ? WHERE id = ?`).run(nowIso(), desId);
  await auditExtended({
    actorUserId: user.id,
    action: "designation_archived",
    entityType: "designation",
    entityId: desId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true });
});
