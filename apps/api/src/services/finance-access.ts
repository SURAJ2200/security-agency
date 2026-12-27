import type { AppUser } from "../middleware/auth.js";
import type { ClientContext } from "../middleware/client-scope.js";
import type { EffectiveAccess } from "./rbac.js";
import { getRoleRecord } from "../middleware/auth.js";
import { computeEffectiveAccess } from "./rbac.js";

export type FinanceRowScope = { clause: string; params: unknown[] };

/** Resolve row visibility from authenticated identity and persisted effective RBAC. */
export async function resolveInvoiceRowScope(
  user: AppUser,
  access: EffectiveAccess | undefined,
  clientCtx?: ClientContext,
): Promise<FinanceRowScope | null> {
  if (!user.is_active || !user.organization_id) return null;

  if (user.role === "client_org_admin" || user.role === "client_site_manager") {
    if (!clientCtx || clientCtx.isProspect || !clientCtx.clientId) return null;
    return {
      clause: "inv.client_id = ? AND cl.organization_id = ?",
      params: [clientCtx.clientId, user.organization_id],
    };
  }

  const resolvedAccess = access ?? await computeEffectiveAccess(user.id, user);
  if (!resolvedAccess || resolvedAccess.userId !== user.id) return null;
  const roles = [...new Set(resolvedAccess.roles)];
  if (!roles.length) return null;
  if (roles.includes("super_admin")) {
    return { clause: "cl.organization_id = ?", params: [user.organization_id] };
  }

  const roleRecords = await Promise.all(roles.map((role) => getRoleRecord(role)));
  if (roleRecords.some((role) => role.scope === "organization")) {
    return { clause: "cl.organization_id = ?", params: [user.organization_id] };
  }
  if (!resolvedAccess.branchId || resolvedAccess.branchId !== user.branch_id) return null;
  return {
    clause: "cl.organization_id = ? AND cl.branch_id = ?",
    params: [user.organization_id, resolvedAccess.branchId],
  };
}

export function invoiceScopeSql(scope: FinanceRowScope, invoiceAlias = "inv", clientAlias = "cl") {
  return {
    clause: scope.clause.replaceAll("inv.", `${invoiceAlias}.`).replaceAll("cl.", `${clientAlias}.`),
    params: scope.params,
  };
}
