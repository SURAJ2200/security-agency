import { BRAND } from "@sentricore/shared";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  buildCanonicalUrl,
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_PATH,
  formatSeoTitle,
  getCanonicalSiteOrigin,
  isNoIndexPath,
  isNonIndexableDeployment,
  resolveAbsoluteAssetUrl,
} from "@/lib/seo";
import type { JsonLdObject } from "@/lib/structured-data";

export type SeoMetaInput = {
  title?: string;
  description?: string;
  path?: string;
  imageUrl?: string | null;
  imageAlt?: string;
  ogType?: "website" | "article";
  publishedTime?: string | null;
  noindex?: boolean;
  structuredData?: Array<JsonLdObject | null | undefined>;
};

function upsertMeta(attr: "name" | "property", key: string, content?: string | null) {
  const selector = `meta[${attr}="${key}"]`;
  const existing = document.head.querySelector(selector);
  if (!content) {
    existing?.remove();
    return;
  }
  const el = existing || document.createElement("meta");
  el.setAttribute(attr, key);
  el.setAttribute("content", content);
  if (!existing) document.head.appendChild(el);
}

function upsertLink(rel: string, href?: string | null) {
  const selector = `link[rel="${rel}"]`;
  const existing = document.head.querySelector(selector);
  if (!href) {
    existing?.remove();
    return;
  }
  const el = existing || document.createElement("link");
  el.setAttribute("rel", rel);
  el.setAttribute("href", href);
  if (!existing) document.head.appendChild(el);
}

export function useSeoMeta({
  title,
  description,
  path,
  imageUrl,
  imageAlt,
  ogType = "website",
  publishedTime,
  noindex = false,
  structuredData,
}: SeoMetaInput) {
  const location = useLocation();
  const targetPath = path ?? location.pathname;
  const serializedJsonLd = JSON.stringify(
    (structuredData || []).filter((item): item is JsonLdObject => Boolean(item)),
  );

  useEffect(() => {
    const origin = getCanonicalSiteOrigin();
    const formattedTitle = formatSeoTitle(title);
    const metaDesc =
      description?.trim() ||
      BRAND.heroSupport;
    const canonicalUrl = buildCanonicalUrl(targetPath, origin);
    const resolvedImage = resolveAbsoluteAssetUrl(imageUrl || DEFAULT_OG_IMAGE_PATH, origin);
    const resolvedImageAlt = imageAlt?.trim() || DEFAULT_OG_IMAGE_ALT;
    const isPreviewOrDuplicate = isNonIndexableDeployment();
    const shouldNoIndex = noindex || isPreviewOrDuplicate || isNoIndexPath(targetPath);

    document.title = formattedTitle;

    upsertMeta("name", "description", metaDesc);
    upsertMeta(
      "name",
      "robots",
      shouldNoIndex
        ? "noindex, nofollow"
        : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
    );
    upsertLink("canonical", canonicalUrl);

    const gscToken = import.meta.env.VITE_GOOGLE_SITE_VERIFICATION?.trim();
    if (gscToken && !isPreviewOrDuplicate) {
      upsertMeta("name", "google-site-verification", gscToken);
    }

    upsertMeta("property", "og:site_name", BRAND.name);
    upsertMeta("property", "og:locale", "en_IN");
    upsertMeta("property", "og:type", ogType);
    upsertMeta("property", "og:title", formattedTitle);
    upsertMeta("property", "og:description", metaDesc);
    upsertMeta("property", "og:url", canonicalUrl);
    upsertMeta("property", "og:image", resolvedImage);
    upsertMeta("property", "og:image:alt", resolvedImageAlt);
    upsertMeta(
      "property",
      "article:published_time",
      ogType === "article" ? publishedTime || null : null,
    );

    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", formattedTitle);
    upsertMeta("name", "twitter:description", metaDesc);
    upsertMeta("name", "twitter:image", resolvedImage);
    upsertMeta("name", "twitter:image:alt", resolvedImageAlt);

    document.head
      .querySelectorAll('script[type="application/ld+json"][data-rf-seo="true"]')
      .forEach((node) => node.remove());

    try {
      const parsed = JSON.parse(serializedJsonLd) as JsonLdObject[];
      for (const item of parsed) {
        const script = document.createElement("script");
        script.type = "application/ld+json";
        script.setAttribute("data-rf-seo", "true");
        script.textContent = JSON.stringify(item);
        document.head.appendChild(script);
      }
    } catch {
      // Ignore malformed JSON-LD serialization
    }
  }, [
    title,
    description,
    targetPath,
    imageUrl,
    imageAlt,
    ogType,
    publishedTime,
    noindex,
    serializedJsonLd,
  ]);
}

export function SeoHead(props: SeoMetaInput) {
  useSeoMeta(props);
  return null;
}

export function RouteRobotsGuard() {
  const location = useLocation();
  const isNoIndex = isNoIndexPath(location.pathname);

  useEffect(() => {
    if (!isNoIndex) return;

    const origin = getCanonicalSiteOrigin();
    const canonicalUrl = buildCanonicalUrl(location.pathname, origin);
    upsertMeta("name", "robots", "noindex, nofollow");
    upsertLink("canonical", canonicalUrl);

    if (location.pathname.startsWith("/app/")) {
      document.title = `Workspace | ${BRAND.name}`;
    } else if (location.pathname.startsWith("/login")) {
      document.title = `Sign In | ${BRAND.name}`;
    } else if (location.pathname.startsWith("/signup")) {
      document.title = `Create Account | ${BRAND.name}`;
    } else if (location.pathname.startsWith("/request-deployment")) {
      document.title = `Request a Security Quote | ${BRAND.name}`;
    } else if (location.pathname.startsWith("/setup-admin")) {
      document.title = `Initial Setup | ${BRAND.name}`;
    }

    document.head
      .querySelectorAll('script[type="application/ld+json"][data-rf-seo="true"]')
      .forEach((node) => node.remove());
  }, [isNoIndex, location.pathname]);

  return null;
}
