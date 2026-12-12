import { BRAND, NOINDEX_ROUTE_PREFIXES } from "@sentricore/shared";

export type PublicBranding = {
  name?: string;
  legalName?: string;
  tagline?: string;
  logoUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  workingHours?: string | null;
  mapUrl?: string | null;
  website?: string | null;
  socialProfiles?: string[];
  serviceAreas?: string[];
  headerCtaLabel?: string | null;
  headerCtaTo?: string | null;
  footerDescription?: string | null;
  copyrightText?: string | null;
};

export const DEFAULT_OG_IMAGE_PATH = "/images/rajforce/01-hero-security-team.webp";
export const DEFAULT_OG_IMAGE_ALT =
  "RajForce uniformed Indian security team stationed at a corporate office entrance";

function parseOrigin(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getCanonicalSiteOrigin(): string {
  const configured =
    parseOrigin(import.meta.env.VITE_SITE_URL) ||
    parseOrigin(import.meta.env.VITE_VERCEL_PROD_URL);
  if (configured) return configured;

  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "";
}

export function isNonIndexableDeployment(): boolean {
  if (import.meta.env.VITE_VERCEL_ENV === "preview") {
    return true;
  }
  if (typeof window === "undefined") return false;

  const host = window.location.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1") {
    return false;
  }

  const configuredOrigin = parseOrigin(import.meta.env.VITE_SITE_URL);
  if (configuredOrigin) {
    try {
      const canonicalHost = new URL(configuredOrigin).hostname.toLowerCase();
      if (host !== canonicalHost) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function isNoIndexPath(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  return NOINDEX_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  const clean = pathname.split(/[?#]/)[0] || "/";
  if (clean === "/") return "/";
  return clean.endsWith("/") ? clean.slice(0, -1) : clean;
}

export function buildCanonicalUrl(pathname: string, origin = getCanonicalSiteOrigin()): string {
  const normalized = normalizePathname(pathname);
  if (!origin) return normalized;
  return normalized === "/" ? `${origin}/` : `${origin}${normalized}`;
}

export function resolveAbsoluteAssetUrl(
  assetPathOrUrl?: string | null,
  origin = getCanonicalSiteOrigin(),
): string {
  const target = assetPathOrUrl?.trim() || DEFAULT_OG_IMAGE_PATH;
  if (/^https?:\/\//i.test(target)) return target;
  const cleanPath = target.startsWith("/") ? target : `/${target}`;
  return origin ? `${origin}${cleanPath}` : cleanPath;
}

export function formatSeoTitle(title?: string, brandName = BRAND.name): string {
  if (!title || !title.trim()) {
    return `${brandName} — ${BRAND.tagline}`;
  }
  const clean = title.trim();
  if (clean.toLowerCase().includes("rajforce") || clean.toLowerCase().includes("sentricore")) {
    return clean;
  }
  return `${clean} | ${brandName}`;
}
