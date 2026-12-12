import type { ClientPermission } from "@sentricore/shared";
import { hasClientPermission } from "@sentricore/shared";
import type { Context, Next } from "hono";
import { db } from "../db/index.js";

export type ClientContext = {
  clientId: string | null;
  isProspect: boolean;
  role: string;
  isAdminPreview: boolean;
  allowedSiteIds: string[] | null; // null means all sites in clientId
  delegatedPermissions: string[];
};

const ADMIN_PREVIEW_ROLES = [
  "super_admin",
  "branch_admin",
  "operations_manager",
  "sales_manager",
  "finance_manager",
];

export async function resolveClientContext(c: Context): Promise<ClientContext | { error: string; status: 400 | 403 }> {
  const user = c.get("user");
  if (!user || user.is_active !== 1) {
    return { error: "Account is inactive", status: 403 };
  }

  const cachedContext = c.get("clientCtx") as ClientContext | undefined;
  if (cachedContext) return cachedContext;

  const isAdminPreview = ADMIN_PREVIEW_ROLES.includes(user.role);
  const requestedClientId = c.req.header("x-client-id") || c.req.query("clientId") || null;

  if (isAdminPreview) {
    if (!user.organization_id) {
      return { error: "Organization required", status: 403 };
    }

    const branchRestricted = user.role === "branch_admin";

    if (branchRestricted && !user.branch_id) {
      return { error: "Branch access required", status: 403 };
    }

    const candidateId = requestedClientId || user.client_id || null;

    const client = await db.prepare(`
      SELECT clients.id FROM clients
      WHERE organization_id = ?
        AND (CAST(? AS TEXT) IS NULL OR clients.id = ?)
        ${branchRestricted ? `
          AND EXISTS (
            SELECT 1 FROM client_sites s
            WHERE s.client_id = clients.id
              AND s.branch_id = ?
          )
        ` : ""}
      ORDER BY created_at ASC
      LIMIT 1
    `).get(
      user.organization_id,
      candidateId,
      candidateId,
      ...(branchRestricted ? [user.branch_id] : [])
    ) as { id: string } | undefined;

    if (!client) {
      return {
        error: "No authorized client organization found",
        status: 403
      };
    }

    const cid = client.id;

    const previewSiteIds = branchRestricted
      ? (await db.prepare(`
          SELECT id FROM client_sites
          WHERE client_id = ? AND branch_id = ?
        `).all(cid, user.branch_id) as Array<{ id: string }>)
          .map(site => site.id)
      : null;

    return {
      clientId: cid,
      isProspect: false,
      role: user.role,
      isAdminPreview: true,
      allowedSiteIds: previewSiteIds,
      delegatedPermissions: [],
    };
  }

  if (!["client_org_admin", "client_site_manager"].includes(user.role)) {
    return { error: "Forbidden: client access required", status: 403 };
  }

  const memberships = (await db
    .prepare(
      `SELECT client_id, role, delegated_permissions
       FROM client_account_memberships
       WHERE user_id = ? AND status = 'active'`,
    )
    .all(user.id)) as Array<{ client_id: string; role: string; delegated_permissions: string }>;

  let activeClientId: string | null = null;
  let activeRole = user.role;
  let delegatedPermissions: string[] = [];

  if (requestedClientId) {
    const match = memberships.find((m) => m.client_id === requestedClientId);
    if (match) {
      activeClientId = match.client_id;
      activeRole = match.role;
      delegatedPermissions = JSON.parse(match.delegated_permissions || "[]");
    } else if (user.client_id === requestedClientId) {
      activeClientId = user.client_id;
    } else {
      return { error: "Forbidden: unauthorized client organization", status: 403 };
    }
  } else if (memberships.length > 0) {
    const primary = memberships.find((m) => m.client_id === user.client_id) || memberships[0];
    activeClientId = primary.client_id;
    activeRole = primary.role;
    delegatedPermissions = JSON.parse(primary.delegated_permissions || "[]");
  } else if (user.client_id) {
    activeClientId = user.client_id;
  }

  if (!activeClientId) {
    return {
      clientId: null,
      isProspect: true,
      role: activeRole,
      isAdminPreview: false,
      allowedSiteIds: null,
      delegatedPermissions: [],
    };
  }

  let allowedSiteIds: string[] | null = null;
  if (activeRole === "client_site_manager") {
    const scopes = (await db
      .prepare(`SELECT site_id FROM user_site_scopes WHERE user_id = ? AND client_id = ?`)
      .all(user.id, activeClientId)) as Array<{ site_id: string }>;
    allowedSiteIds = scopes.map((s) => s.site_id);
  }

  return {
    clientId: activeClientId,
    isProspect: false,
    role: activeRole,
    isAdminPreview: false,
    allowedSiteIds,
    delegatedPermissions,
  };
}

const PROSPECT_ALLOWED_PERMISSIONS: ClientPermission[] = [
  "client.requests.read",
  "client.quotations.read",
  "client.quotations.respond",
        "client.contracts.read",
];

export function requireClientPerm(permission: ClientPermission) {
  return async (c: Context, next: Next) => {
    const ctx = await resolveClientContext(c);
    if ("error" in ctx) {
      return c.json({ error: ctx.error }, ctx.status);
    }
    if (ctx.isProspect && !PROSPECT_ALLOWED_PERMISSIONS.includes(permission)) {
      return c.json({ error: "Active client organization required for this module" }, 403);
    }
    if (!hasClientPermission(ctx.role, permission, ctx.delegatedPermissions)) {
      return c.json({ error: `Forbidden: missing permission ${permission}` }, 403);
    }
    c.set("clientCtx", ctx);
    await next();
  };
}

export async function assertSiteAllowed(ctx: ClientContext, siteId: string): Promise<boolean> {
  if (!ctx.clientId) return false;
  const site = (await db
    .prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`)
    .get(siteId, ctx.clientId)) as { id: string } | undefined;
  if (!site) return false;
  if (ctx.allowedSiteIds === null) return true;
  return ctx.allowedSiteIds.includes(siteId);
}

export function siteFilterSql(ctx: ClientContext, columnAlias = "site_id"): { clause: string; params: unknown[] } {
  if (ctx.allowedSiteIds === null) {
    return { clause: "", params: [] };
  }
  if (ctx.allowedSiteIds.length === 0) {
    return { clause: ` AND 1 = 0`, params: [] };
  }
  const placeholders = ctx.allowedSiteIds.map(() => "?").join(", ");
  return { clause: ` AND ${columnAlias} IN (${placeholders})`, params: [...ctx.allowedSiteIds] };
}
