import type { Context, Next } from "hono";
import {
  hasSupervisorPermission,
  SUPERVISOR_PERMISSIONS,
  type SupervisorPermission,
} from "@sentricore/shared";
import { db } from "../db/index.js";
import type { AppUser } from "./auth.js";

export type SupervisorContext = {
  user: AppUser;
  supervisorEmployeeId: string | null;
  isOpsOrAdmin: boolean;
  authorizedSiteIds: string[];
  permissions: SupervisorPermission[];
  canSwitchToEmployee: boolean;
};

declare module "hono" {
  interface ContextVariableMap {
    supervisorCtx: SupervisorContext;
  }
}

async function getEffectiveSupervisorPermissions(user: AppUser, roles: string[]): Promise<SupervisorPermission[]> {
  const granted = new Set<SupervisorPermission>();
  for (const r of roles) {
    for (const p of SUPERVISOR_PERMISSIONS) {
      if (hasSupervisorPermission(r, p)) {
        granted.add(p);
      }
    }
  }

  // Check explicit user_permission_overrides for supervisor final approvals or restrictions
  const overrides = (await db
    .prepare(
      `SELECT module_key, actions_json, effect FROM user_permission_overrides WHERE user_id = ? AND module_key LIKE 'supervisor%'`,
    )
    .all(user.id)) as Array<{ module_key: string; actions_json: string; effect: "allow" | "deny" }>;

  for (const ov of overrides.filter((o) => o.effect === "allow")) {
    if ((SUPERVISOR_PERMISSIONS as readonly string[]).includes(ov.module_key)) {
      granted.add(ov.module_key as SupervisorPermission);
    }
    try {
      const parsed = JSON.parse(ov.actions_json);
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if ((SUPERVISOR_PERMISSIONS as readonly string[]).includes(p)) {
            granted.add(p as SupervisorPermission);
          }
        }
      }
    } catch {
      // ignore malformed override json
    }
  }

  for (const ov of overrides.filter((o) => o.effect === "deny")) {
    if ((SUPERVISOR_PERMISSIONS as readonly string[]).includes(ov.module_key)) {
      granted.delete(ov.module_key as SupervisorPermission);
    }
    try {
      const parsed = JSON.parse(ov.actions_json);
      if (Array.isArray(parsed)) {
        for (const p of parsed) granted.delete(p as SupervisorPermission);
      }
    } catch {
      // ignore
    }
  }

  return Array.from(granted);
}

export async function resolveSupervisorScope(c: Context): Promise<SupervisorContext | null> {
  const user = c.get("user");
  const access = c.get("access");
  if (!user) return null;

  const roles = access?.roles?.length ? access.roles : [user.role];
  const allowedRole = roles.some((r) =>
    ["field_supervisor", "operations_manager", "branch_admin", "super_admin"].includes(r),
  );
  if (!allowedRole && access?.portalAccess !== "supervisor") {
    return null;
  }

  const isOpsOrAdmin = roles.some((r) => ["operations_manager", "branch_admin", "super_admin"].includes(r));
  const today = new Date().toISOString().slice(0, 10);

  let authorizedSiteIds: string[] = [];

  if (roles.some((r) => ["super_admin", "operations_manager"].includes(r))) {
    const rows = (await db.prepare(`SELECT id FROM client_sites WHERE status != 'archived' ORDER BY name`).all()) as Array<{
      id: string;
    }>;
    authorizedSiteIds = rows.map((r) => r.id);
  } else if (roles.includes("branch_admin")) {
    const rows = user.branch_id
      ? ((await db
          .prepare(`SELECT id FROM client_sites WHERE branch_id = ? AND status != 'archived' ORDER BY name`)
          .all(user.branch_id)) as Array<{ id: string }>)
      : ((await db.prepare(`SELECT id FROM client_sites WHERE status != 'archived' ORDER BY name`).all()) as Array<{ id: string }>);
    authorizedSiteIds = rows.map((r) => r.id);
  } else if (user.employee_id) {
    const empId = user.employee_id;

    // 1. Sites revoked or expired in supervisor_site_assignments are strictly excluded
    const blockedRows = (await db
      .prepare(
        `SELECT site_id FROM supervisor_site_assignments
         WHERE supervisor_employee_id = ?
           AND (status != 'active' OR effective_from > ? OR (effective_to IS NOT NULL AND effective_to < ?))`,
      )
      .all(empId, today, today)) as Array<{ site_id: string }>;
    const blockedSet = new Set(blockedRows.map((b) => b.site_id));

    // 2. Explicitly active supervisor_site_assignments
    const explicitActive = (await db
      .prepare(
        `SELECT site_id FROM supervisor_site_assignments
         WHERE supervisor_employee_id = ?
           AND status = 'active'
           AND effective_from <= ?
           AND (effective_to IS NULL OR effective_to >= ?)`,
      )
      .all(empId, today, today)) as Array<{ site_id: string }>;

    // 3. Backward-compatible assignments via deployments / deployment_plans / client_sites (unless revoked/expired)
    const depSites = (await db
      .prepare(
        `SELECT DISTINCT site_id FROM deployments WHERE supervisor_id = ? AND status = 'active'
         UNION
         SELECT DISTINCT site_id FROM deployment_plans WHERE supervisor_id = ? AND status != 'archived'
         UNION
         SELECT DISTINCT id as site_id FROM client_sites WHERE supervisor_id = ? AND status != 'archived'`,
      )
      .all(empId, empId, empId)) as Array<{ site_id: string }>;

    const combined = new Set<string>();
    for (const r of explicitActive) combined.add(r.site_id);
    for (const r of depSites) {
      if (!blockedSet.has(r.site_id)) combined.add(r.site_id);
    }
    authorizedSiteIds = Array.from(combined);
  }

  return {
    user,
    supervisorEmployeeId: user.employee_id || null,
    isOpsOrAdmin,
    authorizedSiteIds,
    permissions: await getEffectiveSupervisorPermissions(user, roles),
    canSwitchToEmployee: Boolean(user.employee_id),
  };
}

export async function attachSupervisorScope(c: Context, next: Next) {
  const ctx = await resolveSupervisorScope(c);
  if (!ctx) {
    return c.json({ error: "Forbidden", message: "Supervisor portal access required" }, 403);
  }
  c.set("supervisorCtx", ctx);
  await next();
}

export function requireSupervisorPerm(perm: SupervisorPermission) {
  return async (c: Context, next: Next) => {
    const ctx = c.get("supervisorCtx");
    if (!ctx) return c.json({ error: "Forbidden" }, 403);
    if (!ctx.permissions.includes(perm)) {
      return c.json({ error: "Forbidden", message: `Missing permission: ${perm}` }, 403);
    }
    await next();
  };
}

export function assertSiteInScope(ctx: SupervisorContext, siteId: string | undefined | null): boolean {
  if (!siteId) return false;
  if (ctx.isOpsOrAdmin) return true;
  return ctx.authorizedSiteIds.includes(siteId);
}

export function sqlInClause(ids: string[]): { clause: string; params: string[] } {
  if (ids.length === 0) return { clause: "('__no_site__')", params: [] };
  return { clause: `(${ids.map(() => "?").join(",")})`, params: ids };
}

export async function employeeInSupervisorScope(ctx: SupervisorContext, employeeId: string): Promise<boolean> {
  if (ctx.isOpsOrAdmin) return true;
  if (ctx.authorizedSiteIds.length === 0) return false;
  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const found = await db
    .prepare(
      `SELECT 1 FROM deployments WHERE employee_id = ? AND site_id IN ${clause} AND status = 'active' LIMIT 1`,
    )
    .get(employeeId, ...params);
  if (found) return true;
  const shiftFound = await db
    .prepare(`SELECT 1 FROM shifts WHERE employee_id = ? AND site_id IN ${clause} LIMIT 1`)
    .get(employeeId, ...params);
  return Boolean(shiftFound);
}
