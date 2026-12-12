import type { Context, Next } from "hono";
import {
  ADMIN_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  hasModulePermission,
  type AdminModule,
  type EmployeeModuleKey,
  type ModulePermissionMap,
  type PermissionAction,
  type RbacAction,
  type Role,
} from "@sentricore/shared";
import { db, hashToken, type DbUser } from "../db/index.js";
import type { ClientContext } from "./client-scope.js";
import { computeEffectiveAccess, hasEmployeePerm, type EffectiveAccess } from "../services/rbac.js";

export type AppUser = Omit<DbUser, "password_hash">;

declare module "hono" {
  interface ContextVariableMap {
    user: AppUser;
    clientCtx: ClientContext;
    access: EffectiveAccess;
  }
}

export function getBearer(c: Context): string | null {
  const header = c.req.header("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7);
}

export async function loadUserByToken(token: string): Promise<AppUser | null> {
  const row = (await db
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.is_active = 1`,
    )
    .get(hashToken(token))) as DbUser | undefined;
  if (!row) return null;
  const { password_hash: _, ...user } = row;
  return user;
}

export async function getRoleRecord(roleCode: string): Promise<{
  code: string;
  scope: string;
  permissions: ModulePermissionMap;
}> {
  const row = (await db
    .prepare(`SELECT code, scope, permissions_json FROM roles WHERE code = ?`)
    .get(roleCode)) as { code: string; scope: string; permissions_json: string } | undefined;
  if (row) {
    try {
      return {
        code: row.code,
        scope: row.scope,
        permissions: JSON.parse(row.permissions_json) as ModulePermissionMap,
      };
    } catch {
      // fall through to default
    }
  }
  return {
    code: roleCode,
    scope: roleCode === "super_admin" || roleCode === "finance_manager" ? "organization" : "branch",
    permissions: DEFAULT_ROLE_PERMISSIONS[roleCode as Role] ?? {},
  };
}

export async function requireAuth(c: Context, next: Next) {
  const token = getBearer(c);
  if (!token) return c.json({ error: "Unauthorized" }, 401);
  // Reuse the authenticated user from the same request.
  // The default auth middleware already validates the session.
  const user = c.get("user") ?? await loadUserByToken(token);
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  // Reuse permissions only within this request.
  const access = c.get("access") ?? await computeEffectiveAccess(user.id, user);
  if (!access) return c.json({ error: "Unauthorized" }, 401);
  c.set("user", user);
  c.set("access", access);
  await next();
}

export function requireRoles(...roles: Role[]) {
  return async (c: Context, next: Next) => {
    const user = c.get("user");
    if (!user || !roles.includes(user.role as Role)) {
      return c.json({ error: "Forbidden" }, 403);
    }
    await next();
  };
}

export function requirePermission(module: AdminModule, action: PermissionAction = "view") {
  return async (c: Context, next: Next) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Unauthorized" }, 401);
    const access = c.get("access") ?? (await computeEffectiveAccess(user.id, user));
    if (!access) return c.json({ error: "Unauthorized" }, 401);
    c.set("access", access);
    if (access.isSuperAdmin) {
      await next();
      return;
    }
    if (!hasModulePermission(access.adminPermissions, module, action)) {
      return c.json(
        { error: "Forbidden", message: `Missing ${module}:${action} permission` },
        403,
      );
    }
    await next();
  };
}

export function requireEmployeePerm(moduleKey: EmployeeModuleKey, action: RbacAction = "view") {
  return async (c: Context, next: Next) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Unauthorized" }, 401);
    const access = c.get("access") ?? (await computeEffectiveAccess(user.id, user));
    if (!access) return c.json({ error: "Unauthorized" }, 401);
    c.set("access", access);
    if (!hasEmployeePerm(access, moduleKey, action)) {
      return c.json(
        { error: "Forbidden", message: `Missing employee module permission ${moduleKey}:${action}` },
        403,
      );
    }
    await next();
  };
}

export function requireAdmin(c: Context, next: Next) {
  return requireRoles(...ADMIN_ROLES)(c, next);
}

export async function isOrgWideUser(user: AppUser): Promise<boolean> {
  if (user.role === "super_admin") return true;
  const roleRec = await getRoleRecord(user.role);
  return roleRec.scope === "organization";
}

export async function assertBranchAccess(user: AppUser, targetBranchId: string | null | undefined): Promise<boolean> {
  if (!targetBranchId) return true;
  if (await isOrgWideUser(user)) return true;
  return user.branch_id === targetBranchId;
}
