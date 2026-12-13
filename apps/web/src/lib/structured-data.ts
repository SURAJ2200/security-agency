import { BRAND, DEFAULT_ORGANIZATION_LOGO_PATH } from "@sentricore/shared";
import {
  DEFAULT_OG_IMAGE_PATH,
  resolveAbsoluteAssetUrl,
  type PublicBranding,
} from "./seo";

export type JsonLdObject = Record<string, unknown>;

export function buildOrganizationSchema(
  branding: PublicBranding | null | undefined,
  origin: string,
): JsonLdObject {
  const baseOrigin = origin.replace(/\/+$/, "");
  const name = branding?.legalName || branding?.name || BRAND.name;
  const url = branding?.website || (baseOrigin ? `${baseOrigin}/` : undefined);
  const logo = resolveAbsoluteAssetUrl(
    branding?.logoUrl || DEFAULT_ORGANIZATION_LOGO_PATH,
    baseOrigin,
    DEFAULT_ORGANIZATION_LOGO_PATH,
  );
  const image = resolveAbsoluteAssetUrl(DEFAULT_OG_IMAGE_PATH, baseOrigin);
  const hasVerifiedAddress = Boolean(
    branding?.address || (branding?.city && branding?.state),
  );

  const schema: JsonLdObject = {
    "@context": "https://schema.org",
    "@type": hasVerifiedAddress ? ["Organization", "LocalBusiness"] : "Organization",
    ...(baseOrigin ? { "@id": `${baseOrigin}/#organization` } : {}),
    name,
    description:
      branding?.footerDescription ||
      branding?.tagline ||
      BRAND.heroSupport,
    logo,
    image,
  };

  if (url) schema.url = url;
  if (branding?.phone || branding?.email) {
    schema.contactPoint = {
      "@type": "ContactPoint",
      contactType: "customer service",
      ...(branding.phone ? { telephone: branding.phone } : {}),
      ...(branding.email ? { email: branding.email } : {}),
      availableLanguage: ["English", "Hindi"],
    };
  }
  if (hasVerifiedAddress) {
    if (branding?.phone) schema.telephone = branding.phone;
    if (branding?.email) schema.email = branding.email;
    if (branding?.workingHours) schema.openingHours = branding.workingHours;
    if (branding?.mapUrl) schema.hasMap = branding.mapUrl;
    schema.address = {
      "@type": "PostalAddress",
      ...(branding?.address ? { streetAddress: branding.address } : {}),
      ...(branding?.city ? { addressLocality: branding.city } : {}),
      ...(branding?.state ? { addressRegion: branding.state } : {}),
      ...(branding?.postalCode ? { postalCode: branding.postalCode } : {}),
      addressCountry: branding?.country || "IN",
    };
  }
  if (branding?.serviceAreas && branding.serviceAreas.length > 0) {
    schema.areaServed = branding.serviceAreas.map((area) => ({
      "@type": "Place",
      name: area,
    }));
  }
  if (branding?.socialProfiles && branding.socialProfiles.length > 0) {
    schema.sameAs = branding.socialProfiles;
  }
  return schema;
}

export function buildWebSiteSchema(
  branding: PublicBranding | null | undefined,
  origin: string,
): JsonLdObject {
  const baseOrigin = origin.replace(/\/+$/, "");
  const name = branding?.name || BRAND.name;
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    ...(baseOrigin ? { "@id": `${baseOrigin}/#website` } : {}),
    name,
    url: baseOrigin ? `${baseOrigin}/` : "/",
    publisher: baseOrigin
      ? { "@id": `${baseOrigin}/#organization` }
      : { "@type": "Organization", name: branding?.legalName || name },
  };
}

export function buildBreadcrumbListSchema(
  items: Array<{ name: string; path?: string }>,
  origin: string,
): JsonLdObject {
  const baseOrigin = origin.replace(/\/+$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      ...(item.path
        ? {
            item: baseOrigin
              ? item.path === "/"
                ? `${baseOrigin}/`
                : `${baseOrigin}${item.path.startsWith("/") ? item.path : `/${item.path}`}`
              : item.path,
          }
        : {}),
    })),
  };
}

export function buildServiceSchema({
  name,
  description,
  slug,
  imageUrl,
  branding,
  origin,
}: {
  name: string;
  description: string;
  slug: string;
  imageUrl?: string;
  branding?: PublicBranding | null;
  origin: string;
}): JsonLdObject {
  const baseOrigin = origin.replace(/\/+$/, "");
  const url = baseOrigin ? `${baseOrigin}/services/${slug}` : `/services/${slug}`;
  const providerName = branding?.legalName || branding?.name || BRAND.name;
  const areaServed =
    branding?.serviceAreas && branding.serviceAreas.length > 0
      ? branding.serviceAreas
      : branding?.city || "India";

  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name,
    serviceType: name,
    description,
    url,
    image: resolveAbsoluteAssetUrl(imageUrl, baseOrigin),
    areaServed,
    provider: baseOrigin
      ? { "@id": `${baseOrigin}/#organization` }
      : { "@type": "Organization", name: providerName },
  };
}

export function buildArticleSchema({
  title,
  description,
  slug,
  imageUrl,
  publishedAt,
  author,
  branding,
  origin,
}: {
  title: string;
  description: string;
  slug: string;
  imageUrl?: string | null;
  publishedAt?: string | null;
  author?: string | null;
  branding?: PublicBranding | null;
  origin: string;
}): JsonLdObject {
  const baseOrigin = origin.replace(/\/+$/, "");
  const url = baseOrigin ? `${baseOrigin}/blog/${slug}` : `/blog/${slug}`;
  const orgName = branding?.legalName || branding?.name || BRAND.name;

  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    image: resolveAbsoluteAssetUrl(imageUrl, baseOrigin),
    ...(publishedAt ? { datePublished: publishedAt } : {}),
    author: author
      ? { "@type": "Person", name: author }
      : baseOrigin
        ? { "@id": `${baseOrigin}/#organization` }
        : { "@type": "Organization", name: orgName },
    publisher: baseOrigin
      ? { "@id": `${baseOrigin}/#organization` }
      : {
          "@type": "Organization",
          name: orgName,
          logo: {
            "@type": "ImageObject",
            url: resolveAbsoluteAssetUrl(
              branding?.logoUrl || DEFAULT_ORGANIZATION_LOGO_PATH,
              baseOrigin,
              DEFAULT_ORGANIZATION_LOGO_PATH,
            ),
          },
        },
  };
}

export function buildFaqPageSchema(
  faqs: Array<{ q: string; a: string }>,
): JsonLdObject | null {
  const valid = faqs.filter((f) => f.q?.trim() && f.a?.trim());
  if (valid.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: valid.map((f) => ({
      "@type": "Question",
      name: f.q.trim(),
      acceptedAnswer: {
        "@type": "Answer",
        text: f.a.trim(),
      },
    })),
  };
}
