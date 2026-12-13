import type { Context, Next } from "hono";
import {
  computeRetryAfterSeconds,
  getMaintenanceSettings,
} from "../services/maintenance.js";
import { getBearer, loadUserByToken, type AppUser } from "./auth.js";

/**
 * Paths that stay available during maintenance for everyone. Everything
 * else is blocked (503) for non–Super Admins — server-side, so direct API
 * calls cannot bypass the frontend maintenance page.
 *
 * Deliberately allowed:
 * - health + SEO files (sitemap/robots keep working; no SEO damage)
 * - page-html (the route itself returns 503 HTML for public URLs, but keeps
 *   serving the app shell for /app/* so a Super Admin can sign in and
 *   disable maintenance — no accidental lockout)
 * - maintenance settings + branding (the maintenance page needs them)
 * - login/session/logout/password-reset (needed to prove Super Admin)
 */
export function isMaintenanceAllowedPath(method: string, rawPath: string): boolean {
  if (method === "OPTIONS") return true;
  const path =
    rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;

  if (method === "GET") {
    return (
      path === "/api/health" ||
      path === "/api/public/sitemap.xml" ||
      path === "/api/public/robots.txt" ||
      path === "/api/public/page-html" ||
      path === "/api/public/maintenance" ||
      path === "/api/public/settings/branding" ||
      path === "/api/auth/setup-status" ||
      path === "/api/auth/session"
    );
  }

  if (method === "POST") {
    return (
      path === "/api/auth/login" ||
      path === "/api/auth/logout" ||
      path === "/api/auth/password-reset-request" ||
      path === "/api/auth/password-reset-confirm"
    );
  }

  return false;
}

export async function isSuperAdminRequest(c: Context): Promise<boolean> {
  let user: AppUser | null = c.get("user") ?? null;
  if (!user) {
    const token = getBearer(c);
    if (token) {
      try {
        user = await loadUserByToken(token);
        if (user) c.set("user", user);
      } catch {
        user = null;
      }
    }
  }
  return user?.role === "super_admin";
}

/**
 * Backend maintenance enforcement. Registered after the deny-by-default
 * auth gate so protected routes already have `c.get("user")` populated;
 * public routes resolve the optional bearer token only when needed.
 */
export async function maintenanceGate(c: Context, next: Next) {
  const settings = await getMaintenanceSettings();
  if (!settings.enabled) {
    await next();
    return;
  }

  if (await isSuperAdminRequest(c)) {
    await next();
    return;
  }

  const method = c.req.method.toUpperCase();
  const pathname = new URL(c.req.url).pathname;
  if (isMaintenanceAllowedPath(method, pathname)) {
    await next();
    return;
  }

  const retryAfterSeconds = computeRetryAfterSeconds(settings);
  c.header("Retry-After", String(retryAfterSeconds));
  c.header("Cache-Control", "no-store, max-age=0");
  c.header("CDN-Cache-Control", "no-store");
  c.header("Vercel-CDN-Cache-Control", "no-store");
  return c.json(
    {
      error: "Service temporarily unavailable",
      message: settings.message,
      code: "MAINTENANCE_MODE",
      maintenance: {
        enabled: settings.enabled,
        title: settings.title,
        message: settings.message,
        restoreAt: settings.restoreAt,
        retryAfterSeconds,
      },
    },
    503,
  );
}
