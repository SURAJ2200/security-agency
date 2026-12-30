import type { Context, Next } from "hono";
import { getBearer, loadUserByToken } from "./auth.js";

/**
 * Deny-by-default auth gate.
 * Only explicitly listed public routes may be called without a valid session.
 */
function isPublicPath(method: string, path: string): boolean {
  if (method === "OPTIONS") return true;

  const normalized = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

  const rules: Array<{ method: string; match: RegExp | string }> = [
    { method: "GET", match: "/api/health" },
    { method: "GET", match: "/api/auth/setup-status" },
    { method: "POST", match: "/api/auth/setup-admin" },
    { method: "POST", match: "/api/auth/signup" },
    { method: "POST", match: "/api/auth/login" },
    { method: "GET", match: "/api/auth/session" },
    { method: "POST", match: "/api/auth/password-reset-request" },
    { method: "POST", match: "/api/auth/password-reset-confirm" },
    { method: "POST", match: "/api/auth/password-reset-otp-confirm" },
    { method: "POST", match: "/api/auth/email-verification/request" },
    { method: "POST", match: "/api/auth/email-verification/confirm" },
    { method: "POST", match: "/api/auth/otp/request" },
    { method: "POST", match: "/api/auth/otp/verify" },
    { method: "GET", match: "/api/auth/invitation" },
    { method: "POST", match: "/api/auth/accept-invitation" },
    { method: "POST", match: "/api/auth/accept-invitation-existing" },
    { method: "POST", match: "/api/email/webhook/resend" },
    { method: "GET", match: "/api/cms/blocks" },
    { method: "GET", match: "/api/cms/services" },
    { method: "GET", match: /^\/api\/cms\/services\/[^/]+$/ },
    { method: "GET", match: "/api/cms/posts" },
    { method: "GET", match: /^\/api\/cms\/posts\/[^/]+$/ },
    { method: "POST", match: "/api/leads" },
    { method: "POST", match: "/api/deployment-requests" },
    { method: "GET", match: "/api/deployment-requests/track" },
    { method: "GET", match: "/api/public/jobs" },
    { method: "POST", match: /^\/api\/public\/jobs\/[^/]+\/apply$/ },
    { method: "GET", match: "/api/public/settings/branding" },
    { method: "GET", match: "/api/public/maintenance" },
    { method: "GET", match: "/api/public/website" },
    { method: "GET", match: "/api/public/announcements" },
    { method: "GET", match: "/api/public/services" },
    { method: "GET", match: /^\/api\/public\/services\/[^/]+$/ },
    { method: "GET", match: /^\/api\/public\/industries\/[^/]+$/ },
    { method: "GET", match: /^\/api\/public\/pages\/[^/]+$/ },
    { method: "GET", match: "/api/public/posts" },
    { method: "GET", match: /^\/api\/public\/posts\/[^/]+$/ },
    { method: "GET", match: /^\/api\/public\/media\/[^/]+$/ },
    { method: "GET", match: "/api/public/sitemap.xml" },
    { method: "GET", match: "/api/public/robots.txt" },
    { method: "GET", match: "/api/public/page-html" },
    // Signature-authenticated demo upload sink (validated in route)
    { method: "PUT", match: "/api/uploads/demo-put" },
    // CRON_SECRET authenticated scheduled worker routes (validated via timingSafeEqual in cron.ts)
    { method: "GET", match: /^\/api\/cron\/(dispatch|tick|morning|night)$/ },
    { method: "POST", match: /^\/api\/cron\/(dispatch|tick|morning|night)$/ },
  ];

  return rules.some((rule) => {
    if (rule.method !== method) return false;
    if (typeof rule.match === "string") return normalized === rule.match;
    return rule.match.test(normalized);
  });
}

export async function requireAuthByDefault(c: Context, next: Next) {
  const path = new URL(c.req.url).pathname;
  const method = c.req.method.toUpperCase();

  if (isPublicPath(method, path)) {
    await next();
    return;
  }

  const token = getBearer(c);
  if (!token) {
    return c.json({ error: "Unauthorized", message: "Login required" }, 401);
  }

  const user = await loadUserByToken(token);
  if (!user) {
    return c.json({ error: "Unauthorized", message: "Invalid or expired session" }, 401);
  }

  c.set("user", user);
  await next();
}
