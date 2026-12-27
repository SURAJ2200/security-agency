import { PublicPhoto } from "@/components/ui/ResponsiveImage";
import { photoProps, photoSizes } from "@sentricore/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicLiveQuery } from "@/lib/public-live-query";
import { PUBLIC_IMAGES, PublicButton, PublicPageHeader, usePublicBranding, usePublicWebsite } from "@/components/public/PublicUI";
import { useSeoMeta } from "@/components/seo/SeoHead";
import { PUBLIC_INDUSTRY_CATALOG, recommendedServiceTitle, findIndustryProfile } from "@/data/publicIndustryCatalog";
import {
  CAREERS_EXPECTATIONS,
  CAREERS_FAQS,
  COMPLIANCE_SECTIONS,
  type ContentSectionBlock,
  FAQ_CATEGORIES,
  type LegalSection,
  PRIVACY_POLICY_META,
  PRIVACY_POLICY_SECTIONS,
  TECHNOLOGY_SECTIONS,
  TERMS_META,
  TERMS_SECTIONS,
  TRAINING_RECRUITMENT_SECTIONS,
  WHY_CHOOSE_US_SECTIONS,
} from "@/data/publicCompanyPages";
import { PUBLIC_INSIGHTS_CATALOG, findInsightArticle } from "@/data/publicInsightsCatalog";
import { getServiceContentProfile } from "@/data/publicServiceCatalog";
import {
  calculateReadingStats,
  extractTocHeadings,
  resolveBlogImageUrl,
  stripMarkdownForExcerpt,
} from "@/lib/blog-utils";
import { getCanonicalSiteOrigin } from "@/lib/seo";
import {
  buildArticleSchema,
  buildBreadcrumbListSchema,
  buildFaqPageSchema,
  buildOrganizationSchema,
  buildServiceSchema,
} from "@/lib/structured-data";
import { SERVICE_SLUGS } from "@sentricore/shared";
import { ArrowLeft, ArrowRight, Calendar, Check, CheckCircle2, ChevronDown, Clock, Search, Share2 } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, getFriendlyErrorMessage, getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { resolvePortalDestination } from "@/pages/auth/LoginPage";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import {
  ArticleSkeleton,
  CardSkeleton,
  ListSkeleton,
  PageSkeleton,
  TextSkeleton,
  UpdatingIndicator,
} from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";

const COMPANY_PAGE_SECTIONS: Record<string, ContentSectionBlock[]> = {
  "why-choose-us": WHY_CHOOSE_US_SECTIONS,
  technology: TECHNOLOGY_SECTIONS,
  "training-recruitment": TRAINING_RECRUITMENT_SECTIONS,
  compliance: COMPLIANCE_SECTIONS,
};

export function SimpleContentPage({
  title,
  subtitle,
  points,
  slug,
}: {
  title: string;
  subtitle: string;
  points: string[];
  slug?: string;
}) {
  const { data: websiteData } = usePublicWebsite();
  const targetSlug = slug || title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const pageItem = (websiteData?.sections?.company_page || []).find((p) => p.slug === targetSlug);
  const cmsSections: ContentSectionBlock[] = Array.isArray(pageItem?.data?.sections)
    ? (pageItem.data.sections as ContentSectionBlock[])
    : [];
  const cmsPoints: string[] = Array.isArray(pageItem?.data?.points) ? pageItem.data.points : [];
  const richSections = cmsSections.length > 0 ? cmsSections : COMPANY_PAGE_SECTIONS[targetSlug] || [];
  const displayPoints = richSections.length > 0 ? [] : cmsPoints.length > 0 ? cmsPoints : points;
  const pageTitle = pageItem?.title || title;
  const pageSubtitle = pageItem?.summary || subtitle;
  const origin = getCanonicalSiteOrigin();

  useSeoMeta({
    title: `${pageTitle} | RajCommando Security Services`,
    description: pageSubtitle,
    path: `/${targetSlug}`,
    structuredData: [
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: pageTitle }], origin),
    ],
  });

  return (
    <>
      <PublicPageHeader
        title={pageTitle}
        subtitle={pageSubtitle}
        breadcrumbs={[{ label: "Home", to: "/" }, { label: pageTitle }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container space-y-10">
          {pageItem?.data?.body && (
            <div className="pub-prose rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
              <p className="whitespace-pre-wrap text-[16px] leading-[1.68] text-[#171717]">{pageItem.data.body}</p>
            </div>
          )}

          {displayPoints.length > 0 && (
            <div className="grid gap-6 md:grid-cols-2">
              {displayPoints.map((p) => (
                <div key={p} className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
                  <p className="text-[16px] leading-[1.65] text-[#171717]">{p}</p>
                </div>
              ))}
            </div>
          )}

          {richSections.length > 0 && (
            <div className="grid gap-6 md:grid-cols-2">
              {richSections.map((sec) => (
                <article key={sec.heading} className="flex flex-col rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
                  <h2 className="pub-h3 text-[#171717]">{sec.heading}</h2>
                  <p className="mt-3 text-[16px] leading-[1.65] text-[#404040]">{sec.body}</p>
                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="mt-4 space-y-2 text-[15px] leading-[1.6] text-[#404040]">
                      {sec.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {sec.linkTo && sec.linkLabel && (
                    <div className="mt-auto pt-4">
                      <Link to={sec.linkTo} className="inline-flex items-center gap-1 text-[14px] font-semibold text-[#86242A] hover:underline">
                        <span>{sec.linkLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          <div className="flex flex-col items-start justify-between gap-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="pub-h3 text-[#171717]">Discuss your security requirements</h2>
              <p className="mt-1 text-[14px] text-[#404040]">
                Speak with our operations team regarding guard deployment, supervision, documentation, or service areas.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <PublicButton to="/request-deployment" variant="primary">
                Request a Quote
              </PublicButton>
              <PublicButton to="/contact" variant="secondary">
                Contact Us
              </PublicButton>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
