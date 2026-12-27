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

export function AboutPage() {
  const { data: websiteData } = usePublicWebsite();
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const pageItem = (websiteData?.sections?.company_page || []).find((p) => p.slug === "about");
  const leadership = websiteData?.sections?.leadership || [];
  const origin = getCanonicalSiteOrigin();
  const city = branding?.city?.trim();

  useSeoMeta({
    title: pageItem?.title || `About RajCommando Security Services${city ? ` in ${city}` : ""}`,
    description:
      pageItem?.summary ||
      `Learn about RajCommando Security Services${city ? ` in ${city}` : ""} — trained security guards, dedicated field supervision, and accountable workforce operations.`,
    path: "/about",
    imageUrl: pageItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src,
    imageAlt: pageItem?.data?.imageAlt || PUBLIC_IMAGES.aboutBriefing.alt,
    structuredData: [
      buildOrganizationSchema(branding, origin),
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: "About Us" }], origin),
    ],
  });

  return (
    <>
      <PublicPageHeader
        title={pageItem?.title || "About RajCommando"}
        subtitle={
          pageItem?.summary ||
          "RajCommando Security Services — disciplined on-site personnel, structured supervision and transparent workforce operations."
        }
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "About Us" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#171717]">
              {pageItem?.data?.heading || "Accountable physical security operations"}
            </h2>
            <p className="pub-prose mt-4 text-[16px] leading-[1.68] text-[#404040] sm:text-[17px]">
              {pageItem?.data?.body ||
                "We plan and deploy security teams for offices, housing societies, hospitals, schools, and factories."}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <PublicButton to="/services" variant="primary">
                Explore Our Services
              </PublicButton>
              <PublicButton to="/contact" variant="secondary">
                Contact Our Team
              </PublicButton>
            </div>
          </div>
          <div className="min-w-0 lg:col-span-6">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <PublicPhoto
                src={pageItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src}
                alt={pageItem?.data?.imageAlt || PUBLIC_IMAGES.aboutBriefing.alt}
                width={1000}
                height={700}
                {...photoProps(pageItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src, photoSizes.half)}
                loading="eager"
                fetchPriority="high"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid gap-6 md:grid-cols-3">
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">Philosophy</p>
            <h3 className="pub-h3 mt-1 text-[#171717]">Protecting people. Securing businesses.</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#404040]">
              Every site deployment is built around alert uniformed presence, clear post instructions and respectful
              conduct toward employees, residents and visitors.
            </p>
          </div>
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">Mission</p>
            <h3 className="pub-h3 mt-1 text-[#171717]">Our Mission</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#404040]">
              {pageItem?.data?.mission ||
                "Deliver dependable protection and clear operational transparency for every client site, backed by documented compliance and verifiable attendance."}
            </p>
          </div>
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">Standards</p>
            <h3 className="pub-h3 mt-1 text-[#171717]">Operating Principles</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#404040]">
              {pageItem?.data?.principles ||
                "We focus on consistent staffing, timely supervisor check-ins, clear incident escalation and responsive client support without exaggerated claims."}
            </p>
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-6">
            <PublicPhoto
              src={PUBLIC_IMAGES.training.src}
              alt={PUBLIC_IMAGES.training.alt}
              width={800}
              height={600}
              {...photoProps(PUBLIC_IMAGES.training.src, photoSizes.pair)}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] object-cover object-top"
            />
            <PublicPhoto
              src={PUBLIC_IMAGES.morningParade.src}
              alt={PUBLIC_IMAGES.morningParade.alt}
              width={800}
              height={600}
              {...photoProps(PUBLIC_IMAGES.morningParade.src, photoSizes.pair)}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] object-cover object-top"
            />
          </div>
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#171717]">Workforce training &amp; shift discipline</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#404040]">
              RajCommando personnel undergo classroom orientation and site-specific induction covering visitor handling,
              gate documentation, emergency escalation and workplace safety awareness. Daily shift parades reinforce
              uniformity and readiness.
            </p>
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#171717]">Management oversight &amp; client coordination</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#404040]">
              Operations managers and field supervisors regularly review site requirements, shift handovers and client
              feedback. Every deployment has clear escalation contacts and portal visibility for authorized client teams.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <PublicButton to="/request-deployment" variant="primary">
                Request a Quote
              </PublicButton>
              <PublicButton to="/industries" variant="secondary">
                Industries Served
              </PublicButton>
            </div>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-6">
            <PublicPhoto
              src={PUBLIC_IMAGES.managementMeeting.src}
              alt={PUBLIC_IMAGES.managementMeeting.alt}
              width={800}
              height={600}
              {...photoProps(PUBLIC_IMAGES.managementMeeting.src, photoSizes.pair)}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] bg-white object-cover object-top"
            />
            <PublicPhoto
              src={PUBLIC_IMAGES.clientMeeting.src}
              alt={PUBLIC_IMAGES.clientMeeting.alt}
              width={800}
              height={600}
              {...photoProps(PUBLIC_IMAGES.clientMeeting.src, photoSizes.pair)}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] bg-white object-cover object-top"
            />
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-white">
        <div className="pub-container">
          <div className="max-w-3xl">
            <h2 className="pub-h2 text-[#171717]">Our vision, values &amp; service approach</h2>
            <p className="mt-3 text-[16px] leading-[1.65] text-[#404040]">
              Our vision is to set a dependable standard for private security manpower and facility support through
              structured supervision, verified attendance tracking, and clear communication with client stakeholders.
            </p>
          </div>
          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "Accountability",
                body: "Verified check-ins, supervisor inspections, and documented shift logs ensure clear visibility across assigned posts.",
              },
              {
                label: "Disciplined Conduct",
                body: "Uniformed personnel follow site-specific post orders, visitor etiquette, and respectful interaction standards.",
              },
              {
                label: "Customer Alignment",
                body: "Staffing plans adapt to actual shift timings, gate volumes, and operational rules before and after deployment.",
              },
              {
                label: "Transparent Operations",
                body: "Authorized client teams receive factual deployment updates and incident reports without inflated promises.",
              },
            ].map((val) => (
              <div key={val.label} className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5">
                <h3 className="text-[16px] font-semibold text-[#171717]">{val.label}</h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#404040]">{val.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 grid gap-8 border-t border-[#DEDEDA] pt-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h2 className="pub-h3 text-[#171717]">Industries we support</h2>
              <p className="mt-2 text-[14px] leading-[1.6] text-[#404040]">
                RajCommando deploys tailored security personnel across commercial, residential, industrial, healthcare,
                logistics, and educational environments.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {PUBLIC_INDUSTRY_CATALOG.map((ind) => (
                  <Link
                    key={ind.slug}
                    to={`/industries/${ind.slug}`}
                    className="rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] px-3.5 py-2 text-[13px] font-semibold text-[#171717] hover:border-[#86242A] hover:text-[#86242A]"
                  >
                    {ind.label}
                  </Link>
                ))}
              </div>
              <div className="mt-5 flex flex-wrap gap-4 text-[14px] font-semibold">
                <Link to="/why-choose-us" className="text-[#86242A] hover:underline">
                  Why Choose RajCommando →
                </Link>
                <Link to="/training-recruitment" className="text-[#86242A] hover:underline">
                  Training &amp; Recruitment →
                </Link>
                <Link to="/compliance" className="text-[#86242A] hover:underline">
                  Compliance Standards →
                </Link>
              </div>
            </div>
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 lg:col-span-5">
              <h2 className="pub-h3 text-[#171717]">Service locations &amp; enquiries</h2>
              <p className="mt-2 text-[14px] leading-[1.6] text-[#404040]">
                {branding?.serviceAreas && branding.serviceAreas.length > 0
                  ? `Active coverage includes ${branding.serviceAreas.join(", ")}.`
                  : city
                    ? `Serving organizations and residential properties in ${city} and confirmed surrounding corridors.`
                    : "Coverage depends on site location, manpower requirements, and operational feasibility confirmed during enquiry review."}
              </p>
              {(branding?.address || branding?.phone || branding?.email) && (
                <address className="mt-3 not-italic space-y-1 text-[13px] text-[#404040]">
                  {branding?.address && <p>{branding.address}</p>}
                  {branding?.phone && (
                    <p>
                      Phone:{" "}
                      <a href={`tel:${branding.phone}`} className="font-medium text-[#171717] hover:text-[#86242A]">
                        {branding.phone}
                      </a>
                    </p>
                  )}
                  {branding?.email && (
                    <p>
                      Email:{" "}
                      <a href={`mailto:${branding.email}`} className="font-medium text-[#171717] hover:text-[#86242A]">
                        {branding.email}
                      </a>
                    </p>
                  )}
                </address>
              )}
              <PublicButton to="/contact" variant="secondary" className="mt-4">
                Contact Our Team
              </PublicButton>
            </div>
          </div>
        </div>
      </section>

      {leadership.length > 0 && (
        <section className="pub-section border-t border-[#DEDEDA] bg-white">
          <div className="pub-container">
            <h2 className="pub-h2 text-[#171717]">Leadership</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {leadership.map((leader) => (
                <article key={leader.id} className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
                  {leader.data?.imageUrl && (
                    <PublicPhoto
                      src={leader.data.imageUrl}
                      alt={leader.data?.imageAlt || leader.title}
                      width={400}
                      height={300}
                      {...photoProps(leader.data.imageUrl, photoSizes.card)}
                      loading="lazy"
                      className="mb-4 h-48 w-full rounded-[4px] object-cover"
                    />
                  )}
                  <h3 className="pub-card-title">{leader.title}</h3>
                  {leader.data?.designation && (
                    <p className="mt-1 text-[14px] font-medium text-[#86242A]">{leader.data.designation}</p>
                  )}
                  {leader.summary && <p className="mt-2 text-[14px] text-[#404040]">{leader.summary}</p>}
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
