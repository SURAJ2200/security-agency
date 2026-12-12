import {
  DASHBOARD_WIDGETS,
  DATA_ACCESS_SCOPES,
  EMPLOYEE_PORTAL_MODULES,
  PORTAL_ACCESS_TYPES,
  RBAC_ACTIONS,
} from "@sentricore/shared";
import { Hono } from "hono";
import { z } from "zod";
import { db, hashPassword, id, nowIso } from "../db/index.js";
import { requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const rbacAdminRoutes = new Hono();

rbacAdminRoutes.get("/metadata", requirePermission("administration", "view"), async (c) => {
  const departments = await db.prepare(`SELECT id, name, code FROM departments ORDER BY name ASC`).all();
  const designations = await db.prepare(`SELECT id, name, code FROM designations ORDER BY name ASC`).all();
  const branches = await db.prepare(`SELECT id, name, city FROM branches ORDER BY name ASC`).all();
  const employees = await db
    .prepare(`SELECT id, employee_code, full_name, designation, branch_id, department_id FROM employees ORDER BY full_name ASC`)
    .all();
  const managers = await db
    .prepare(`SELECT id, full_name, email, role FROM users WHERE is_active = 1 ORDER BY full_name ASC`)
    .all();
  const clients = await db
    .prepare(`SELECT id, client_code, name, status FROM clients ORDER BY name ASC`)
    .all();

  return c.json({
    modules: EMPLOYEE_PORTAL_MODULES,
    actions: RBAC_ACTIONS,
    scopes: DATA_ACCESS_SCOPES,
    portals: PORTAL_ACCESS_TYPES,
    widgets: DASHBOARD_WIDGETS,
    departments,
    designations,
    branches,
    employees,
    managers,
    clients,
  });
});

rbacAdminRoutes.get("/roles", requirePermission("administration", "view"), async (c) => {
  const roles = await db
    .prepare(
      `SELECT r.*, rdc.widgets_json
       FROM roles r
       LEFT JOIN role_dashboard_configs rdc ON rdc.role_code = r.code
       ORDER BY r.is_system DESC, r.name ASC`,
    )
    .all() as any[];

  return c.json({
    roles: roles.map((r) => ({
      ...r,
      permissions: safeJson(r.permissions_json, {}),
      employeeModules: safeJson(r.employee_modules_json, {}),
      dashboardWidgets: safeJson(r.widgets_json, []),
    })),
  });
});

const roleSchema = z.object({
  code: z.string().min(2).max(60).regex(/^[a-z0-9_]+$/),
  name: z.string().min(2).max(100),
  description: z.string().max(400).optional().nullable(),
  portalAccess: z.enum(["admin", "employee", "supervisor", "client"]).default("employee"),
  dataScope: z.enum(["own", "assigned", "department", "branch", "all"]).default("own"),
  isActive: z.boolean().optional().default(true),
  employeeModules: z.record(z.any()).optional().default({}),
  adminPermissions: z.record(z.any()).optional().default({}),
  dashboardWidgets: z.array(z.string()).optional().default([]),
});

rbacAdminRoutes.post("/roles", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const parsed = roleSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const exists = await db.prepare(`SELECT id FROM roles WHERE code = ?`).get(d.code);
  if (exists) return c.json({ error: "Role code already exists" }, 409);

  const roleId = id("role_");
  await db.prepare(
    `INSERT INTO roles (
       id, code, name, description, scope, permissions_json, is_system,
       portal_access, is_active, data_scope, dashboard_config_json, employee_modules_json
     ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
  ).run(
    roleId,
    d.code,
    d.name.trim(),
    d.description?.trim() || null,
    d.dataScope === "all" ? "organization" : "branch",
    JSON.stringify(d.adminPermissions),
    d.portalAccess,
    d.isActive ? 1 : 0,
    d.dataScope,
    JSON.stringify({ widgets: d.dashboardWidgets }),
    JSON.stringify(d.employeeModules),
  );

  await db.prepare(
    `INSERT INTO role_dashboard_configs (id, role_code, widgets_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(role_code) DO UPDATE SET widgets_json = excluded.widgets_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  ).run(id("rdc_"), d.code, JSON.stringify(d.dashboardWidgets), actor.id, nowIso());

  await auditExtended({
    actorUserId: actor.id,
    action: "role_created",
    entityType: "role",
    entityId: roleId,
    newValue: { code: d.code, name: d.name, portalAccess: d.portalAccess, dataScope: d.dataScope },
  });

  return c.json({ id: roleId, code: d.code }, 201);
});

const rolePatchSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(400).optional().nullable(),
  portalAccess: z.enum(["admin", "employee", "supervisor", "client"]).optional(),
  dataScope: z.enum(["own", "assigned", "department", "branch", "all"]).optional(),
  isActive: z.boolean().optional(),
  employeeModules: z.record(z.any()).optional(),
  adminPermissions: z.record(z.any()).optional(),
  dashboardWidgets: z.array(z.string()).optional(),
});

rbacAdminRoutes.patch("/roles/:code", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const code = c.req.param("code") ?? "";
  const prev = await db.prepare(`SELECT * FROM roles WHERE code = ?`).get(code) as any;
  if (!prev) return c.json({ error: "Role not found" }, 404);

  const parsed = rolePatchSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (code === "super_admin" && d.isActive === false) {
    return c.json({ error: "Cannot deactivate super_admin role" }, 400);
  }

  await db.prepare(
    `UPDATE roles SET
       name = COALESCE(?, name),
       description = COALESCE(?, description),
       portal_access = COALESCE(?, portal_access),
       data_scope = COALESCE(?, data_scope),
       is_active = COALESCE(?, is_active),
       permissions_json = COALESCE(?, permissions_json),
       employee_modules_json = COALESCE(?, employee_modules_json),
       dashboard_config_json = COALESCE(?, dashboard_config_json)
     WHERE code = ?`,
  ).run(
    d.name?.trim() || null,
    d.description !== undefined ? d.description : null,
    d.portalAccess || null,
    d.dataScope || null,
    typeof d.isActive === "boolean" ? (d.isActive ? 1 : 0) : null,
    d.adminPermissions ? JSON.stringify(d.adminPermissions) : null,
    d.employeeModules ? JSON.stringify(d.employeeModules) : null,
    d.dashboardWidgets ? JSON.stringify({ widgets: d.dashboardWidgets }) : null,
    code,
  );

  if (d.dashboardWidgets) {
    await db.prepare(
      `INSERT INTO role_dashboard_configs (id, role_code, widgets_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(role_code) DO UPDATE SET widgets_json = excluded.widgets_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).run(id("rdc_"), code, JSON.stringify(d.dashboardWidgets), actor.id, nowIso());
  }

  await auditExtended({
    actorUserId: actor.id,
    action: typeof d.isActive === "boolean" ? (d.isActive ? "role_activated" : "role_deactivated") : "role_permissions_updated",
    entityType: "role",
    entityId: prev.id,
    previousValue: { name: prev.name, is_active: prev.is_active, data_scope: prev.data_scope },
    newValue: d,
  });

  return c.json({ ok: true });
});

rbacAdminRoutes.get("/users", requirePermission("administration", "view"), async (c) => {
  const users = await db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.role, u.branch_id, u.department_id,
              u.designation_id, u.reporting_manager_id, u.employee_id, u.client_id, u.portal_access,
              u.is_active, u.last_login_at, u.created_at,
              b.name as branch_name, dep.name as department_name, des.name as designation_name,
              emp.employee_code, mgr.full_name as reporting_manager_name, cli.name as client_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       LEFT JOIN departments dep ON dep.id = u.department_id
       LEFT JOIN designations des ON des.id = u.designation_id
       LEFT JOIN employees emp ON emp.id = u.employee_id
       LEFT JOIN users mgr ON mgr.id = u.reporting_manager_id
       LEFT JOIN clients cli ON cli.id = u.client_id
       ORDER BY u.created_at DESC`,
    )
    .all() as any[];

  const userRoles = await db.prepare(`SELECT user_id, role_code, is_primary FROM user_roles`).all() as Array<{
    user_id: string;
    role_code: string;
    is_primary: number;
  }>;
  const overrides = await db.prepare(`SELECT * FROM user_permission_overrides`).all() as any[];

  return c.json({
    users: users.map((u) => ({
      ...u,
      roles: Array.from(new Set([u.role, ...userRoles.filter((r) => r.user_id === u.id).map((r) => r.role_code)])),
      overrides: overrides
        .filter((o) => o.user_id === u.id)
        .map((o) => ({ ...o, actions: safeJson(o.actions_json, []) })),
    })),
  });
});

const createUserRbacSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(160),
  phone: z.string().max(30).optional().nullable(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  employeeId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  departmentId: z.string().optional().nullable(),
  designationId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  reportingManagerId: z.string().optional().nullable(),
  roles: z.array(z.string().min(1)).min(1),
  portalAccess: z.enum(["admin", "employee", "supervisor", "client"]).default("employee"),
  isActive: z.boolean().default(true),
});

rbacAdminRoutes.post("/users", requirePermission("administration", "create"), async (c) => {
  const actor = c.get("user");
  const parsed = createUserRbacSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const email = d.email.trim().toLowerCase();

  const existing = await db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) return c.json({ error: "User with this email already exists" }, 409);

  const org = await db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string } | undefined;
  const userId = id("usr_");
  const primaryRole = d.roles[0];
  const now = nowIso();

  await db.prepare(
    `INSERT INTO users (
       id, email, password_hash, full_name, phone, role, organization_id, branch_id,
       department_id, designation_id, reporting_manager_id, employee_id, client_id, portal_access, is_active,
       email_verified, email_verified_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  ).run(
    userId,
    email,
    hashPassword(d.password),
    d.fullName.trim(),
    d.phone?.trim() || null,
    primaryRole,
    org?.id || null,
    d.branchId || null,
    d.departmentId || null,
    d.designationId || null,
    d.reportingManagerId || null,
    d.employeeId || null,
    d.clientId || null,
    d.portalAccess,
    d.isActive ? 1 : 0,
    now,
  );

  if (d.clientId) {
    const clientRole = primaryRole === "client_site_manager" ? "client_site_manager" : "client_org_admin";
    await db.prepare(
      `INSERT INTO client_account_memberships (id, user_id, client_id, role, status)
       VALUES (?, ?, ?, ?, 'active')
       ON CONFLICT (user_id, client_id) DO UPDATE SET role = excluded.role, status = 'active'`,
    ).run(id("cam_"), userId, d.clientId, clientRole);
  }

  for (let i = 0; i < d.roles.length; i++) {
    await db.prepare(
      `INSERT INTO user_roles (id, user_id, role_code, is_primary, assigned_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, role_code) DO NOTHING`,
    ).run(id("ur_"), userId, d.roles[i], i === 0 ? 1 : 0, actor.id);
  }

  if (d.employeeId) {
    await db.prepare(
      `UPDATE employees SET user_id = ?, department_id = COALESCE(?, department_id), reporting_manager_id = COALESCE(?, reporting_manager_id) WHERE id = ?`,
    ).run(userId, d.departmentId || null, d.reportingManagerId || null, d.employeeId);
  }

  await auditExtended({
    actorUserId: actor.id,
    action: "user_account_created_rbac",
    entityType: "user",
    entityId: userId,
    newValue: { email, roles: d.roles, portalAccess: d.portalAccess, branchId: d.branchId, employeeId: d.employeeId },
  });

  return c.json({ id: userId, email, roles: d.roles }, 201);
});

const patchUserAccessSchema = z.object({
  employeeId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  departmentId: z.string().optional().nullable(),
  designationId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  reportingManagerId: z.string().optional().nullable(),
  roles: z.array(z.string().min(1)).optional(),
  portalAccess: z.enum(["admin", "employee", "supervisor", "client"]).optional(),
  isActive: z.boolean().optional(),
  overrides: z
    .array(
      z.object({
        moduleKey: z.string().min(1),
        actions: z.array(z.string()),
        scope: z.enum(["own", "assigned", "department", "branch", "all"]).default("own"),
        effect: z.enum(["allow", "deny"]).default("allow"),
        reason: z.string().optional().nullable(),
      }),
    )
    .optional(),
});

rbacAdminRoutes.patch("/users/:id/access", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const targetId = c.req.param("id") ?? "";
  const prev = await db.prepare(`SELECT * FROM users WHERE id = ?`).get(targetId) as any;
  if (!prev) return c.json({ error: "User not found" }, 404);

  const parsed = patchUserAccessSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const nextPrimaryRole = d.roles && d.roles.length > 0 ? d.roles[0] : prev.role;
  const nextClientId = d.clientId !== undefined ? d.clientId : prev.client_id;
  const nextEmpId = d.employeeId !== undefined ? d.employeeId : prev.employee_id;

  await db.prepare(
    `UPDATE users SET
       employee_id = ?,
       client_id = ?,
       department_id = ?,
       designation_id = ?,
       branch_id = ?,
       reporting_manager_id = ?,
       role = ?,
       portal_access = COALESCE(?, portal_access),
       is_active = COALESCE(?, is_active)
     WHERE id = ?`,
  ).run(
    nextEmpId,
    nextClientId,
    d.departmentId !== undefined ? d.departmentId : prev.department_id,
    d.designationId !== undefined ? d.designationId : prev.designation_id,
    d.branchId !== undefined ? d.branchId : prev.branch_id,
    d.reportingManagerId !== undefined ? d.reportingManagerId : prev.reporting_manager_id,
    nextPrimaryRole,
    d.portalAccess || null,
    typeof d.isActive === "boolean" ? (d.isActive ? 1 : 0) : null,
    targetId,
  );

  if (nextEmpId) {
    await db.prepare(
      `UPDATE employees SET user_id = ?, department_id = COALESCE(?, department_id), reporting_manager_id = COALESCE(?, reporting_manager_id) WHERE id = ?`,
    ).run(
      targetId,
      d.departmentId !== undefined ? d.departmentId : prev.department_id,
      d.reportingManagerId !== undefined ? d.reportingManagerId : prev.reporting_manager_id,
      nextEmpId,
    );
  }

  if (nextClientId) {
    const clientRole = nextPrimaryRole === "client_site_manager" ? "client_site_manager" : "client_org_admin";
    await db.prepare(
      `INSERT INTO client_account_memberships (id, user_id, client_id, role, status)
       VALUES (?, ?, ?, ?, 'active')
       ON CONFLICT (user_id, client_id) DO UPDATE SET role = excluded.role, status = 'active'`,
    ).run(id("cam_"), targetId, nextClientId, clientRole);
  }

  if (d.roles) {
    await db.prepare(`DELETE FROM user_roles WHERE user_id = ?`).run(targetId);
    for (let i = 0; i < d.roles.length; i++) {
      await db.prepare(
        `INSERT INTO user_roles (id, user_id, role_code, is_primary, assigned_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, role_code) DO NOTHING`,
      ).run(id("ur_"), targetId, d.roles[i], i === 0 ? 1 : 0, actor.id);
    }
  }

  if (d.overrides) {
    await db.prepare(`DELETE FROM user_permission_overrides WHERE user_id = ?`).run(targetId);
    for (const ov of d.overrides) {
      await db.prepare(
        `INSERT INTO user_permission_overrides (id, user_id, module_key, actions_json, scope, effect, reason, granted_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id("upo_"), targetId, ov.moduleKey, JSON.stringify(ov.actions), ov.scope, ov.effect, ov.reason || null, actor.id);
    }
  }

  await auditExtended({
    actorUserId: actor.id,
    action: typeof d.isActive === "boolean" && d.isActive !== (prev.is_active === 1)
      ? d.isActive
        ? "user_account_activated"
        : "user_account_deactivated"
      : "user_access_updated",
    entityType: "user",
    entityId: targetId,
    previousValue: { role: prev.role, is_active: prev.is_active, branch_id: prev.branch_id },
    newValue: d,
  });

  return c.json({ ok: true });
});

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
