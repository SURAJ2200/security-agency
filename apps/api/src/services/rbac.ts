import {
  DEFAULT_EMPLOYEE_ROLE_MODULES,
  DEFAULT_ROLE_DASHBOARDS,
  DEFAULT_ROLE_PERMISSIONS,
  EMPLOYEE_PORTAL_MODULES,
  PORTAL_BY_ROLE,
  normalizeAdminPermissions,
  scopeRank,
  type AdminModule,
  type DashboardWidgetKey,
  type DataAccessScope,
  type EmployeeModuleKey,
  type EmployeeModulePermissionMap,
  type ModulePermissionMap,
  type ModuleRule,
  type PermissionAction,
  type PortalAccessType,
  type RbacAction,
  type Role,
} from "@sentricore/shared";
import { db, id } from "../db/index.js";

export type EffectiveAccess = {
  userId: string;
  isSuperAdmin: boolean;
  roles: string[];
  portalAccess: PortalAccessType;
  branchId: string | null;
  departmentId: string | null;
  employeeId: string | null;
  adminPermissions: ModulePermissionMap;
  employeeModules: EmployeeModulePermissionMap;
  dashboardWidgets: DashboardWidgetKey[];
};

const BUILTIN_ROLE_META: Array<{
  code: string;
  name: string;
  description: string;
  portalAccess: PortalAccessType;
  scope: string;
  dataScope: DataAccessScope;
}> = [
  { code: "super_admin", name: "Super Admin", description: "Full system administration and access control", portalAccess: "admin", scope: "organization", dataScope: "all" },
  { code: "branch_admin", name: "Branch Admin", description: "Branch-level operations and administration", portalAccess: "admin", scope: "branch", dataScope: "branch" },
  { code: "hr_manager", name: "HR Manager", description: "Full HR, recruitment, verification, training, leave & attendance", portalAccess: "employee", scope: "organization", dataScope: "all" },
  { code: "hr_executive", name: "HR Executive", description: "Branch-scoped recruitment, onboarding & employee records", portalAccess: "employee", scope: "branch", dataScope: "branch" },
  { code: "finance_manager", name: "Finance Manager", description: "Payroll, payslips, invoices, payments & financial reports", portalAccess: "employee", scope: "organization", dataScope: "all" },
  { code: "sales_manager", name: "Sales Manager", description: "Leads, follow-ups, surveys, quotations & contracts", portalAccess: "employee", scope: "organization", dataScope: "all" },
  { code: "sales_executive", name: "Sales Executive", description: "Assigned leads, follow-ups & quotation preparation", portalAccess: "employee", scope: "assigned", dataScope: "assigned" },
  { code: "survey_officer", name: "Survey Officer", description: "Assigned site surveys & deployment assessments", portalAccess: "employee", scope: "assigned", dataScope: "assigned" },
  { code: "operations_manager", name: "Operations Manager", description: "Deployments, shifts, attendance, replacements & incidents", portalAccess: "employee", scope: "branch", dataScope: "branch" },
  { code: "field_supervisor", name: "Field Supervisor", description: "Assigned site supervision, attendance & incidents", portalAccess: "supervisor", scope: "assigned", dataScope: "assigned" },
  { code: "security_guard", name: "Security Guard", description: "Own shift schedule, GPS/QR attendance, leave & payslips", portalAccess: "employee", scope: "own", dataScope: "own" },
  { code: "workforce_employee", name: "Workforce Employee", description: "General employee self-service portal", portalAccess: "employee", scope: "own", dataScope: "own" },
  { code: "client_org_admin", name: "Client Org Admin", description: "Client organization administrator", portalAccess: "client", scope: "client", dataScope: "own" },
  { code: "client_site_manager", name: "Client Site Manager", description: "Site-scoped client manager", portalAccess: "client", scope: "site", dataScope: "assigned" },
];

export async function ensureDefaultRbacRoles() {
  const existingRoles = await db.prepare(`
    SELECT r.id, r.code, r.employee_modules_json,
           dc.id AS dashboard_id
    FROM roles r
    LEFT JOIN role_dashboard_configs dc
      ON dc.role_code = r.code
  `).all() as Array<{
    id: string;
    code: string;
    employee_modules_json: string | null;
    dashboard_id: string | null;
  }>;

  const roleMap = new Map(
    existingRoles.map(role => [role.code, role])
  );

  for (const meta of BUILTIN_ROLE_META) {
    const existing = roleMap.get(meta.code);
    const adminPerms = JSON.stringify(DEFAULT_ROLE_PERMISSIONS[meta.code as Role] ?? {});
    const empMods = JSON.stringify(DEFAULT_EMPLOYEE_ROLE_MODULES[meta.code] ?? {});
    const dash = JSON.stringify({ widgets: DEFAULT_ROLE_DASHBOARDS[meta.code] ?? [] });

    if (!existing) {
      await db.prepare(
        `INSERT INTO roles (
           id, code, name, description, scope, permissions_json, is_system,
           portal_access, is_active, data_scope, dashboard_config_json, employee_modules_json
         ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?, ?)
         ON CONFLICT (code) DO NOTHING`,
      ).run(
        id("role_"),
        meta.code,
        meta.name,
        meta.description,
        meta.scope,
        adminPerms,
        meta.portalAccess,
        meta.dataScope,
        dash,
        empMods,
      );
    } else if (!existing.employee_modules_json || existing.employee_modules_json === "{}") {
      await db.prepare(
        `UPDATE roles SET
           employee_modules_json = ?,
           dashboard_config_json = CASE WHEN dashboard_config_json = '{}' OR dashboard_config_json IS NULL THEN ? ELSE dashboard_config_json END,
           data_scope = COALESCE(NULLIF(data_scope, ''), ?),
           portal_access = COALESCE(NULLIF(portal_access, ''), ?)
         WHERE id = ?`,
      ).run(empMods, dash, meta.dataScope, meta.portalAccess, existing.id);
    }

    const hasDash = existing?.dashboard_id;
    if (!hasDash) {
      await db.prepare(
        `INSERT INTO role_dashboard_configs (id, role_code, widgets_json) VALUES (?, ?, ?) ON CONFLICT (role_code) DO NOTHING`,
      ).run(id("rdc_"), meta.code, JSON.stringify(DEFAULT_ROLE_DASHBOARDS[meta.code] ?? []));
    }
  }
}

type AccessUser = {
  id: string;
  role: string;
  branch_id: string | null;
  department_id?: string | null;
  employee_id: string | null;
  portal_access?: string | null;
  is_active: number;
};

export async function computeEffectiveAccess(
  userId: string,
  authenticatedUser?: AccessUser,
): Promise<EffectiveAccess | null> {
  const user = authenticatedUser?.id === userId
    ? authenticatedUser
    : (await db
    .prepare(
      `SELECT id, role, branch_id, department_id, employee_id, portal_access, is_active
       FROM users WHERE id = ?`,
    )
    .get(userId)) as
    | {
        id: string;
        role: string;
        branch_id: string | null;
        department_id: string | null;
        employee_id: string | null;
        portal_access: string | null;
        is_active: number;
      }
    | undefined;

  if (!user || user.is_active !== 1) return null;

  // Fetch assigned roles and their configuration together.
  const assignedRoles = (await db.prepare(`
    SELECT
      assigned.role_code,
      r.code,
      r.scope,
      r.portal_access,
      r.is_active,
      r.data_scope,
      r.permissions_json,
      r.employee_modules_json,
      r.dashboard_config_json,
      dc.widgets_json,
      overrides.items AS permission_overrides
    FROM (
      SELECT ? AS role_code
      UNION
      SELECT role_code FROM user_roles WHERE user_id = ?
    ) assigned
    LEFT JOIN roles r ON r.code = assigned.role_code
    LEFT JOIN role_dashboard_configs dc
      ON dc.role_code = assigned.role_code
    CROSS JOIN (
      SELECT COALESCE(json_agg(o), '[]'::json) AS items
      FROM (SELECT module_key, actions_json, scope, effect
            FROM user_permission_overrides WHERE user_id = ?) o
    ) overrides
  `).all(user.role, userId, userId)) as Array<{
    role_code: string;
    code: string | null;
    scope: string;
    portal_access: string | null;
    is_active: number;
    data_scope: string | null;
    permissions_json: string;
    employee_modules_json: string | null;
    dashboard_config_json: string | null;
    widgets_json: string | null;
    permission_overrides: Array<{ module_key: string; actions_json: string; scope: DataAccessScope; effect: "allow" | "deny" }>;
  }>;

  const candidateCodes = Array.from(new Set(
    [user.role, ...assignedRoles.map(r => r.role_code)].filter(Boolean)
  ));

  const activeRoleRows = assignedRoles.filter(
    (r): r is typeof r & { code: string } => r.code !== null
  );

  const dashboardMap = new Map(
    assignedRoles.map(r => [r.role_code, r.widgets_json])
  );

  const roleMap = new Map(activeRoleRows.map((r) => [r.code, r]));
  const activeRoles: string[] = [];
  for (const code of candidateCodes) {
    const row = roleMap.get(code);
    if (row) {
      if (row.is_active === 1) activeRoles.push(code);
    } else if (code in DEFAULT_ROLE_PERMISSIONS || code in DEFAULT_EMPLOYEE_ROLE_MODULES) {
      activeRoles.push(code);
    }
  }

  const isSuperAdmin = activeRoles.includes("super_admin");
  const adminPermissions: ModulePermissionMap = {};
  const employeeModules: EmployeeModulePermissionMap = {};
  const widgetSet = new Set<DashboardWidgetKey>();

  for (const code of activeRoles) {
    const row = roleMap.get(code);
    // 1. Admin module permissions
    let permsObj: ModulePermissionMap = DEFAULT_ROLE_PERMISSIONS[code as Role] ?? {};
    if (row?.permissions_json) {
      try {
        const parsed = JSON.parse(row.permissions_json);
        if (parsed && typeof parsed === "object") permsObj = parsed;
      } catch {
        // ignore
      }
    }
    for (const [mod, acts] of Object.entries(permsObj) as Array<[AdminModule, PermissionAction[]]>) {
      if (!Array.isArray(acts)) continue;
      const existing = new Set(adminPermissions[mod] ?? []);
      for (const a of acts) existing.add(a);
      adminPermissions[mod] = Array.from(existing);
    }

    // 2. Employee portal module permissions
    let empObj: EmployeeModulePermissionMap = DEFAULT_EMPLOYEE_ROLE_MODULES[code] ?? {};
    if (row?.employee_modules_json && row.employee_modules_json !== "{}") {
      try {
        const parsed = JSON.parse(row.employee_modules_json);
        if (parsed && typeof parsed === "object") empObj = parsed;
      } catch {
        // ignore
      }
    }
    for (const [modKey, rule] of Object.entries(empObj) as Array<[EmployeeModuleKey, ModuleRule]>) {
      if (!rule || !rule.enabled) continue;
      const prev = employeeModules[modKey];
      if (!prev) {
        employeeModules[modKey] = {
          enabled: true,
          actions: Array.from(new Set(rule.actions ?? ["view"])),
          scope: rule.scope ?? "own",
        };
      } else {
        const mergedActions = Array.from(new Set([...prev.actions, ...(rule.actions ?? [])]));
        const bestScope = scopeRank(rule.scope ?? "own") > scopeRank(prev.scope) ? rule.scope : prev.scope;
        employeeModules[modKey] = { enabled: true, actions: mergedActions, scope: bestScope };
      }
    }

    // 3. Dashboard widgets
    const dashRow = { widgets_json: dashboardMap.get(code) };
    let widgets: DashboardWidgetKey[] = DEFAULT_ROLE_DASHBOARDS[code] ?? [];
    if (dashRow?.widgets_json) {
      try {
        const parsed = JSON.parse(dashRow.widgets_json);
        if (Array.isArray(parsed)) widgets = parsed;
      } catch {
        // ignore
      }
    }
    for (const w of widgets) widgetSet.add(w);
  }

  // Apply individual user permission overrides (allow first, then deny — deny-by-default)
  const overrides = assignedRoles[0]?.permission_overrides ?? [];

  for (const ov of overrides.filter((o) => o.effect === "allow")) {
    const key = ov.module_key as EmployeeModuleKey;
    let acts: RbacAction[] = ["view"];
    try {
      const p = JSON.parse(ov.actions_json);
      if (Array.isArray(p)) acts = p;
    } catch {
      // ignore
    }
    const prev = employeeModules[key];
    if (!prev) {
      employeeModules[key] = { enabled: true, actions: acts, scope: ov.scope || "own" };
    } else {
      employeeModules[key] = {
        enabled: true,
        actions: Array.from(new Set([...prev.actions, ...acts])),
        scope: scopeRank(ov.scope || "own") > scopeRank(prev.scope) ? ov.scope : prev.scope,
      };
    }
  }

  for (const ov of overrides.filter((o) => o.effect === "deny")) {
    const key = ov.module_key as EmployeeModuleKey;
    const prev = employeeModules[key];
    if (!prev) continue;
    let denyActs: RbacAction[] = [];
    try {
      const p = JSON.parse(ov.actions_json);
      if (Array.isArray(p)) denyActs = p;
    } catch {
      // ignore
    }
    if (denyActs.length === 0 || denyActs.includes("view")) {
      delete employeeModules[key];
    } else {
      const remaining = prev.actions.filter((a) => !denyActs.includes(a));
      if (remaining.length === 0) delete employeeModules[key];
      else employeeModules[key] = { ...prev, actions: remaining };
    }
  }

  if (isSuperAdmin) {
    for (const m of EMPLOYEE_PORTAL_MODULES) {
      employeeModules[m.key] = {
        enabled: true,
        actions: ["view", "create", "edit", "delete", "assign", "approve", "reject", "export", "download", "print"],
        scope: "all",
      };
    }
  }

  const primaryRoleRow = roleMap.get(user.role);
  const portalAccess =
    ((user.portal_access || primaryRoleRow?.portal_access || PORTAL_BY_ROLE[user.role as Role] || "employee") as PortalAccessType);

  const effectiveAdminPermissions = isSuperAdmin
    ? adminPermissions
    : normalizeAdminPermissions(adminPermissions);

  const effectiveWidgets = isSuperAdmin
    ? Array.from(widgetSet)
    : effectiveAdminPermissions.command_center?.includes("view")
      ? Array.from(widgetSet)
      : [];

  return {
    userId: user.id,
    isSuperAdmin,
    roles: activeRoles,
    portalAccess,
    branchId: user.branch_id,
    departmentId: user.department_id ?? null,
    employeeId: user.employee_id,
    adminPermissions: effectiveAdminPermissions,
    employeeModules,
    dashboardWidgets: effectiveWidgets,
  };
}

export function hasEmployeePerm(
  access: EffectiveAccess | null | undefined,
  moduleKey: EmployeeModuleKey,
  action: RbacAction = "view",
): boolean {
  if (!access) return false;
  if (access.isSuperAdmin) return true;
  const rule = access.employeeModules[moduleKey];
  if (!rule || !rule.enabled) return false;
  return rule.actions.includes(action);
}

export function getModuleScope(access: EffectiveAccess, moduleKey: EmployeeModuleKey): DataAccessScope {
  if (access.isSuperAdmin) return "all";
  return access.employeeModules[moduleKey]?.scope ?? "own";
}

export function buildScopeFilter(
  access: EffectiveAccess,
  moduleKey: EmployeeModuleKey,
  cols: {
    ownCol?: string;
    assignedCol?: string;
    departmentCol?: string;
    branchCol?: string;
  },
): { clause: string; params: any[] } {
  const scope = getModuleScope(access, moduleKey);
  if (scope === "all") return { clause: "", params: [] };

  if (scope === "branch") {
    if (cols.branchCol && access.branchId) {
      return { clause: ` AND ${cols.branchCol} = ?`, params: [access.branchId] };
    }
    return { clause: " AND 1 = 0", params: [] };
  }

  if (scope === "department") {
    if (cols.departmentCol && access.departmentId) {
      return { clause: ` AND ${cols.departmentCol} = ?`, params: [access.departmentId] };
    }
    if (cols.branchCol && access.branchId) {
      return { clause: ` AND ${cols.branchCol} = ?`, params: [access.branchId] };
    }
    return { clause: " AND 1 = 0", params: [] };
  }

  if (scope === "assigned") {
    if (cols.assignedCol) {
      return { clause: ` AND ${cols.assignedCol} = ?`, params: [access.userId] };
    }
    if (cols.ownCol) {
      const val = cols.ownCol.includes("employee_id") ? access.employeeId || "__none__" : access.userId;
      return { clause: ` AND ${cols.ownCol} = ?`, params: [val] };
    }
    return { clause: " AND 1 = 0", params: [] };
  }

  // scope === "own"
  if (cols.ownCol) {
    const val = cols.ownCol.includes("employee_id") || cols.ownCol === "e.id" ? access.employeeId || "__none__" : access.userId;
    return { clause: ` AND ${cols.ownCol} = ?`, params: [val] };
  }
  if (cols.assignedCol) {
    return { clause: ` AND ${cols.assignedCol} = ?`, params: [access.userId] };
  }
  return { clause: " AND 1 = 0", params: [] };
}
