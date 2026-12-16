import { PORTAL_BY_ROLE, type Role } from "./roles.js";

/** Minimal user shape needed for portal/bell resolution (structural). */
export type PortalUserLike = {
  id?: string;
  role?: Role | string | null;
  portalAccess?: string | null;
};

/** Portal key for a user, mirroring the existing RBAC mapping. */
export function resolvePortalKey(user: PortalUserLike | null | undefined): string {
  if (!user) return "employee";
  const portal =
    user.portalAccess || (user.role ? PORTAL_BY_ROLE[user.role as Role] : undefined) || "employee";
  return portal;
}

/**
 * Authorized portal home for a user. Falls back to the public homepage when
 * there is no portal (e.g. job_applicant), so the public header never offers
 * a dashboard the role cannot open.
 */
export function getUserPortalPath(user: PortalUserLike | null | undefined): string {
  if (!user) return "/";
  const portal = resolvePortalKey(user);
  if (portal === "admin") return "/app/admin/dashboard";
  if (portal === "client") return "/app/client/dashboard";
  if (portal === "supervisor") return "/app/supervisor/dashboard";
  if (portal === "employee") return "/app/employee";
  return "/";
}

/** "View all notifications" destination inside the user's own portal. */
export function getNotificationListPath(user: PortalUserLike | null | undefined): string {
  if (!user) return "/login";
  const portal = resolvePortalKey(user);
  if (portal === "admin") return "/app/admin/communications";
  if (portal === "client") return "/app/client/notifications";
  if (portal === "supervisor") return "/app/supervisor/dashboard";
  if (portal === "employee") return "/app/employee/messages";
  return "/";
}

/** Where a bell item should navigate when clicked, by category + portal. */
export function getNotificationNavigationPath(
  user: PortalUserLike | null | undefined,
  category: string | null | undefined,
  meta?: Record<string, unknown> | null,
): string {
  const metaPath = meta && typeof meta.path === "string" && meta.path.startsWith("/") ? meta.path : null;
  // meta.path is only trusted when it lands inside the user's own portal.
  if (metaPath) {
    const portal = resolvePortalKey(user);
    const prefix =
      portal === "admin"
        ? "/app/admin"
        : portal === "client"
          ? "/app/client"
          : portal === "supervisor"
            ? "/app/supervisor"
            : portal === "employee"
              ? "/app/employee"
              : null;
    if (prefix && metaPath.startsWith(prefix)) return metaPath;
  }
  const cat = (category || "").toLowerCase();
  const portal = resolvePortalKey(user);
  const routes: Record<string, Record<string, string>> = {
    admin: {
      attendance: "/app/admin/duty/attendance",
      leave: "/app/admin/hr",
      replacement: "/app/admin/replacements",
      incident: "/app/admin/incidents",
      emergencies: "/app/admin/incidents/emergencies",
      complaints: "/app/admin/incidents/complaints",
      tickets: "/app/admin/incidents/tickets",
      invoice: "/app/admin/finance",
      finance: "/app/admin/finance",
      billing: "/app/admin/finance",
      lead: "/app/admin/crm",
      "enquiry-response": "/app/admin/crm/enquiries",
      enquiry_response: "/app/admin/crm/enquiries",
      deployment_request: "/app/admin/crm/deployment-requests",
      deployment: "/app/admin/clients",
      roster: "/app/admin/duty/roster",
      shift: "/app/admin/duty/roster",
      payroll: "/app/admin/payroll",
      announcement: "/app/admin/communications/announcements",
      communication: "/app/admin/communications",
      notification: "/app/admin/communications",
      recruitment: "/app/admin/recruitment",
      application: "/app/admin/recruitment/applications",
      interview: "/app/admin/recruitment/interviews",
      employee: "/app/admin/employees",
      client: "/app/admin/clients",
      compliance: "/app/admin/compliance",
      inventory: "/app/admin/inventory",
      operations: "/app/admin/operations",
      task: "/app/admin/dashboard/tasks",
      approval: "/app/admin/dashboard/approvals",
    },
    client: {
      attendance: "/app/client/attendance",
      leave: "/app/client/workforce",
      replacement: "/app/client/replacements",
      incident: "/app/client/incidents",
      invoice: "/app/client/billing",
      billing: "/app/client/billing",
      "enquiry-response": "/app/client/enquiries",
      enquiry_response: "/app/client/enquiries",
      deployment_request: "/app/client/deployment-requests",
      deployment: "/app/client/deployments",
      roster: "/app/client/rosters",
      announcement: "/app/client/notifications",
      notification: "/app/client/notifications",
      operations: "/app/client/operations",
      service_request: "/app/client/service-requests",
      quotation: "/app/client/quotations",
      contract: "/app/client/contracts",
      report: "/app/client/reports",
    },
    supervisor: {
      attendance: "/app/supervisor/attendance",
      leave: "/app/supervisor/leave",
      replacement: "/app/supervisor/replacements",
      incident: "/app/supervisor/incidents",
      operations: "/app/supervisor/operations",
      task: "/app/supervisor/operations",
      roster: "/app/supervisor/duty-shifts",
      shift: "/app/supervisor/duty-shifts",
      deployment: "/app/supervisor/workforce",
      report: "/app/supervisor/reports",
      workforce: "/app/supervisor/workforce",
      site: "/app/supervisor/sites",
    },
    employee: {
      attendance: "/app/employee/attendance",
      duty: "/app/employee/duty",
      shift: "/app/employee/duty",
      leave: "/app/employee/leave",
      payroll: "/app/employee/salary",
      salary: "/app/employee/salary",
      payslip: "/app/employee/salary",
      deployment: "/app/employee/duty",
      replacement: "/app/employee/duty",
      incident: "/app/employee/help",
      task: "/app/employee/tasks",
      announcement: "/app/employee/messages",
      notification: "/app/employee/messages",
      message: "/app/employee/messages",
    },
  };
  const table = routes[portal];
  if (table && cat && table[cat]) return table[cat];
  // Unknown categories fall back to the portal's own notifications surface.
  return getNotificationListPath(user);
}

const PUBLIC_PORTAL_PREFIXES = ["/app/admin", "/app/client", "/app/employee", "/app/supervisor"];

/** True when `path` is a same-origin portal path the role may enter. */
export function isPathAllowedForUser(user: PortalUserLike | null | undefined, path: string): boolean {
  if (!user) return false;
  if (!path || !path.startsWith("/") || path.startsWith("//")) return false;
  const clean = path.split(/[?#]/)[0];
  const portal = resolvePortalKey(user);
  const prefix =
    portal === "admin"
      ? "/app/admin"
      : portal === "client"
        ? "/app/client"
        : portal === "supervisor"
          ? "/app/supervisor"
          : portal === "employee"
            ? "/app/employee"
            : null;
  if (!prefix) return false;
  return clean === prefix || clean.startsWith(`${prefix}/`);
}

/**
 * Post-login destination.
 * Returns the validated `from` path when it is safe for this user, otherwise
 * the caller's default. Never opens redirects and never crosses portals.
 */
export function resolvePostLoginDestination(
  user: PortalUserLike | null | undefined,
  from: string | null | undefined,
  fallback: string,
): string {
  if (!from) return fallback;
  if (
    from === "/request-deployment" ||
    from.startsWith("/request-deployment?") ||
    from.startsWith("/request-deployment#")
  ) {
    const portal = resolvePortalKey(user);
    return portal === "client" || portal === "admin" ? from : fallback;
  }
  // Strip query/hash and reject protocol-relative / off-site / loop targets.
  const clean = from.split(/[?#]/)[0];
  if (
    !clean.startsWith("/") ||
    clean.startsWith("//") ||
    clean.startsWith("/login") ||
    clean.startsWith("/signup") ||
    clean.startsWith("/setup-admin")
  ) {
    return fallback;
  }
  if (isPathAllowedForUser(user, from) || !PUBLIC_PORTAL_PREFIXES.some((p) => clean.startsWith(p))) {
    return from;
  }
  return fallback;
}

/** Unread count for a list of notifications (items with no `read_at`). */
export function countUnread<T extends { read_at?: string | null }>(items: readonly T[] | null | undefined): number {
  if (!items) return 0;
  let n = 0;
  for (const item of items) if (!item.read_at) n += 1;
  return n;
}

/** Badge label: hidden at 0, "99+" above 99. */
export function formatUnreadBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  return count > 99 ? "99+" : String(Math.floor(count));
}
