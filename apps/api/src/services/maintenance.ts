import { BRAND } from "@sentricore/shared";
import { db, nowIso } from "../db/index.js";

/**
 * Maintenance Mode — persistent settings + pure helpers.
 *
 * Storage: `system_settings` key "maintenance.config" (JSON), so toggling
 * takes effect immediately and survives restarts/deploys without a rebuild.
 *
 * Emergency override (deployment-compatible, no DB required):
 *   SENTRICORE_MAINTENANCE_MODE=on   force enabled (DB migration down, etc.)
 *   SENTRICORE_MAINTENANCE_MODE=off  force disabled (emergency unlock)
 * Optional text overrides: SENTRICORE_MAINTENANCE_TITLE,
 * SENTRICORE_MAINTENANCE_MESSAGE, SENTRICORE_MAINTENANCE_RESTORE_AT (ISO).
 * When the env override is set it always wins over the DB value.
 */

export type MaintenanceSettings = {
  enabled: boolean;
  title: string;
  message: string;
  /** Admin-declared expected restoration time (ISO), or null when unset. */
  restoreAt: string | null;
};

export const MAINTENANCE_SETTING_KEY = "maintenance.config";

export const DEFAULT_MAINTENANCE_TITLE = "We'll be right back";
export const DEFAULT_MAINTENANCE_MESSAGE =
  "RajCommando is currently undergoing scheduled maintenance to improve your experience. " +
  "We apologise for the inconvenience — please check back shortly.";

const DEFAULT_RETRY_AFTER_SECONDS = 3600;
const MAX_RETRY_AFTER_SECONDS = 86_400;
const CACHE_TTL_MS = 10_000;

let cache: { value: MaintenanceSettings; expiresAt: number } | null = null;

export function envMaintenanceOverride(): MaintenanceSettings | null {
  const mode = process.env.SENTRICORE_MAINTENANCE_MODE?.trim().toLowerCase();
  if (mode !== "on" && mode !== "off") return null;
  const restoreAtRaw = process.env.SENTRICORE_MAINTENANCE_RESTORE_AT?.trim();
  const restoreAt =
    restoreAtRaw && !Number.isNaN(Date.parse(restoreAtRaw))
      ? new Date(restoreAtRaw).toISOString()
      : null;
  return normalizeMaintenanceSettings({
    enabled: mode === "on",
    title: process.env.SENTRICORE_MAINTENANCE_TITLE,
    message: process.env.SENTRICORE_MAINTENANCE_MESSAGE,
    restoreAt,
  });
}

export function normalizeMaintenanceSettings(raw: unknown): MaintenanceSettings {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const title =
    typeof obj.title === "string" && obj.title.trim()
      ? obj.title.trim().slice(0, 120)
      : DEFAULT_MAINTENANCE_TITLE;
  const message =
    typeof obj.message === "string" && obj.message.trim()
      ? obj.message.trim().slice(0, 1000)
      : DEFAULT_MAINTENANCE_MESSAGE;
  let restoreAt: string | null = null;
  if (typeof obj.restoreAt === "string" && obj.restoreAt.trim()) {
    const parsed = Date.parse(obj.restoreAt);
    if (!Number.isNaN(parsed)) restoreAt = new Date(parsed).toISOString();
  }
  return { enabled: obj.enabled === true, title, message, restoreAt };
}

export function invalidateMaintenanceCache(): void {
  cache = null;
}

export async function getMaintenanceSettings(): Promise<MaintenanceSettings> {
  const forced = envMaintenanceOverride();
  if (forced) return forced;

  if (cache && cache.expiresAt > Date.now()) return cache.value;

  try {
    const row = (await db
      .prepare(`SELECT value FROM system_settings WHERE key = ?`)
      .get(MAINTENANCE_SETTING_KEY)) as { value: string } | undefined;
    const value = normalizeMaintenanceSettings(
      row ? safeParseJson(row.value) : null,
    );
    cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  } catch {
    // DB unavailable (e.g. mid-migration): fall back to the last known
    // settings, else defaults (disabled). The env override above still
    // forces maintenance on when the DB cannot be reached.
    return cache?.value ?? normalizeMaintenanceSettings(null);
  }
}

export async function saveMaintenanceSettings(
  input: MaintenanceSettings,
): Promise<MaintenanceSettings> {
  const value = normalizeMaintenanceSettings(input);
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .run(MAINTENANCE_SETTING_KEY, JSON.stringify(value), nowIso());
  invalidateMaintenanceCache();
  return value;
}

/**
 * Seconds for the Retry-After header: until the declared restoration time
 * when it is in the future, otherwise a conservative 1 hour. Clamped.
 */
export function computeRetryAfterSeconds(
  settings: MaintenanceSettings,
  nowMs: number = Date.now(),
): number {
  if (settings.restoreAt) {
    const restoreMs = Date.parse(settings.restoreAt);
    if (!Number.isNaN(restoreMs) && restoreMs > nowMs) {
      const seconds = Math.ceil((restoreMs - nowMs) / 1000);
      return Math.min(Math.max(seconds, 60), MAX_RETRY_AFTER_SECONDS);
    }
  }
  return DEFAULT_RETRY_AFTER_SECONDS;
}

function safeParseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// ── Standalone 503 maintenance HTML (server-rendered, SEO-safe) ──────────

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeLogoUrl(url: string | null | undefined): string {
  if (typeof url === "string" && url.trim()) {
    const trimmed = url.trim();
    if (
      (trimmed.startsWith("/") && !trimmed.startsWith("//")) ||
      /^https:\/\//i.test(trimmed)
    ) {
      return trimmed;
    }
  }
  return "/branding/rajcommando-symbol.svg";
}

export type MaintenanceHtmlBranding = {
  name?: string | null;
  logoUrl?: string | null;
  email?: string | null;
  phone?: string | null;
};

export function buildMaintenanceHtml(params: {
  settings: MaintenanceSettings;
  branding?: MaintenanceHtmlBranding;
  retryAfterSeconds: number;
}): string {
  const { settings, retryAfterSeconds } = params;
  const brandName = escapeHtml(params.branding?.name?.trim() || BRAND.name);
  const logoUrl = escapeHtml(safeLogoUrl(params.branding?.logoUrl));
  const title = escapeHtml(settings.title);
  const message = escapeHtml(settings.message);

  let restoreLine = "";
  if (settings.restoreAt) {
    const restoreMs = Date.parse(settings.restoreAt);
    if (!Number.isNaN(restoreMs) && restoreMs > Date.now()) {
      const when = new Date(restoreMs).toLocaleString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });
      restoreLine = `<p class="restore">Expected restoration: <strong>${escapeHtml(when)} (IST)</strong></p>`;
    }
  }

  const contactParts: string[] = [];
  if (params.branding?.email?.trim()) {
    contactParts.push(
      `<a href="mailto:${escapeHtml(params.branding.email.trim())}">${escapeHtml(params.branding.email.trim())}</a>`,
    );
  }
  if (params.branding?.phone?.trim()) {
    contactParts.push(
      `<a href="tel:${escapeHtml(params.branding.phone.trim())}">${escapeHtml(params.branding.phone.trim())}</a>`,
    );
  }
  const contactLine = contactParts.length
    ? `<p class="contact">Need urgent assistance? ${contactParts.join(" &middot; ")}</p>`
    : "";

  // Deliberately self-contained inline CSS: no external requests, works even
  // when the app bundle/API/database are down. HTTP 503 + Retry-After are set
  // by the caller; no meta-refresh, no noindex, no countdown timers.
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title} | ${brandName}</title>
<meta name="description" content="${message}" />
<meta name="retry-after" content="${retryAfterSeconds}" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, "Public Sans", Arial, sans-serif; background: #F7F8FA; color: #222222; }
  .wrap { min-height: 100dvh; display: flex; align-items: center; justify-content: center; padding: 24px 16px; }
  .card { max-width: 560px; width: 100%; background: #fff; border: 1px solid #E2E5E9; border-top: 4px solid #86242A; border-radius: 12px; padding: 40px 32px; text-align: center; box-shadow: 0 8px 30px rgba(16,24,40,.08); }
  .logo { height: 56px; width: auto; margin: 0 auto 20px; display: block; }
  h1 { font-size: 28px; line-height: 1.2; margin: 0 0 12px; color: #1E242B; }
  .rule { width: 56px; height: 3px; background: #C5A45D; border-radius: 999px; margin: 0 auto 20px; }
  .message { font-size: 16px; line-height: 1.65; color: #555555; margin: 0 0 20px; }
  .restore { font-size: 14px; color: #1E242B; margin: 0 0 24px; }
  .contact { font-size: 13px; color: #555555; margin: 24px 0 0; }
  .contact a { color: #86242A; font-weight: 600; text-decoration: none; }
  .contact a:hover { text-decoration: underline; }
  .btn { display: inline-block; background: #86242A; color: #fff; font-weight: 600; font-size: 15px; padding: 12px 28px; border-radius: 6px; text-decoration: none; border: 0; cursor: pointer; }
  .btn:hover { background: #6D1D22; }
  .brandline { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #8A9199; margin: 0 0 8px; }
</style>
</head>
<body>
<main class="wrap">
  <section class="card" aria-live="polite">
    <img class="logo" src="${logoUrl}" alt="${brandName} logo" />
    <p class="brandline">${brandName}</p>
    <h1>${title}</h1>
    <div class="rule" aria-hidden="true"></div>
    <p class="message">${message}</p>
    ${restoreLine}
    <a class="btn" href="javascript:location.reload()">Try Again</a>
    ${contactLine}
  </section>
</main>
</body>
</html>`;
}
