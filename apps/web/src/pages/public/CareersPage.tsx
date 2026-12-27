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

const JobDetails = lazy(() => import("@/components/public/JobDetails"));

export function CareersPage() {
  const jobsQuery = usePublicLiveQuery<{ jobs: any[] }>("/public/jobs");
  const { data: websiteData } = usePublicWebsite();
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const careersItem = (websiteData?.sections?.company_page || []).find((p) => p.slug === "careers");
  const expectations: Array<{ title: string; body: string }> =
    Array.isArray(careersItem?.data?.expectations) && careersItem.data.expectations.length > 0
      ? careersItem.data.expectations
      : CAREERS_EXPECTATIONS;
  const careersFaqs: Array<{ q: string; a: string }> =
    Array.isArray(careersItem?.data?.faqs) && careersItem.data.faqs.length > 0
      ? careersItem.data.faqs
      : CAREERS_FAQS;
  const jobs = jobsQuery.data?.jobs || [];
  const loading = jobsQuery.isLoading;
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const origin = getCanonicalSiteOrigin();
  const city = branding?.city?.trim();

  useSeoMeta({
    title: city
      ? `Security Guard & Supervisor Careers in ${city} | RajCommando`
      : "Careers at RajCommando — Security Guard & Supervisor Jobs",
    description: `Explore security guard, female security personnel, and field supervisor job openings${city ? ` in ${city}` : ""} with RajCommando Security Services.`,
    path: "/careers",
    imageUrl: PUBLIC_IMAGES.professionalGuard.src,
    imageAlt: PUBLIC_IMAGES.professionalGuard.alt,
    structuredData: [
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: "Careers" }], origin),
    ],
  });

  return (
    <>
      <PublicPageHeader
        title={careersItem?.title || "Careers at RajCommando"}
        subtitle={
          careersItem?.summary ||
          "Explore current security guard, supervisor and operations opportunities."
        }
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Careers" }]}
      />
      <section className="pub-section border-b border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#171717]">Build a disciplined career in security operations</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#404040]">
              RajCommando recruits security guards, female security personnel, field supervisors and operations
              coordinators. Every selected candidate completes document verification, site orientation and shift
              safety induction before assignment.
            </p>
            <ul className="mt-4 space-y-2 text-[14px] text-[#404040]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                <span>Clear shift rosters, verified attendance tracking and digital payslip access</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                <span>Classroom induction and daily parade supervision</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                <span>Growth pathways from site guard to field supervisor roles</span>
              </li>
            </ul>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-6">
            <PublicPhoto
              src={PUBLIC_IMAGES.professionalGuard.src}
              alt={PUBLIC_IMAGES.professionalGuard.alt}
              width={800}
              height={600}
              {...photoProps(PUBLIC_IMAGES.professionalGuard.src, photoSizes.pair)}
              loading="eager"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] bg-white object-cover object-top"
            />
            <PublicPhoto
              src={PUBLIC_IMAGES.morningParade.src}
              alt={PUBLIC_IMAGES.morningParade.alt}
              width={800}
              height={600}
              {...photoProps(PUBLIC_IMAGES.morningParade.src, photoSizes.pair)}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] bg-white object-cover object-top"
            />
          </div>
        </div>
      </section>
      <section className="pub-section bg-white">
        <div className="pub-container space-y-6">
          <div className="grid gap-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { step: "01", title: "Submit Application", body: "Apply online to an open role or reach out via our recruitment desk." },
              { step: "02", title: "Document Screening", body: "Identity, address and prior experience records are verified before selection." },
              { step: "03", title: "Induction & Parade", body: "Selected candidates complete classroom orientation and uniform standards briefing." },
              { step: "04", title: "Site Assignment", body: "Post instructions and shift schedules are assigned with field supervisor support." },
            ].map((item) => (
              <div key={item.step} className="rounded-[4px] border border-[#DEDEDA] bg-white p-4">
                <p className="text-[12px] font-semibold text-[#86242A]">STEP {item.step}</p>
                <h3 className="mt-1 text-[15px] font-semibold text-[#171717]">{item.title}</h3>
                <p className="mt-1 text-[13px] leading-[1.5] text-[#404040]">{item.body}</p>
              </div>
            ))}
          </div>
          {loading && <ListSkeleton rows={3} withAction />}
          {!loading && jobsQuery.isError && jobs.length === 0 && (
            <div role="alert" className="rounded-[6px] border border-[#B42318]/25 bg-[#B42318]/5 p-6">
              <p className="text-[15px] font-semibold text-[#171717]">Unable to load open positions</p>
              <p className="mt-1 text-[14px] text-[#404040]">{getFriendlyErrorMessage(jobsQuery.error)}</p>
              <PublicButton variant="secondary" className="mt-4" onClick={() => void jobsQuery.refetch()}>
                Try again
              </PublicButton>
            </div>
          )}
          {!loading && !jobsQuery.isError && jobs.length === 0 && (
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-8">
              <h2 className="pub-h3 text-[#171717]">No published openings at this moment</h2>
              <p className="mt-2 text-[15px] text-[#404040]">
                Please check back soon or reach out via our Contact page for upcoming recruitment drives.
              </p>
              <PublicButton to="/contact" variant="secondary" className="mt-5">
                Contact Recruitment
              </PublicButton>
            </div>
          )}

          {jobs.map((job) => (
            <article key={job.id} className="min-w-0 rounded-[6px] border border-[#DEDEDA] bg-white p-5 sm:p-6 md:p-8">
              <Suspense fallback={<h2 className="pub-h3">{job.title}</h2>}>
                <JobDetails job={job} />
              </Suspense>

              <form
                aria-labelledby={`application-${job.id}`}
                className="mt-7 grid min-w-0 items-end gap-4 border-t border-[#DEDEDA] pt-6 sm:grid-cols-2 lg:grid-cols-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (applyingJobId) return;
                  const formEl = e.currentTarget;
                  const fd = new FormData(formEl);
                  setApplyingJobId(String(job.id));
                  try {
                    await api(`/public/jobs/${job.id}/apply`, {
                      method: "POST",
                      json: {
                        applicantName: fd.get("applicantName"),
                        email: fd.get("email"),
                        phone: fd.get("phone"),
                      },
                    });
                    toast.success(
                      "Application submitted",
                      "Thank you for applying with RajCommando Security Services. Our recruitment team will review your details and reach out.",
                    );
                    formEl.reset();
                  } catch (err: any) {
                    toast.error(getFriendlyErrorMessage(err, "Unable to submit application."));
                  } finally {
                    setApplyingJobId(null);
                  }
                }}
              >
                <h3 id={`application-${job.id}`} className="col-span-full text-lg font-semibold text-[#171717]">Application form</h3>
                <Input name="applicantName" label="Full name" placeholder="Your full name" required className="h-11 rounded-[4px] border-[#DEDEDA]" />
                <Input name="email" type="email" label="Email address" placeholder="name@example.com" required className="h-11 rounded-[4px] border-[#DEDEDA]" />
                <Input name="phone" label="Mobile number" placeholder="+91 98XXXXXXXX" required className="h-11 rounded-[4px] border-[#DEDEDA]" />
                <PublicButton
                  type="submit"
                  variant="primary"
                  isLoading={applyingJobId === String(job.id)}
                  loadingText="Submitting..."
                >
                  Apply now
                </PublicButton>
              </form>
              <p className="mt-3 text-[12px] text-[#595959]">
                By applying, you allow RajCommando to review your submitted contact details for recruitment screening as
                outlined in our{" "}
                <Link to="/privacy" className="font-medium text-[#86242A] hover:underline">
                  Privacy Policy
                </Link>
                .
              </p>
            </article>
          ))}

          <div className="grid gap-6 border-t border-[#DEDEDA] pt-8 md:grid-cols-2">
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
              <h2 className="pub-h3 text-[#171717]">Professional expectations &amp; roles</h2>
              <ul className="mt-3 space-y-2.5 text-[14px] leading-[1.6] text-[#404040]">
                {expectations.map((exp) => (
                  <li key={exp.title} className="flex items-start gap-2">
                    <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                    <span>
                      <strong className="text-[#171717]">{exp.title}:</strong> {exp.body}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                to="/training-recruitment"
                className="mt-4 inline-flex items-center gap-1 text-[14px] font-semibold text-[#86242A] hover:underline"
              >
                <span>Read about our Training &amp; Recruitment Process</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
              <h2 className="pub-h3 text-[#171717]">Candidate privacy &amp; recruitment FAQs</h2>
              <div className="mt-3 space-y-2.5">
                {careersFaqs.map((item) => (
                  <details key={item.q} className="rounded-[4px] border border-[#DEDEDA] bg-white p-3.5">
                    <summary className="cursor-pointer text-[14px] font-semibold text-[#171717]">{item.q}</summary>
                    <p className="mt-2 text-[13px] leading-[1.6] text-[#404040]">{item.a}</p>
                  </details>
                ))}
              </div>
              <p className="mt-4 text-[12px] text-[#404040]">
                Questions about applicant data handling are covered in our{" "}
                <Link to="/privacy" className="font-medium text-[#86242A] hover:underline">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
