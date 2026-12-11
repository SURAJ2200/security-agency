import { ArticleMarkdown } from "@/components/public/ArticleMarkdown";
import { PUBLIC_IMAGES, PublicButton, PublicPageHeader, useDocumentSeo, usePublicWebsite } from "@/components/public/PublicUI";
import { PUBLIC_INDUSTRY_CATALOG, findIndustryProfile } from "@/data/publicIndustryCatalog";
import { PUBLIC_INSIGHTS_CATALOG, findInsightArticle } from "@/data/publicInsightsCatalog";
import { getServiceContentProfile } from "@/data/publicServiceCatalog";
import {
  calculateReadingStats,
  extractTocHeadings,
  resolveBlogImageUrl,
  stripMarkdownForExcerpt,
} from "@/lib/blog-utils";
import { SERVICE_SLUGS } from "@sentricore/shared";
import { ArrowLeft, ArrowRight, Calendar, Check, CheckCircle2, ChevronDown, Clock, Search, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";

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

export function AboutPage() {
  const { data: websiteData } = usePublicWebsite();
  const pageItem = (websiteData?.sections?.company_page || []).find((p) => p.slug === "about");
  const leadership = websiteData?.sections?.leadership || [];
  useDocumentSeo(pageItem?.title || "About RajForce", pageItem?.summary || undefined);

  return (
    <>
      <PublicPageHeader
        title={pageItem?.title || "About RajForce"}
        subtitle={
          pageItem?.summary ||
          "RajForce Security Services — disciplined on-site personnel, structured supervision and transparent workforce operations."
        }
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "About Us" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#222222]">
              {pageItem?.data?.heading || "Accountable physical security operations"}
            </h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
              {pageItem?.data?.body ||
                "We plan and deliver structured security deployments for commercial offices, residential communities, healthcare facilities, educational campuses and industrial sites."}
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
              <img
                src={pageItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src}
                alt={pageItem?.data?.imageAlt || PUBLIC_IMAGES.aboutBriefing.alt}
                width={1000}
                height={700}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid gap-6 md:grid-cols-3">
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">Philosophy</p>
            <h3 className="pub-h3 mt-1 text-[#222222]">Protection. Discipline. Trust.</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#555555]">
              Every site deployment is built around alert uniformed presence, clear post instructions and respectful
              conduct toward employees, residents and visitors.
            </p>
          </div>
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">Mission</p>
            <h3 className="pub-h3 mt-1 text-[#222222]">Our Mission</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#555555]">
              {pageItem?.data?.mission ||
                "Deliver dependable protection and clear operational transparency for every client site, backed by documented compliance and verifiable attendance."}
            </p>
          </div>
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">Standards</p>
            <h3 className="pub-h3 mt-1 text-[#222222]">Operating Principles</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#555555]">
              {pageItem?.data?.principles ||
                "We focus on consistent staffing, timely supervisor check-ins, clear incident escalation and responsive client support without exaggerated claims."}
            </p>
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-6">
            <img
              src={PUBLIC_IMAGES.training.src}
              alt={PUBLIC_IMAGES.training.alt}
              width={800}
              height={600}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] object-cover object-top"
            />
            <img
              src={PUBLIC_IMAGES.morningParade.src}
              alt={PUBLIC_IMAGES.morningParade.alt}
              width={800}
              height={600}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] object-cover object-top"
            />
          </div>
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#222222]">Workforce training &amp; shift discipline</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
              RajForce personnel undergo classroom orientation and site-specific induction covering visitor handling,
              gate documentation, emergency escalation and workplace safety awareness. Daily shift parades reinforce
              uniformity and readiness.
            </p>
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#222222]">Management oversight &amp; client coordination</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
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
            <img
              src={PUBLIC_IMAGES.managementMeeting.src}
              alt={PUBLIC_IMAGES.managementMeeting.alt}
              width={800}
              height={600}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] bg-white object-cover object-top"
            />
            <img
              src={PUBLIC_IMAGES.clientMeeting.src}
              alt={PUBLIC_IMAGES.clientMeeting.alt}
              width={800}
              height={600}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] bg-white object-cover object-top"
            />
          </div>
        </div>
      </section>

      {leadership.length > 0 && (
        <section className="pub-section border-t border-[#DEDEDA] bg-white">
          <div className="pub-container">
            <h2 className="pub-h2 text-[#222222]">Leadership</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {leadership.map((leader) => (
                <article key={leader.id} className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
                  {leader.data?.imageUrl && (
                    <img
                      src={leader.data.imageUrl}
                      alt={leader.data?.imageAlt || leader.title}
                      width={400}
                      height={300}
                      loading="lazy"
                      className="mb-4 h-48 w-full rounded-[4px] object-cover"
                    />
                  )}
                  <h3 className="pub-card-title">{leader.title}</h3>
                  {leader.data?.designation && (
                    <p className="mt-1 text-[14px] font-medium text-[#8B252B]">{leader.data.designation}</p>
                  )}
                  {leader.summary && <p className="mt-2 text-[14px] text-[#555555]">{leader.summary}</p>}
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

export function ServicesIndexPage() {
  const { data: websiteData, isLoading } = usePublicWebsite();
  const cmsServices = websiteData?.sections?.service || [];
  const items =
    cmsServices.length > 0
      ? cmsServices.map((s) => ({
          slug: s.slug,
          title: s.title,
          summary: s.summary,
          imageUrl: s.data?.imageUrl || SERVICE_IMAGE_MAP[s.slug] || PUBLIC_IMAGES.services.corporate,
          imageAlt: s.data?.imageAlt || s.title,
        }))
      : SERVICE_SLUGS.map((slug) => ({
          slug,
          title: slug.replaceAll("-", " "),
          summary: null,
          imageUrl: SERVICE_IMAGE_MAP[slug] || PUBLIC_IMAGES.services.corporate,
          imageAlt: slug.replaceAll("-", " "),
        }));

  return (
    <>
      <PublicPageHeader
        title="Security & Integrated Services"
        subtitle="Dedicated guarding, supervision, front-desk support and site monitoring tailored to your property."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Services" }]}
      />
      <section className="pub-section bg-white">
        {isLoading && cmsServices.length === 0 ? (
          <div className="pub-container text-[15px] text-[#555555]">Loading services...</div>
        ) : (
          <div className="pub-container grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((svc) => (
              <Link
                key={svc.slug}
                to={`/services/${svc.slug}`}
                className="group flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#8B252B]"
              >
                <img
                  src={svc.imageUrl}
                  alt={svc.imageAlt}
                  width={800}
                  height={500}
                  loading="lazy"
                  className="h-[190px] w-full object-cover"
                />
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <h2 className="pub-card-title capitalize group-hover:text-[#8B252B]">{svc.title}</h2>
                    {svc.summary && <p className="mt-2 text-[14px] text-[#555555]">{svc.summary}</p>}
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#8B252B]">
                    View details <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export function ServiceDetailPage() {
  const { slug = "" } = useParams();
  const [cmsService, setCmsService] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void api<{ service: any }>(`/public/services/${slug}`)
      .then((d) => setCmsService(d.service))
      .catch(() =>
        api<{ service: any }>(`/cms/services/${slug}`)
          .then((d) => setCmsService(d.service))
          .catch(() => setCmsService(null)),
      )
      .finally(() => setLoading(false));
  }, [slug]);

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

  useDocumentSeo(title, overview);

  if (loading && !cmsService && !profile) {
    return <div className="pub-container py-16 text-[16px] text-[#555555]">Loading service details...</div>;
  }

  return (
    <>
      {/* Section A: Compact Service Hero */}
      <section className="relative flex min-h-[300px] items-center overflow-hidden border-b border-[#DEDEDA] bg-[#1E242B] py-10 md:min-h-[360px]">
        <img
          src={imageUrl}
          alt={imageAlt}
          width={1400}
          height={700}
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
            <h2 className="pub-h2 text-[#222222]">Service overview</h2>
            <div className="mt-4 space-y-4 text-[16px] leading-[1.65] text-[#555555]">
              {profile.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </div>
          <div className="min-w-0 lg:col-span-6">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <img
                src={imageUrl}
                alt={imageAlt}
                width={1000}
                height={750}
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
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#555555]">
              {includes.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <h2 className="pub-card-title">Who this service is for</h2>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#555555]">
              {profile.whoItIsFor.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
            <h2 className="pub-card-title">Practical benefits</h2>
            <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.55] text-[#555555]">
              {benefits.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Section F & G: Personnel Supervision + Coordination Process */}
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <img
                src={PUBLIC_IMAGES.aboutBriefing.src}
                alt={PUBLIC_IMAGES.aboutBriefing.alt}
                width={900}
                height={675}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
            <h2 className="pub-h3 mt-5 text-[#222222]">Personnel &amp; supervision</h2>
            <p className="mt-2 text-[15px] leading-[1.6] text-[#555555]">{profile.supervisionNote}</p>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <h2 className="pub-h2 text-[#222222]">Service coordination process</h2>
            <ol className="mt-5 space-y-3">
              {process.map((step, i) => (
                <li key={step} className="flex gap-4 rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] p-4">
                  <span className="text-[14px] font-semibold text-[#8B252B]">0{i + 1}</span>
                  <span className="text-[15px] leading-[1.55] text-[#222222]">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Section H: Service FAQs */}
      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container max-w-3xl">
          <h2 className="pub-h2 text-[#222222]">Frequently asked questions</h2>
          <div className="mt-5 space-y-2.5">
            {faqs.map((f) => (
              <details key={f.q} className="rounded-[4px] border border-[#DEDEDA] bg-white p-4">
                <summary className="cursor-pointer text-[15px] font-semibold text-[#222222]">{f.q}</summary>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#555555]">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Section I & J: Related Services + CTA */}
      <section className="pub-section border-t border-[#DEDEDA] bg-white">
        <div className="pub-container">
          <h2 className="pub-h2 text-[#222222]">Related security services</h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((rel) => (
              <Link
                key={rel.slug}
                to={`/services/${rel.slug}`}
                className="group flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white hover:border-[#8B252B]"
              >
                <img
                  src={rel.imageUrl}
                  alt={rel.imageAlt}
                  width={800}
                  height={500}
                  loading="lazy"
                  className="h-[190px] w-full object-cover object-top"
                />
                <div className="p-5">
                  <h3 className="pub-card-title group-hover:text-[#8B252B]">{rel.title}</h3>
                  <p className="mt-2 text-[14px] text-[#555555]">{rel.overview}</p>
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 sm:flex-row sm:items-center md:p-8">
            <div>
              <h2 className="pub-h3 text-[#222222]">Ready to discuss {title.toLowerCase()}?</h2>
              <p className="mt-1 text-[15px] text-[#555555]">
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

export function IndustriesPage() {
  const { slug } = useParams();
  const { data: websiteData } = usePublicWebsite();
  const cmsIndustries = websiteData?.sections?.industry || [];

  const industries =
    cmsIndustries.length > 0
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

  const industry = slug ? industries.find((i) => i.slug === slug) || findIndustryProfile(slug) : undefined;
  useDocumentSeo(
    slug
      ? industry
        ? `${industry.label} Security | RajForce`
        : "Industry Not Found | RajForce"
      : "Industries We Serve | RajForce Security Services",
    slug
      ? industry?.introduction
      : "Explore sector-specific physical security coverage across corporate offices, residential societies, healthcare, retail, warehouses, industrial plants and educational campuses.",
  );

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
                      <img
                        src={industry.imageUrl}
                        alt={industry.imageAlt}
                        width={960}
                        height={640}
                        className="aspect-[16/10] w-full object-cover object-top"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 lg:col-span-7">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">
                      {industry.label}
                    </p>
                    <h2 className="pub-h2 mt-1 text-[#222222]">{industry.heading}</h2>
                    <p className="mt-4 text-[16px] leading-[1.68] text-[#555555]">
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
                        Explore Recommended Service
                      </PublicButton>
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 sm:grid-cols-2 lg:grid-cols-4 lg:p-8">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#222222]">Common security requirements</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#555555]">
                      {industry.commonRequirements.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#8B252B]" aria-hidden="true" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#222222]">Supported service coverage</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#555555]">
                      {industry.serviceCoverage.map((c) => (
                        <li key={c} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#8B252B]" aria-hidden="true" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#222222]">Typical personnel deployed</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#555555]">
                      {industry.roles.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#8B252B]" aria-hidden="true" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#222222]">Practical benefits</h3>
                    <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#555555]">
                      {industry.benefits.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-[#287A45]" aria-hidden="true" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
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
          {industries.map((ind) => (
            <Link
              key={ind.slug}
              to={`/industries/${ind.slug}`}
              className="flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#8B252B]"
            >
              <img
                src={ind.imageUrl}
                alt={ind.imageAlt}
                width={800}
                height={500}
                loading="lazy"
                className="h-[190px] w-full object-cover object-top"
              />
              <div className="flex flex-1 flex-col p-6">
                <h2 className="pub-card-title text-[#222222]">{ind.label}</h2>
                <p className="mt-2 flex-1 text-[14px] leading-[1.6] text-[#555555]">
                  {ind.introduction.slice(0, 145)}...
                </p>
                <span className="mt-4 inline-flex items-center gap-1 text-[14px] font-semibold text-[#8B252B]">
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
  const displayPoints: string[] =
    Array.isArray(pageItem?.data?.points) && pageItem.data.points.length > 0 ? pageItem.data.points : points;

  return (
    <>
      <PublicPageHeader
        title={pageItem?.title || title}
        subtitle={pageItem?.summary || subtitle}
        breadcrumbs={[{ label: "Home", to: "/" }, { label: pageItem?.title || title }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-6 md:grid-cols-2">
          {displayPoints.map((p) => (
            <div key={p} className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
              <p className="text-[15px] leading-[1.62] text-[#222222]">{p}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function CareersPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    void api<{ jobs: any[] }>("/public/jobs")
      .then((d) => setJobs(d.jobs || []))
      .catch(() => setJobs([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <PublicPageHeader
        title="Careers at RajForce"
        subtitle="Explore current security guard, supervisor and operations opportunities."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Careers" }]}
      />
      <section className="pub-section border-b border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#222222]">Build a disciplined career in security operations</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
              RajForce recruits security guards, female security personnel, field supervisors and operations
              coordinators. Every selected candidate completes document verification, site orientation and shift
              safety induction before assignment.
            </p>
            <ul className="mt-4 space-y-2 text-[14px] text-[#555555]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
                <span>Clear shift rosters, verified attendance tracking and digital payslip access</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
                <span>Classroom induction and daily parade supervision</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
                <span>Growth pathways from site guard to field supervisor roles</span>
              </li>
            </ul>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-6">
            <img
              src={PUBLIC_IMAGES.professionalGuard.src}
              alt={PUBLIC_IMAGES.professionalGuard.alt}
              width={800}
              height={600}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-[4px] border border-[#DEDEDA] bg-white object-cover object-top"
            />
            <img
              src={PUBLIC_IMAGES.morningParade.src}
              alt={PUBLIC_IMAGES.morningParade.alt}
              width={800}
              height={600}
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
                <p className="text-[12px] font-semibold text-[#8B252B]">STEP {item.step}</p>
                <h3 className="mt-1 text-[15px] font-semibold text-[#222222]">{item.title}</h3>
                <p className="mt-1 text-[13px] leading-[1.5] text-[#555555]">{item.body}</p>
              </div>
            ))}
          </div>
          {loading && <p className="text-[15px] text-[#555555]">Loading open positions...</p>}
          {!loading && jobs.length === 0 && (
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-8">
              <h2 className="pub-h3 text-[#222222]">No published openings at this moment</h2>
              <p className="mt-2 text-[15px] text-[#555555]">
                Please check back soon or reach out via our Contact page for upcoming recruitment drives.
              </p>
              <PublicButton to="/contact" variant="secondary" className="mt-5">
                Contact Recruitment
              </PublicButton>
            </div>
          )}

          {jobs.map((job) => (
            <article key={job.id} className="rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="pub-h3 text-[#222222]">{job.title}</h2>
                <span className="text-[14px] font-medium text-[#666666]">
                  {[job.location, job.employment_type, job.vacancies ? `${job.vacancies} vacancies` : null].filter(Boolean).join(" · ")}
                </span>
              </div>
              {job.description && <p className="mt-3 text-[15px] leading-[1.6] text-[#555555]">{job.description}</p>}

              <form
                className="mt-6 grid gap-3 border-t border-[#DEDEDA] pt-5 md:grid-cols-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (submittingId) return;
                  setSubmittingId(job.id);
                  setMsg(null);
                  const formEl = e.currentTarget;
                  const fd = new FormData(formEl);
                  try {
                    await api(`/public/jobs/${job.id}/apply`, {
                      method: "POST",
                      json: {
                        applicantName: fd.get("applicantName"),
                        email: fd.get("email"),
                        phone: fd.get("phone"),
                      },
                    });
                    setMsg({ type: "success", text: `Application submitted for ${job.title}.` });
                    formEl.reset();
                  } catch (err: any) {
                    setMsg({ type: "error", text: err?.message || "Unable to submit application." });
                  } finally {
                    setSubmittingId(null);
                  }
                }}
              >
                <Input name="applicantName" label="Full name" placeholder="Your full name" required className="h-11 rounded-[4px] border-[#DEDEDA]" />
                <Input name="email" type="email" label="Email address" placeholder="name@example.com" required className="h-11 rounded-[4px] border-[#DEDEDA]" />
                <Input name="phone" label="Mobile number" placeholder="+91 98XXXXXXXX" required className="h-11 rounded-[4px] border-[#DEDEDA]" />
                <PublicButton type="submit" variant="primary" disabled={submittingId === job.id}>
                  {submittingId === job.id ? "Applying..." : "Apply now"}
                </PublicButton>
              </form>
            </article>
          ))}

          {msg && (
            <p role="status" className={`text-[15px] font-medium ${msg.type === "success" ? "text-[#287A45]" : "text-[#B42318]"}`}>
              {msg.text}
            </p>
          )}
        </div>
      </section>
    </>
  );
}

export function ContactPage() {
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  return (
    <>
      <PublicPageHeader
        title="Contact Us"
        subtitle="Reach RajForce sales, operations or recruitment teams."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Contact" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <h2 className="pub-h2 text-[#222222]">How can we help?</h2>
            <p className="mt-2 text-[15px] leading-[1.6] text-[#555555]">
              Submit your inquiry for security deployment proposals, site assessments, existing client support or
              recruitment coordination. Share your site city, preferred shift coverage and contact number.
            </p>
            <div className="mt-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-4">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">
                Before You Contact Us
              </p>
              <ul className="mt-2 space-y-1 text-[14px] text-[#555555]">
                <li>• Property type (office, society, warehouse, factory, hospital or campus)</li>
                <li>• Site city, locality and number of entry gates or posts</li>
                <li>• Preferred shift timings (daytime, night or 24x7 rotational coverage)</li>
              </ul>
            </div>
            <div className="mt-4 overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <img
                src={PUBLIC_IMAGES.clientMeeting.src}
                alt={PUBLIC_IMAGES.clientMeeting.alt}
                width={800}
                height={550}
                loading="lazy"
                className="aspect-[16/9] w-full object-cover object-top"
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <PublicButton to="/request-deployment" variant="secondary">
                Request a Quote
              </PublicButton>
              <PublicButton to="/login" variant="ghost">
                Portal Login →
              </PublicButton>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <form
              className="space-y-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 md:p-6"
              onSubmit={async (e) => {
                e.preventDefault();
                if (submitting) return;
                const formEl = e.currentTarget;
                const fd = new FormData(formEl);
                const name = String(fd.get("name") || "").trim();
                const email = String(fd.get("email") || "").trim();
                const phone = String(fd.get("phone") || "").trim();
                const organization = String(fd.get("organization") || "").trim();
                const enquiryType = String(fd.get("enquiryType") || "General Enquiry").trim();
                const siteLocation = String(fd.get("siteLocation") || "").trim();
                const rawMessage = String(fd.get("message") || "").trim();

                if (name.length < 2) {
                  setStatus({ type: "error", text: "Please enter your full name (at least 2 characters)." });
                  return;
                }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                  setStatus({ type: "error", text: "Please enter a valid email address." });
                  return;
                }
                if (phone.length < 8) {
                  setStatus({ type: "error", text: "Please enter a valid phone number (at least 8 digits)." });
                  return;
                }
                if (rawMessage.length < 10) {
                  setStatus({ type: "error", text: "Please enter your message or requirements (at least 10 characters)." });
                  return;
                }

                const metaLine = [
                  enquiryType ? `Enquiry Type: ${enquiryType}` : null,
                  siteLocation ? `Site Location: ${siteLocation}` : null,
                ]
                  .filter(Boolean)
                  .join(" | ");
                const message = metaLine ? `[${metaLine}]\n${rawMessage}` : rawMessage;

                setSubmitting(true);
                setStatus(null);
                try {
                  await api("/leads", {
                    method: "POST",
                    json: {
                      name,
                      email,
                      phone,
                      ...(organization.length >= 2 ? { organization } : {}),
                      message,
                      source: "contact",
                    },
                  });
                  setStatus({
                    type: "success",
                    text: "Thank you for contacting RajForce Security Services. Your enquiry has been received. Our team will review your requirements and contact you.",
                  });
                  formEl.reset();
                } catch (err: any) {
                  setStatus({ type: "error", text: err?.message || "Unable to send message right now. Your entered details have been preserved." });
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Input id="contact-name" name="name" label="Full name" placeholder="Your full name" required minLength={2} className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <Input id="contact-email" name="email" type="email" label="Work email" placeholder="name@company.com" required className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <Input id="contact-phone" name="phone" label="Phone number" placeholder="+91 98XXXXXXXX" required minLength={8} className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <Input id="contact-org" name="organization" label="Organization" placeholder="Company or society name" className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <NativeSelect
                  id="contact-type"
                  name="enquiryType"
                  label="Enquiry type"
                  defaultValue="General Enquiry"
                  className="h-11 rounded-[4px] border-[#DEDEDA] bg-white"
                >
                  <option value="General Enquiry">General Enquiry</option>
                  <option value="Corporate Office Security">Corporate Office Security</option>
                  <option value="Residential & Society Security">Residential &amp; Society Security</option>
                  <option value="Industrial & Factory Security">Industrial &amp; Factory Security</option>
                  <option value="Warehouse & Logistics Security">Warehouse &amp; Logistics Security</option>
                  <option value="Healthcare & Hospital Security">Healthcare &amp; Hospital Security</option>
                  <option value="CCTV & Site Monitoring">CCTV &amp; Site Monitoring</option>
                  <option value="Careers / Recruitment">Careers / Recruitment</option>
                </NativeSelect>
                <Input id="contact-location" name="siteLocation" label="Site city / location" placeholder="e.g. Noida, Gurugram, Pune" className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
              </div>
              <Textarea id="contact-message" name="message" label="Message" rows={4} placeholder="Share your security requirements, shift timings or questions" required minLength={10} className="rounded-[4px] border-[#DEDEDA] bg-white" />
              <PublicButton type="submit" variant="primary" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? "Sending..." : "Send message"}
              </PublicButton>
              {status && (
                <p role="status" className={`text-[14px] font-medium ${status.type === "success" ? "text-[#287A45]" : "text-[#B42318]"}`}>
                  {status.text}
                </p>
              )}
            </form>
          </div>
        </div>
      </section>
    </>
  );
}

function formatPublishedDate(raw?: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function insightSectionsToMarkdown(
  sections: Array<{ heading: string; body: string; bullets?: string[] }>,
): string {
  return sections
    .map((sec) => {
      const parts = [`## ${sec.heading}`, sec.body];
      if (sec.bullets && sec.bullets.length > 0) {
        parts.push(sec.bullets.map((b) => `- ${b}`).join("\n"));
      }
      return parts.join("\n\n");
    })
    .join("\n\n");
}

function BlogCardImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex h-[190px] w-full items-center justify-center border-b border-[#DEDEDA] bg-[#F5F4F0] text-[13px] font-medium text-[#666666]">
        RajForce Security Insights
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={800}
      height={500}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-[190px] w-full object-cover object-top"
    />
  );
}

export function BlogPage() {
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  useDocumentSeo(
    "Security Insights & Guides | RajForce Security Services",
    "Practical customer guides on selecting a security agency, planning residential and commercial guarding, supervisor roles and CCTV monitoring.",
  );

  useEffect(() => {
    void api<{ posts?: any[] }>("/public/posts")
      .then((d) => setPosts(d.posts || []))
      .catch((err: any) => setLoadError(err?.message || "Unable to load published articles."))
      .finally(() => setLoading(false));
  }, []);

  const cmsSlugs = new Set(posts.map((p) => p.slug));
  const mergedArticles = [
    ...posts.map((p, idx) => ({
      slug: p.slug,
      title: p.title,
      category: p.category || "Security Insights",
      readTime: p.readingTime || p.readTime || calculateReadingStats(p.body || p.excerpt || "").label,
      publishedAt: formatPublishedDate(p.publishedAt),
      featured: Boolean(p.featured),
      excerpt: stripMarkdownForExcerpt(p.excerpt || p.body || "", 170),
      imageUrl: resolveBlogImageUrl(p) || PUBLIC_INSIGHTS_CATALOG[idx % PUBLIC_INSIGHTS_CATALOG.length].imageUrl,
      imageAlt: p.imageAlt || p.title,
    })),
    ...PUBLIC_INSIGHTS_CATALOG.filter((a) => !cmsSlugs.has(a.slug)).map((a) => ({
      ...a,
      publishedAt: null as string | null,
      featured: false,
    })),
  ];

  const featuredArticle = mergedArticles.find((a) => a.featured) || (posts.length > 0 ? mergedArticles[0] : null);
  const categories = ["All", ...Array.from(new Set(mergedArticles.map((a) => a.category)))];
  const q = searchQuery.trim().toLowerCase();
  const visibleArticles = mergedArticles.filter((a) => {
    const matchesCat = selectedCategory === "All" || a.category === selectedCategory;
    const matchesQuery =
      !q ||
      a.title.toLowerCase().includes(q) ||
      a.excerpt.toLowerCase().includes(q) ||
      a.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  return (
    <>
      <PublicPageHeader
        title="Security Insights"
        subtitle="Customer education, deployment planning guides and workforce supervision standards."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Security Insights" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container space-y-8">
          {featuredArticle && selectedCategory === "All" && !q && (
            <article className="grid overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-5">
                <img
                  src={featuredArticle.imageUrl}
                  alt={featuredArticle.imageAlt}
                  width={960}
                  height={640}
                  className="h-full min-h-[220px] w-full object-cover object-top"
                />
              </div>
              <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">
                  <span>Featured · {featuredArticle.category}</span>
                  {featuredArticle.publishedAt && (
                    <span className="font-medium normal-case text-[#666666]">
                      · {featuredArticle.publishedAt}
                    </span>
                  )}
                  <span className="font-medium normal-case text-[#666666]">· {featuredArticle.readTime}</span>
                </div>
                <h2 className="pub-h2 mt-2 text-[#222222]">{featuredArticle.title}</h2>
                <p className="mt-3 text-[15px] leading-[1.65] text-[#555555]">{featuredArticle.excerpt}</p>
                <div className="mt-5">
                  <PublicButton to={`/blog/${featuredArticle.slug}`} variant="primary">
                    Read Featured Article
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </PublicButton>
                </div>
              </div>
            </article>
          )}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter articles by category">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[40px] rounded-[4px] border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    selectedCategory === cat
                      ? "border-[#8B252B] bg-[#8B252B] text-white"
                      : "border-[#DEDEDA] bg-[#F5F4F0] text-[#222222] hover:border-[#8B252B]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" aria-hidden="true" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search insights..."
                aria-label="Search security insights"
                className="h-10 rounded-[4px] border-[#DEDEDA] pl-9 text-[14px]"
              />
            </div>
          </div>

          {loadError && posts.length === 0 && (
            <p className="rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] px-4 py-3 text-[14px] text-[#555555]">
              Showing curated security guides. Live CMS updates are temporarily unavailable.
            </p>
          )}

          {loading ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-[340px] animate-pulse rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0]" />
              ))}
            </div>
          ) : visibleArticles.length === 0 ? (
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-8 text-center">
              <p className="text-[16px] font-semibold text-[#222222]">No matching articles found</p>
              <p className="mt-1 text-[14px] text-[#555555]">Try clearing your search or selecting another category.</p>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
              {visibleArticles.map((p) => (
                <article
                  key={p.slug}
                  className="flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#8B252B]"
                >
                  <BlogCardImage src={p.imageUrl} alt={p.imageAlt} />
                  <div className="flex flex-1 flex-col p-6">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">
                      <span>{p.category}</span>
                      <span className="text-[#888888]">·</span>
                      <span className="font-medium normal-case text-[#666666]">{p.readTime}</span>
                      {p.publishedAt && (
                        <>
                          <span className="text-[#888888]">·</span>
                          <span className="font-medium normal-case text-[#666666]">{p.publishedAt}</span>
                        </>
                      )}
                    </div>
                    <h2 className="pub-card-title mt-2 text-[#222222]">{p.title}</h2>
                    {p.excerpt && <p className="mt-2 flex-1 text-[14px] leading-[1.6] text-[#555555]">{p.excerpt}</p>}
                    <Link
                      className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#8B252B] hover:underline"
                      to={`/blog/${p.slug}`}
                    >
                      <span>Read article</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export function BlogPostPage() {
  const { slug } = useParams();
  const [post, setPost] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [coverFailed, setCoverFailed] = useState(false);
  const [tocOpenMobile, setTocOpenMobile] = useState(false);
  const [copied, setCopied] = useState(false);
  const fallbackArticle = findInsightArticle(slug);

  useEffect(() => {
    setCoverFailed(false);
    setTocOpenMobile(false);
    if (!slug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void api<{ post: any }>(`/public/posts/${slug}`)
      .then((d) => setPost(d.post))
      .catch(() => setPost(null))
      .finally(() => setLoading(false));
  }, [slug]);

  const title = post?.title || fallbackArticle?.title || slug?.replaceAll("-", " ") || "Article";
  const excerpt = post?.excerpt || fallbackArticle?.excerpt || "";
  const category = post?.category || fallbackArticle?.category || "Security Insights";
  const author = post?.author || null;
  const publishedDate = formatPublishedDate(post?.publishedAt);
  const markdownBody =
    post?.body || (fallbackArticle ? insightSectionsToMarkdown(fallbackArticle.sections) : "");
  const readStats = calculateReadingStats(markdownBody);
  const readingTimeLabel = post?.readingTime || post?.readTime || fallbackArticle?.readTime || readStats.label;
  const coverUrl = resolveBlogImageUrl(post) || fallbackArticle?.imageUrl || null;
  const coverAlt = post?.imageAlt || fallbackArticle?.imageAlt || title;
  const tocHeadings = extractTocHeadings(markdownBody);

  useDocumentSeo(
    post?.seoTitle || `${title} | RajForce Security Insights`,
    post?.metaDescription || excerpt || undefined,
  );

  const relatedArticles = PUBLIC_INSIGHTS_CATALOG.filter((a) => a.slug !== slug).slice(0, 3);

  const handleShare = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title, text: excerpt, url: shareUrl });
        return;
      }
      if (navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Ignore user-cancelled share sheet
    }
  };

  return (
    <>
      <section className="border-b border-[#DEDEDA] bg-[#F5F4F0] py-5 md:py-7">
        <div className="pub-container max-w-5xl">
          <nav aria-label="Breadcrumb" className="mb-4 text-[13px] text-[#666666]">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link to="/" className="hover:text-[#8B252B] hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link to="/blog" className="hover:text-[#8B252B] hover:underline">
                  Security Insights
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="truncate font-medium text-[#222222]" aria-current="page">
                {title}
              </li>
            </ol>
          </nav>

          <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">{category}</p>
          <h1 className="mt-2 max-w-4xl text-[28px] font-semibold leading-[1.18] text-[#222222] sm:text-[34px] md:text-[42px]">
            {title}
          </h1>
          {excerpt && (
            <p className="mt-4 max-w-3xl text-[16px] leading-[1.65] text-[#555555] sm:text-[18px]">
              {excerpt}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#DEDEDA] pt-4 text-[13px] text-[#555555]">
            <div className="flex flex-wrap items-center gap-4">
              {author && <span className="font-semibold text-[#222222]">{author}</span>}
              {publishedDate && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-[#8B252B]" aria-hidden="true" />
                  {publishedDate}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#8B252B]" aria-hidden="true" />
                {readingTimeLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[13px] font-medium text-[#222222] transition-colors hover:border-[#8B252B] hover:text-[#8B252B]"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copied ? "Link copied" : "Share"}</span>
            </button>
          </div>
        </div>
      </section>

      <section className="pub-section bg-white">
        <div className="pub-container max-w-5xl">
          {loading && !markdownBody ? (
            <div className="space-y-4">
              <div className="h-72 animate-pulse rounded-[6px] bg-[#F5F4F0]" />
              <div className="h-6 w-2/3 animate-pulse rounded bg-[#F5F4F0]" />
              <div className="h-4 w-full animate-pulse rounded bg-[#F5F4F0]" />
            </div>
          ) : (
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-8">
                {coverUrl && !coverFailed && (
                  <figure className="mb-8 overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0]">
                    <img
                      src={coverUrl}
                      alt={coverAlt}
                      width={1200}
                      height={675}
                      fetchPriority="high"
                      onError={() => setCoverFailed(true)}
                      className="aspect-[16/9] w-full object-cover object-top"
                    />
                    {post?.imageDisclosure && (
                      <figcaption className="border-t border-[#DEDEDA] bg-[#F5F4F0] px-4 py-2 text-[12px] text-[#666666]">
                        {post.imageDisclosure}
                      </figcaption>
                    )}
                  </figure>
                )}

                {tocHeadings.length >= 2 && (
                  <div className="mb-6 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] lg:hidden">
                    <button
                      type="button"
                      aria-expanded={tocOpenMobile}
                      onClick={() => setTocOpenMobile((v) => !v)}
                      className="flex min-h-[44px] w-full items-center justify-between px-4 py-3 text-left text-[14px] font-semibold text-[#222222]"
                    >
                      <span>In this article</span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${tocOpenMobile ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    {tocOpenMobile && (
                      <nav aria-label="Article table of contents" className="border-t border-[#DEDEDA] px-4 py-3">
                        <ul className="space-y-1.5 text-[14px]">
                          {tocHeadings.map((h) => (
                            <li key={h.id} className={h.level === 3 ? "pl-4" : ""}>
                              <a
                                href={`#${h.id}`}
                                onClick={() => setTocOpenMobile(false)}
                                className="block py-0.5 text-[#555555] hover:text-[#8B252B] hover:underline"
                              >
                                {h.text}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </nav>
                    )}
                  </div>
                )}

                {markdownBody ? (
                  <ArticleMarkdown content={markdownBody} />
                ) : (
                  <p className="text-[15px] text-[#555555]">Article not found.</p>
                )}

                <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
                  <div>
                    <p className="text-[16px] font-semibold text-[#222222]">
                      Need assistance planning site security?
                    </p>
                    <p className="mt-1 text-[14px] text-[#555555]">
                      Share your location and shift schedule for a structured assessment.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <PublicButton to={post?.primaryCtaTo || "/request-deployment"} variant="primary">
                      {post?.primaryCtaLabel || "Request a Quote"}
                    </PublicButton>
                    {fallbackArticle && (
                      <PublicButton to={`/services/${fallbackArticle.relatedServiceSlug}`} variant="secondary">
                        {fallbackArticle.relatedServiceLabel}
                      </PublicButton>
                    )}
                  </div>
                </div>

                <div className="mt-6">
                  <Link
                    to="/blog"
                    className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#8B252B] hover:underline"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Back to Security Insights</span>
                  </Link>
                </div>
              </div>

              <aside className="min-w-0 space-y-6 lg:col-span-4">
                {tocHeadings.length >= 2 && (
                  <div className="hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 lg:sticky lg:top-24 lg:block">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">
                      Table of Contents
                    </p>
                    <nav aria-label="Article table of contents" className="mt-3">
                      <ul className="space-y-2 text-[14px]">
                        {tocHeadings.map((h) => (
                          <li key={h.id} className={h.level === 3 ? "pl-3.5" : ""}>
                            <a
                              href={`#${h.id}`}
                              className="block leading-[1.45] text-[#555555] transition-colors hover:text-[#8B252B]"
                            >
                              {h.text}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </nav>
                  </div>
                )}

                <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-5">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">
                    Security Consultation
                  </p>
                  <h2 className="mt-1.5 text-[17px] font-semibold text-[#222222]">
                    Request a tailored site proposal
                  </h2>
                  <p className="mt-2 text-[14px] leading-[1.58] text-[#555555]">
                    Tell us about your facility gates, shift hours and supervision needs.
                  </p>
                  <PublicButton to="/request-deployment" variant="primary" className="mt-4 w-full">
                    Request a Quote
                  </PublicButton>
                </div>
              </aside>
            </div>
          )}

          {relatedArticles.length > 0 && (
            <div className="mt-10 border-t border-[#DEDEDA] pt-8">
              <h2 className="pub-h3 text-[#222222]">Related Security Insights</h2>
              <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {relatedArticles.map((rel) => (
                  <Link
                    key={rel.slug}
                    to={`/blog/${rel.slug}`}
                    className="flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors hover:border-[#8B252B]"
                  >
                    <BlogCardImage src={rel.imageUrl} alt={rel.imageAlt} />
                    <div className="flex flex-1 flex-col p-5">
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#8B252B]">
                        {rel.category} · {rel.readTime}
                      </p>
                      <h3 className="mt-1.5 text-[16px] font-semibold leading-[1.35] text-[#222222]">
                        {rel.title}
                      </h3>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const title = kind === "privacy" ? "Privacy Policy" : "Terms & Conditions";
  const [pageData, setPageData] = useState<any>(null);
  useEffect(() => {
    void api<{ page: any }>(`/public/pages/${kind}`)
      .then((d) => setPageData(d.page))
      .catch(() => setPageData(null));
  }, [kind]);

  return (
    <>
      <PublicPageHeader
        title={pageData?.title || title}
        subtitle={pageData?.summary || "Policies governing use of the RajForce platform and services."}
        breadcrumbs={[{ label: "Home", to: "/" }, { label: title }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container max-w-3xl space-y-4 text-[16px] leading-[1.65] text-[#555555]">
          {pageData?.body ? (
            <p className="whitespace-pre-wrap">{pageData.body}</p>
          ) : (
            <p>
              This policy document is pending authorized legal review and publication in Website CMS.
            </p>
          )}
        </div>
      </section>
    </>
  );
}

export function FaqPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const { data: websiteData } = usePublicWebsite();
  const cmsFaqs = (websiteData?.sections?.faq || []).map((f) => [f.title, f.summary || f.data?.body || ""] as const);
  const items =
    cmsFaqs.length > 0
      ? cmsFaqs
      : [
          [
            "Do you guarantee emergency response?",
            "Emergency alerts notify designated staff and supervisors immediately. Public emergency services are not auto-contacted unless explicitly integrated.",
          ],
          [
            "Can clients see salary details?",
            "No. Client portals expose non-sensitive operational workforce and attendance information only.",
          ],
          [
            "Is offline attendance accepted immediately?",
            "Offline queues sync when connectivity returns and remain unverified until server validation succeeds.",
          ],
        ];

  return (
    <>
      <PublicPageHeader
        title="Frequently Asked Questions"
        subtitle="Operational and commercial answers for prospective clients and applicants."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "FAQ" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container max-w-3xl">
          <div className="divide-y divide-[#DEDEDA] border-y border-[#DEDEDA]">
            {items.map(([q, a], idx) => {
              const isOpen = openIdx === idx;
              return (
                <div key={q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIdx(isOpen ? null : idx)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 py-4 text-left text-[16px] font-semibold text-[#222222] hover:text-[#8B252B]"
                  >
                    <span>{q}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#666666] transition-transform ${
                        isOpen ? "rotate-180 text-[#8B252B]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && <p className="pb-5 text-[15px] leading-[1.6] text-[#555555]">{a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
