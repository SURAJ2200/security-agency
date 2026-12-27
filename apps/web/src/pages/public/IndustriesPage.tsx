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

export function IndustriesPage() {
  const { slug } = useParams();
  const { data: websiteData } = usePublicWebsite();
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const cmsIndustries = websiteData?.sections?.industry || [];
  const origin = getCanonicalSiteOrigin();

  const industriesManagedInCms = Boolean(websiteData?.managedSections?.includes("industry"));
  const industries =
    industriesManagedInCms || cmsIndustries.length > 0
      ? cmsIndustries.map((i) => {
          const base = findIndustryProfile(i.slug) || PUBLIC_INDUSTRY_CATALOG[0];
          return {
            ...base,
            slug: i.slug,
            label: i.title,
            heading: (i.data?.heading as string) || base.heading || i.title,
            introduction: i.summary || base.introduction,
            imageUrl: (i.data?.imageUrl as string) || base.imageUrl,
            imageAlt: (i.data?.imageAlt as string) || base.imageAlt,
            roles: Array.isArray(i.data?.roles) && i.data.roles.length > 0 ? (i.data.roles as string[]) : base.roles,
            serviceSlug: String(i.data?.recommendedServiceSlug || base.serviceSlug),
          };
        })
      : PUBLIC_INDUSTRY_CATALOG;

  const industry = slug
    ? industries.find((i) => i.slug === slug) || (!industriesManagedInCms ? findIndustryProfile(slug) : undefined)
    : undefined;
  const city = branding?.city?.trim();
  const isNotFound = Boolean(slug && !industry);

  useSeoMeta({
    title: slug
      ? industry
        ? `${industry.label} Security Services${city ? ` in ${city}` : ""} | RajCommando`
        : "Industry Not Found | RajCommando"
      : `Industries We Serve${city ? ` in ${city}` : ""} | RajCommando Security Services`,
    description: slug
      ? industry?.introduction || "Sector-specific security guard services from RajCommando Security Services."
      : "Explore sector-specific physical security coverage across corporate offices, residential societies, healthcare, retail, warehouses, industrial plants and educational campuses.",
    path: slug ? `/industries/${slug}` : "/industries",
    imageUrl: industry?.imageUrl || PUBLIC_IMAGES.services.corporate,
    imageAlt: industry?.imageAlt,
    noindex: isNotFound,
    structuredData: [
      buildBreadcrumbListSchema(
        slug
          ? [
              { name: "Home", path: "/" },
              { name: "Industries", path: "/industries" },
              { name: industry?.label || "Not found" },
            ]
          : [{ name: "Home", path: "/" }, { name: "Industries" }],
        origin,
      ),
      ...(industry && industry.faqs?.length > 0 ? [buildFaqPageSchema(industry.faqs)] : []),
    ],
  });

  if (slug) {
    return (
      <>
        <PublicPageHeader
          title={industry?.heading || "Industry not found"}
          subtitle={
            industry
              ? `${industry.label} — tailored guarding, visitor management and field supervision.`
              : "Please select an industry from our directory."
          }
          breadcrumbs={[
            { label: "Home", to: "/" },
            { label: "Industries", to: "/industries" },
            { label: industry?.label || "Not found" },
          ]}
        />
        <section className="pub-section bg-white">
          <div className="pub-container space-y-8">
            {industry ? (
              <>
                <div className="grid items-center gap-8 lg:grid-cols-12">
                  <div className="min-w-0 lg:col-span-5">
                    <div className="overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0]">
                      <PublicPhoto
                        src={industry.imageUrl}
                        alt={industry.imageAlt}
                        width={960}
                        height={640}
                        {...photoProps(industry.imageUrl, photoSizes.panel)}
                        fetchPriority="high"
                        decoding="sync"
                        className="aspect-[16/10] w-full object-cover object-top"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 lg:col-span-7">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                      {industry.label}
                    </p>
                    <h2 className="pub-h2 mt-1 text-[#171717]">{industry.heading}</h2>
                    <p className="mt-4 text-[16px] leading-[1.68] text-[#404040]">
                      {industry.introduction}
                    </p>
                    <div className="mt-6 flex flex-wrap gap-3">
                      <PublicButton
                        to={`/request-deployment?industry=${encodeURIComponent(industry.requestIndustry)}`}
                        variant="primary"
                      >
                        Request a Quote for {industry.label}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </PublicButton>
                      <PublicButton to={`/services/${industry.serviceSlug}`} variant="secondary">
                        {recommendedServiceTitle(industry)}
                      </PublicButton>
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 sm:grid-cols-2 lg:grid-cols-4 lg:p-8">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#171717]">Common security requirements</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                      {industry.commonRequirements.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#171717]">Supported service coverage</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                      {industry.serviceCoverage.map((c) => (
                        <li key={c} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#171717]">Typical personnel deployed</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                      {industry.roles.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#171717]">Practical benefits</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                      {industry.benefits.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-[#287A45]" aria-hidden="true" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
                    <h3 className="text-[16px] font-semibold text-[#171717]">Operational challenges addressed</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                      {industry.operationalChallenges.map((c) => (
                        <li key={c} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
                    <h3 className="text-[16px] font-semibold text-[#171717]">Visitor &amp; access management</h3>
                    <p className="mt-3 text-[14px] leading-[1.6] text-[#404040]">{industry.visitorAndAccessNotes}</p>
                    <h3 className="mt-5 text-[16px] font-semibold text-[#171717]">Incident reporting &amp; coordination</h3>
                    <p className="mt-2 text-[14px] leading-[1.6] text-[#404040]">{industry.incidentCoordinationNotes}</p>
                  </div>
                  <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
                    <h3 className="text-[16px] font-semibold text-[#171717]">Site deployment &amp; safety notes</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                      {industry.deploymentRequirements.map((d) => (
                        <li key={d} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 border-t border-[#DEDEDA] pt-3 text-[13px] leading-[1.55] text-[#404040]">
                      <strong className="text-[#171717]">Safety note:</strong> {industry.safetyConsiderations}
                    </p>
                  </div>
                </div>

                {industry.recommendedServices.length > 0 && (
                  <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
                    <h3 className="text-[17px] font-semibold text-[#171717]">
                      Applicable security services for {industry.label.toLowerCase()}
                    </h3>
                    <div className="mt-4 flex flex-wrap gap-3">
                      {industry.recommendedServices.map((svc) => (
                        <Link
                          key={svc.slug}
                          to={`/services/${svc.slug}`}
                          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#DEDEDA] bg-white px-4 py-2 text-[14px] font-semibold text-[#171717] hover:border-[#86242A] hover:text-[#86242A]"
                        >
                          <span>{svc.title}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {industry.faqs.length > 0 && (
                  <div className="max-w-3xl space-y-3">
                    <h3 className="pub-h3 text-[#171717]">Frequently asked questions for {industry.label.toLowerCase()}</h3>
                    <div className="space-y-2.5">
                      {industry.faqs.map((f) => (
                        <details key={f.q} className="rounded-[4px] border border-[#DEDEDA] bg-white p-4">
                          <summary className="cursor-pointer text-[15px] font-semibold text-[#171717]">{f.q}</summary>
                          <p className="mt-2 text-[14px] leading-[1.6] text-[#404040]">{f.a}</p>
                        </details>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <PublicButton to="/industries" variant="secondary">
                All industries
              </PublicButton>
            )}
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <PublicPageHeader
        title="Industries We Serve"
        subtitle="Select an industry sector to review security requirements, deployed personnel and recommended service coverage."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Industries" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {industries.map((ind, index) => (
            <Link
              key={ind.slug}
              to={`/industries/${ind.slug}`}
              className="flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#86242A]"
            >
              <PublicPhoto
                src={ind.imageUrl}
                alt={ind.imageAlt}
                width={800}
                height={500}
                {...photoProps(ind.imageUrl, photoSizes.card)}
                loading={index === 0 ? "eager" : "lazy"}
                fetchPriority={index === 0 ? "high" : "auto"}
                className="h-[190px] w-full object-cover object-top"
              />
              <div className="flex flex-1 flex-col p-6">
                <h2 className="pub-card-title text-[#171717]">{ind.label}</h2>
                <p className="mt-2 flex-1 text-[14px] leading-[1.6] text-[#404040]">
                  {ind.introduction.slice(0, 145)}...
                </p>
                <span className="mt-4 inline-flex items-center gap-1 text-[14px] font-semibold text-[#86242A]">
                  Explore sector <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
