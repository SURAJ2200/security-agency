import { NOINDEX_ROUTE_PREFIXES } from "./constants.js";

export const CONSENT_STORAGE_KEY = "rf_analytics_consent";
export const GA_SCRIPT_ID = "rf-ga4-script";

export type ConsentState = "granted" | "denied" | null;

const ALLOWED_UTM_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
]);

function normalizePathInternal(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  const clean = pathname.split(/[?#]/)[0] || "/";
  if (clean === "/") return "/";
  return clean.endsWith("/") ? clean.slice(0, -1) : clean;
}

export function isAnalyticsNoIndexPath(pathname: string): boolean {
  const normalized = normalizePathInternal(pathname);
  return NOINDEX_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

/**
 * Validates and normalizes a GA4 / Google Tag measurement ID.
 * Rejects empty values and unconfigured template placeholders such as G-XXXXXXXXXX.
 */
export function validateMeasurementId(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^(G|GT|AW)-[A-Z0-9]{4,}$/i.test(trimmed)) return null;
  if (/^(G|GT|AW)-X+$/i.test(trimmed)) return null;
  return trimmed;
}

export function isPrivacyOptOutEnabled(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return true;
  if (navigator.doNotTrack === "1") return true;
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) {
    return true;
  }
  return false;
}

export function readStoredConsent(): ConsentState {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === "granted" || val === "denied") return val;
  } catch {
    return null;
  }
  return null;
}

export function persistConsent(val: "granted" | "denied"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, val);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * Strips potentially sensitive query parameters (tokens, emails, phone numbers, internal inputs)
 * while retaining standard non-identifying UTM campaign parameters.
 */
export function sanitizeGaPath(pathname: string, search = ""): string {
  const cleanPath = normalizePathInternal(pathname);
  if (!search || !search.includes("=")) return cleanPath;

  try {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const safeParams = new URLSearchParams();
    for (const [key, value] of params.entries()) {
      if (ALLOWED_UTM_PARAMS.has(key.toLowerCase()) && value.trim()) {
        safeParams.set(key.toLowerCase(), value.trim().slice(0, 120));
      }
    }
    const qs = safeParams.toString();
    return qs ? `${cleanPath}?${qs}` : cleanPath;
  } catch {
    return cleanPath;
  }
}

export function sanitizeGaLocation(safePath: string): string | undefined {
  if (typeof window === "undefined" || !window.location?.origin) return undefined;
  return `${window.location.origin}${safePath}`;
}

type GaWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  __rfGaConfiguredIds?: Set<string>;
};

/**
 * Initializes `window.dataLayer`, `window.gtag` (using native `arguments` as required by gtag.js),
 * sends GA4 default consent + config once per Measurement ID, and appends the gtag.js script once.
 */
export function ensureGtagLoaded(rawMeasurementId?: string | null): boolean {
  const measurementId = validateMeasurementId(rawMeasurementId);
  if (!measurementId || typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  const gaWin = window as GaWindow;
  gaWin.dataLayer = gaWin.dataLayer || [];
  if (typeof gaWin.gtag !== "function") {
    // Google's gtag.js queue consumer inspects native `arguments` objects pushed to `dataLayer`;
    // pushing a rest-parameter Array causes commands (`config`, `event`) to be ignored.
    gaWin.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      gaWin.dataLayer?.push(arguments);
    };
  }

  const configuredIds = (gaWin.__rfGaConfiguredIds ||= new Set<string>());
  if (!configuredIds.has(measurementId)) {
    configuredIds.add(measurementId);
    gaWin.gtag("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    gaWin.gtag("js", new Date());
    gaWin.gtag("config", measurementId, {
      anonymize_ip: true,
      send_page_view: false,
    });
  }

  const encodedId = encodeURIComponent(measurementId);
  const existingScript =
    document.getElementById(GA_SCRIPT_ID) ||
    document.querySelector(`script[src*="googletagmanager.com/gtag/js?id=${encodedId}"]`);

  if (!existingScript) {
    const script = document.createElement("script");
    script.id = GA_SCRIPT_ID;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodedId}`;
    document.head.appendChild(script);
  }

  return true;
}

/**
 * Sends a single GA4 `page_view` event for indexable public routes only.
 * Returns the tracked sanitized route string if emitted, or null if skipped.
 */
export function trackPageView({
  measurementId,
  pathname,
  search = "",
  title,
  lastTrackedRoute,
}: {
  measurementId?: string | null;
  pathname: string;
  search?: string;
  title?: string;
  lastTrackedRoute?: string | null;
}): string | null {
  if (isAnalyticsNoIndexPath(pathname)) return null;

  const cleanId = validateMeasurementId(measurementId);
  if (!cleanId || typeof window === "undefined") {
    return null;
  }

  const gaWin = window as GaWindow;
  if (typeof gaWin.gtag !== "function") {
    return null;
  }

  const safePath = sanitizeGaPath(pathname, search);
  if (lastTrackedRoute && lastTrackedRoute === safePath) {
    return null;
  }

  const safeLocation = sanitizeGaLocation(safePath);
  gaWin.gtag("event", "page_view", {
    send_to: cleanId,
    page_path: safePath,
    ...(safeLocation ? { page_location: safeLocation } : {}),
    page_title: title ?? (typeof document !== "undefined" ? document.title : ""),
  });

  return safePath;
}
