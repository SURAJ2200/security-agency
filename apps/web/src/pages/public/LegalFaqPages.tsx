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

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const isPrivacy = kind === "privacy";
  const title = isPrivacy ? "Privacy Policy" : "Terms & Conditions";
  const meta = isPrivacy ? PRIVACY_POLICY_META : TERMS_META;
  const defaultSections = isPrivacy ? PRIVACY_POLICY_SECTIONS : TERMS_SECTIONS;
  const { data } = usePublicLiveQuery<{ page: any }>(`/public/pages/${kind}`);
  const pageData = data?.page || null;
  const origin = getCanonicalSiteOrigin();
  const pageTitle = pageData?.title || title;
  const pageSummary =
    pageData?.summary ||
    (isPrivacy
      ? "How RajCommando Security Services collects, processes, stores, and protects personal data submitted through forms, authentication portals, and optional analytics."
      : "Website usage terms, acceptable use, intellectual property, enquiry conditions, and limitation rules for RajCommando Security Services.");

  useSeoMeta({
    title: `${pageTitle} | RajCommando Security Services`,
    description: pageSummary,
    path: `/${kind}`,
    structuredData: [
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: pageTitle }], origin),
    ],
  });

  return (
    <>
      <PublicPageHeader
        title={pageTitle}
        subtitle={pageSummary}
        breadcrumbs={[{ label: "Home", to: "/" }, { label: title }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container pub-prose space-y-6 text-[16px] leading-[1.68] text-[#404040]">
          {pageData?.body ? (
            <div className="space-y-4">
              <p className="whitespace-pre-wrap">{pageData.body}</p>
            </div>
          ) : (
            <>
              <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 text-[14px] leading-[1.6]">
                <p className="font-semibold text-[#171717]">
                  Effective Date: {pageData?.meta?.effectiveDate || meta.effectiveDate} · Last Updated:{" "}
                  {pageData?.meta?.lastUpdated || meta.lastUpdated}
                </p>
                <p className="mt-1.5 text-[#404040]">{pageData?.meta?.reviewNotice || meta.reviewNotice}</p>
              </div>
              <div className="space-y-8">
                {(Array.isArray(pageData?.sections) && pageData.sections.length > 0
                  ? (pageData.sections as LegalSection[])
                  : defaultSections
                ).map((section) => (
                  <section key={`${section.number}-${section.title}`} className="border-b border-[#DEDEDA] pb-6 last:border-b-0">
                    <h2 className="pub-h3 text-[#171717]">
                      {section.number}. {section.title}
                    </h2>
                    {section.paragraphs.map((p) => (
                      <p key={p} className="mt-3 text-[16px] leading-[1.68] text-[#404040]">
                        {p}
                      </p>
                    ))}
                    {section.bullets && section.bullets.length > 0 && (
                      <ul className="mt-3 space-y-2 text-[15px] leading-[1.65] text-[#404040]">
                        {section.bullets.map((b) => (
                          <li key={b} className="flex items-start gap-2">
                            <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
              <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 text-[14px]">
                <p className="text-[#171717]">
                  Have privacy questions, data correction requests, or terms enquiries?{" "}
                  <Link to="/contact" className="font-semibold text-[#86242A] hover:underline">
                    Contact RajCommando Security Services
                  </Link>{" "}
                  or review our{" "}
                  <Link
                    to={isPrivacy ? "/terms" : "/privacy"}
                    className="font-semibold text-[#86242A] hover:underline"
                  >
                    {isPrivacy ? "Terms & Conditions" : "Privacy Policy"}
                  </Link>
                  .
                </p>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}

export function FaqPage() {
  const [openKey, setOpenKey] = useState<string | null>("0-0");
  const { data: websiteData } = usePublicWebsite();
  const origin = getCanonicalSiteOrigin();
  const faqManagedInCms = Boolean(websiteData?.managedSections?.includes("faq"));

  const categories: Array<{ category: string; items: Array<{ q: string; a: string; linkTo?: string; linkLabel?: string }> }> = (() => {
    if (!faqManagedInCms) {
      const cmsFaqs: Array<{ q: string; a: string; linkTo?: string; linkLabel?: string }> = (
        websiteData?.sections?.faq || []
      )
        .map((f) => ({ q: f.title, a: String(f.summary || f.data?.body || "") }))
        .filter((f) => Boolean(f.q && f.a));
      const existingQuestions = new Set(
        FAQ_CATEGORIES.flatMap((cat) => cat.items.map((item) => item.q.trim().toLowerCase())),
      );
      const additional = cmsFaqs.filter((item) => !existingQuestions.has(item.q.trim().toLowerCase()));
      return additional.length > 0
        ? [{ category: "Published Agency Updates", items: additional }, ...FAQ_CATEGORIES]
        : FAQ_CATEGORIES;
    }

    const grouped = new Map<string, Array<{ q: string; a: string; linkTo?: string; linkLabel?: string }>>();
    for (const item of websiteData?.sections?.faq || []) {
      const q = (item.title || "").trim();
      const a = String(item.summary || item.data?.body || "").trim();
      if (!q || !a) continue;
      const category = String(item.data?.category || "General Security Services").trim();
      const bucket = grouped.get(category) ?? [];
      bucket.push({
        q,
        a,
        linkTo: typeof item.data?.linkTo === "string" && item.data.linkTo.trim() ? item.data.linkTo.trim() : undefined,
        linkLabel:
          typeof item.data?.linkLabel === "string" && item.data.linkLabel.trim()
            ? item.data.linkLabel.trim()
            : undefined,
      });
      grouped.set(category, bucket);
    }
    return Array.from(grouped.entries()).map(([category, items]) => ({ category, items }));
  })();
  const allFlatFaqs = categories.flatMap((cat) => cat.items.map((item) => ({ q: item.q, a: item.a })));

  useSeoMeta({
    title: "Frequently Asked Questions | RajCommando Security Services",
    description:
      "Detailed answers on RajCommando security services, guard responsibilities, supervision, pricing factors, deployment steps, recruitment, and customer privacy.",
    path: "/faq",
    structuredData: [
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: "FAQ" }], origin),
      buildFaqPageSchema(allFlatFaqs),
    ],
  });

  return (
    <>
      <PublicPageHeader
        title="Frequently Asked Questions"
        subtitle="Clear, categorized answers covering security services, personnel training, deployment workflows, pricing factors, careers, and data privacy."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "FAQ" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container max-w-4xl space-y-10">
          {categories.map((group, catIdx) => (
            <div key={group.category} className="space-y-3">
              <h2 className="pub-h2 text-[#171717]">{group.category}</h2>
              <div className="divide-y divide-[#DEDEDA] border-y border-[#DEDEDA]">
                {group.items.map((item, itemIdx) => {
                  const itemKey = `${catIdx}-${itemIdx}`;
                  const panelId = `faq-panel-${itemKey}`;
                  const isOpen = openKey === itemKey;
                  return (
                    <div key={item.q}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenKey(isOpen ? null : itemKey)}
                        className="flex min-h-[56px] w-full items-center justify-between gap-4 py-4 text-left text-[16px] font-semibold text-[#171717] hover:text-[#86242A]"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-5 w-5 shrink-0 text-[#595959] transition-transform ${
                            isOpen ? "rotate-180 text-[#86242A]" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      <div id={panelId} className={isOpen ? "pb-5" : "hidden"}>
                        <p className="pub-prose text-[16px] leading-[1.65] text-[#404040]">{item.a}</p>
                        {item.linkTo && item.linkLabel && (
                          <Link
                            to={item.linkTo}
                            className="mt-2.5 inline-flex items-center gap-1 text-[14px] font-semibold text-[#86242A] hover:underline"
                          >
                            <span>{item.linkLabel}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
