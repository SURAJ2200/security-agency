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

function usePublishedItem(section: string, slug: string) {
  const { data } = usePublicWebsite();
  return data?.sections?.[section]?.find(item => item.slug === slug);
}

const SERVICE_IMAGE_MAP: Record<string, string> = {
  "corporate-office-security": PUBLIC_IMAGES.services.corporate,
  "residential-security": PUBLIC_IMAGES.services.residential,
  "housing-society-apartment-security": PUBLIC_IMAGES.services.residential,
  "industrial-factory-security": PUBLIC_IMAGES.services.industrial,
  "warehouse-logistics-security": PUBLIC_IMAGES.services.warehouse,
  "hospital-security": PUBLIC_IMAGES.services.healthcare,
  "retail-shopping-mall-security": PUBLIC_IMAGES.services.retail,
  "cctv-monitoring": PUBLIC_IMAGES.services.monitoring,
};

export function ServicesIndexPage() {
  const { data: websiteData, isFetching } = usePublicWebsite();
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const cmsServices = websiteData?.sections?.service || [];
  const origin = getCanonicalSiteOrigin();
  const city = branding?.city?.trim();

  useSeoMeta({
    title: city
      ? `Security Guard & Manpower Services in ${city} | RajCommando`
      : "Security Guard & Facility Manpower Services | RajCommando",
    description: `Explore professional security services${city ? ` in ${city}` : ""}: corporate office security, residential society guards, industrial & warehouse guarding, event security, and CCTV monitoring.`,
    path: "/services",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    structuredData: [
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: "Services" }], origin),
    ],
  });
  const servicesManagedInCms = Boolean(websiteData?.managedSections?.includes("service"));
  const items =
    servicesManagedInCms || cmsServices.length > 0
      ? cmsServices.map((s) => ({
          slug: s.slug,
          title: s.title,
          summary: s.summary,
          imageUrl: s.data?.imageUrl || SERVICE_IMAGE_MAP[s.slug] || PUBLIC_IMAGES.services.corporate,
          imageAlt: s.data?.imageAlt || s.title,
        }))
      : SERVICE_SLUGS.map((slug) => {
          const profile = getServiceContentProfile(slug);
          return {
            slug,
            title: profile.title,
            summary: profile.overview,
            imageUrl: SERVICE_IMAGE_MAP[slug] || profile.imageUrl,
            imageAlt: profile.imageAlt,
          };
        });

  return (
    <>
      <PublicPageHeader
        title="Security & Integrated Services"
        subtitle="Dedicated guarding, supervision, front-desk support and site monitoring tailored to your property."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Services" }]}
      />
      <section className="pub-section bg-white">
        {isFetching && cmsServices.length === 0 && (
          <div className="pub-container mb-4 flex justify-end">
            <UpdatingIndicator active={true} label="Syncing live service updates..." />
          </div>
        )}
        <div className="pub-container grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((svc, index) => (
            <Link
              key={svc.slug}
              to={`/services/${svc.slug}`}
              className="group flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#86242A]"
            >
              <PublicPhoto
                src={svc.imageUrl}
                alt={svc.imageAlt}
                width={800}
                height={500}
                {...photoProps(svc.imageUrl, photoSizes.card)}
                loading={index === 0 ? "eager" : "lazy"}
                fetchPriority={index === 0 ? "high" : "auto"}
                className="h-[190px] w-full object-cover"
              />
              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <h2 className="pub-card-title capitalize group-hover:text-[#86242A]">{svc.title}</h2>
                  {svc.summary && <p className="mt-2 text-[14px] text-[#404040]">{svc.summary}</p>}
                </div>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#86242A]">
                  View details <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

export function ServiceDetailPage() {
  const { slug = "" } = useParams();
  const serviceQuery = usePublicLiveQuery<{ service: any }>(
    `/public/services/${slug}`, Boolean(slug)
  );
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const loading = serviceQuery.isLoading;
  const item = usePublishedItem("service", slug);
  const cmsService = serviceQuery.data?.service ?? (loading && item
    ? { title: item.title, overview: item.summary, ...item.data }
    : null);

  const isKnownStaticSlug = (SERVICE_SLUGS as readonly string[]).includes(slug);
  const isNotFound = !loading && !cmsService && !isKnownStaticSlug;

  const profile = getServiceContentProfile(slug);
  const title = cmsService?.title || profile.title;
  const overview = cmsService?.overview || profile.overview;
  const imageUrl = cmsService?.imageUrl || profile.imageUrl;
  const imageAlt = cmsService?.imageAlt || profile.imageAlt;
  const includes: string[] = cmsService?.responsibilities?.length ? cmsService.responsibilities : profile.includes;
  const benefits: string[] = cmsService?.benefits?.length ? cmsService.benefits : profile.benefits;
  const process: string[] = cmsService?.process?.length ? cmsService.process : profile.process;
  const faqs: Array<{ q: string; a: string }> = cmsService?.faqs?.length ? cmsService.faqs : profile.faqs;
  const related = profile.relatedSlugs.map((s) => getServiceContentProfile(s));
  const origin = getCanonicalSiteOrigin();
  const city = branding?.city?.trim();

  useSeoMeta({
    title: isNotFound
      ? "Service Not Found | RajCommando Security Services"
      : city
        ? `${title} in ${city} | RajCommando Security Services`
        : `${title} | RajCommando Security Services`,
    description: overview,
    path: `/services/${slug}`,
    imageUrl,
    imageAlt,
    noindex: isNotFound,
    structuredData: isNotFound
      ? []
      : [
          buildOrganizationSchema(branding, origin),
          buildServiceSchema({
            name: title,
            description: overview,
            slug,
            imageUrl,
            branding,
            origin,
          }),
          buildBreadcrumbListSchema(
            [
              { name: "Home", path: "/" },
              { name: "Services", path: "/services" },
              { name: title },
            ],
            origin,
          ),
          buildFaqPageSchema(faqs),
        ],
  });

  if (loading && !cmsService && !isKnownStaticSlug) {
    return (
      <section className="pub-section bg-white">
        <PageSkeleton variant="article" reserveViewport />
      </section>
    );
  }

  if (isNotFound) {
    return (
      <>
        <PublicPageHeader
          title="Service Not Found"
          subtitle="The requested security service page does not exist."
          breadcrumbs={[{ label: "Home", to: "/" }, { label: "Services", to: "/services" }, { label: "Not Found" }]}
        />
        <section className="pub-section bg-white">
          <div className="pub-container space-y-4">
            <p className="text-[16px] text-[#404040]">
              Please browse our active security and facility services directory.
            </p>
            <PublicButton to="/services" variant="primary">
              View All Security Services
            </PublicButton>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      {/* Section A: Compact Service Hero */}
      <section className="relative flex min-h-[300px] items-center overflow-hidden border-b border-[#DEDEDA] bg-[#1E242B] py-10 md:min-h-[360px]">
        <PublicPhoto
          src={imageUrl}
          alt={imageAlt}
          width={1400}
          height={700}
          {...photoProps(imageUrl, photoSizes.hero)}
          loading="eager"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background: "linear-gradient(90deg, rgba(18, 22, 28, 0.86) 0%, rgba(18, 22, 28, 0.68) 60%, rgba(18, 22, 28, 0.45) 100%)",
          }}
        />
        <div className="pub-container relative z-10 w-full">
          <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px] text-white/75">
            <Link to="/" className="hover:text-white">Home</Link>
            <span>/</span>
            <Link to="/services" className="hover:text-white">Services</Link>
            <span>/</span>
            <span className="text-white">{title}</span>
          </nav>
          <h1 className="max-w-3xl text-[28px] font-semibold leading-[1.18] text-white sm:text-[36px] md:text-[42px]">
            {title}
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-[1.6] text-white/90 sm:text-[16px]">{overview}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <PublicButton to={`/request-deployment?service=${encodeURIComponent(slug)}`} variant="primary">
              Request a Quote
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PublicButton>
            <Link
              to="/contact"
              className="inline-flex min-h-[48px] items-center justify-center rounded-[4px] border border-white/80 px-5 text-[15px] font-semibold text-white hover:bg-white/15"
            >
              Discuss Requirements
            </Link>
          </div>
        </div>
      </section>

      {/* Section B: Service Overview (2-column) */}
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#171717]">Service overview</h2>
            <div className="mt-4 space-y-4 text-[16px] leading-[1.65] text-[#404040]">
              {profile.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </div>
          <div className="min-w-0 lg:col-span-6">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <PublicPhoto
                src={imageUrl}
                alt={imageAlt}
                width={1000}
                height={750}
                {...photoProps(imageUrl, photoSizes.half)}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section C, D, E: What Includes, Who It Is For & Benefits */}
      <section className="pub-section border-y border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid gap-6 lg:grid-cols-3">
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <h2 className="pub-card-title">What this service includes</h2>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#404040]">
              {includes.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <h2 className="pub-card-title">Who this service is for</h2>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#404040]">
              {profile.whoItIsFor.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <h2 className="pub-card-title">Practical benefits</h2>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#404040]">
              {benefits.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Customer Requirements, Deployment Considerations & Related Industries */}
      <section className="pub-section border-t border-[#DEDEDA] bg-white">
        <div className="pub-container grid gap-6 lg:grid-cols-3">
          <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
            <h2 className="pub-card-title">Typical customer requirements</h2>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#404040]">
              {profile.customerRequirements.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
            <h2 className="pub-card-title">Deployment considerations</h2>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#404040]">
              {profile.deploymentConsiderations.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
            <h2 className="pub-card-title">Service areas &amp; relevant sectors</h2>
            <p className="mt-3 text-[14px] leading-[1.6] text-[#404040]">
              {branding?.serviceAreas && branding.serviceAreas.length > 0
                ? `Verified coverage areas: ${branding.serviceAreas.join(", ")}.`
                : city
                  ? `Available for verified client sites in ${city} and confirmed surrounding corridors.`
                  : "Deployment availability is confirmed by city, shift volume, and post requirements during quotation review."}
            </p>
            {profile.relatedIndustries.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                  Applicable Industry Sectors
                </p>
                <div className="flex flex-wrap gap-2">
                  {profile.relatedIndustries.map((ind) => (
                    <Link
                      key={ind.slug}
                      to={`/industries/${ind.slug}`}
                      className="rounded-[4px] border border-[#DEDEDA] bg-white px-3 py-1.5 text-[13px] font-medium text-[#171717] hover:border-[#86242A] hover:text-[#86242A]"
                    >
                      {ind.label}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section F & G: Personnel Supervision + Coordination Process */}
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <PublicPhoto
                src={PUBLIC_IMAGES.aboutBriefing.src}
                alt={PUBLIC_IMAGES.aboutBriefing.alt}
                width={900}
                height={675}
                {...photoProps(PUBLIC_IMAGES.aboutBriefing.src, photoSizes.panel)}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
            <h2 className="pub-h3 mt-5 text-[#171717]">Personnel &amp; supervision</h2>
            <p className="mt-2 text-[15px] leading-[1.6] text-[#404040]">{profile.supervisionNote}</p>
            <div className="mt-6 space-y-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 text-[14px] leading-[1.6] text-[#404040]">
              <div>
                <h3 className="text-[15px] font-semibold text-[#171717]">What to include for a quotation</h3>
                <p className="mt-1">
                  Share your property type, site locality, number of entry/exit gates, desired shift hours, and required
                  roles (guards, female security personnel, or supervisors). You can also use our structured{" "}
                  <Link to="/request-deployment" className="font-medium text-[#86242A] hover:underline">
                    Request Deployment form
                  </Link>
                  .
                </p>
              </div>
              <div className="border-t border-[#DEDEDA] pt-3">
                <h3 className="text-[15px] font-semibold text-[#171717]">Recruitment enquiries</h3>
                <p className="mt-1">
                  Candidates applying for guard or supervisor openings can check active positions on our{" "}
                  <Link to="/careers" className="font-medium text-[#86242A] hover:underline">
                    Careers page
                  </Link>{" "}
                  or review our{" "}
                  <Link to="/training-recruitment" className="font-medium text-[#86242A] hover:underline">
                    Training &amp; Recruitment standards
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <h2 className="pub-h2 text-[#171717]">Service coordination process</h2>
            <ol className="mt-5 space-y-3">
              {process.map((step, i) => (
                <li key={step} className="flex gap-4 rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] p-4">
                  <span className="text-[14px] font-semibold text-[#86242A]">0{i + 1}</span>
                  <span className="text-[15px] leading-[1.55] text-[#171717]">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Section H: Service FAQs */}
      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container max-w-3xl">
          <h2 className="pub-h2 text-[#171717]">Frequently asked questions</h2>
          <div className="mt-5 space-y-2.5">
            {faqs.map((f) => (
              <details key={f.q} className="rounded-[4px] border border-[#DEDEDA] bg-white p-4">
                <summary className="cursor-pointer text-[15px] font-semibold text-[#171717]">{f.q}</summary>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#404040]">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Section I & J: Related Services + CTA */}
      <section className="pub-section border-t border-[#DEDEDA] bg-white">
        <div className="pub-container">
          <h2 className="pub-h2 text-[#171717]">Related security services</h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((rel) => (
              <Link
                key={rel.slug}
                to={`/services/${rel.slug}`}
                className="group flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white hover:border-[#86242A]"
              >
                <PublicPhoto
                  src={rel.imageUrl}
                  alt={rel.imageAlt}
                  width={800}
                  height={500}
                  {...photoProps(rel.imageUrl, photoSizes.card)}
                  loading="lazy"
                  className="h-[190px] w-full object-cover object-top"
                />
                <div className="p-5">
                  <h3 className="pub-card-title group-hover:text-[#86242A]">{rel.title}</h3>
                  <p className="mt-2 text-[14px] text-[#404040]">{rel.overview}</p>
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 sm:flex-row sm:items-center md:p-8">
            <div>
              <h2 className="pub-h3 text-[#171717]">Ready to discuss {title.toLowerCase()}?</h2>
              <p className="mt-1 text-[15px] text-[#404040]">
                Submit your site location, shift timing and staffing estimate for a formal proposal.
              </p>
            </div>
            <PublicButton to={`/request-deployment?service=${encodeURIComponent(slug)}`} variant="primary" className="shrink-0">
              Request a Quote
            </PublicButton>
          </div>
        </div>
      </section>
    </>
  );
}
