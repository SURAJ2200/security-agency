import { PublicPhoto } from "@/components/ui/ResponsiveImage";
import { photoProps, photoSizes } from "@sentricore/shared";
import { PUBLIC_IMAGES, PublicButton, usePublicBranding, usePublicWebsite } from "@/components/public/PublicUI";
import { useSeoMeta } from "@/components/seo/SeoHead";
import { PUBLIC_INDUSTRY_CATALOG, recommendedServiceTitle, type IndustryProfile } from "@/data/publicIndustryCatalog";
import { PUBLIC_INSIGHTS_CATALOG } from "@/data/publicInsightsCatalog";
import { calculateReadingStats, resolveBlogImageUrl, stripMarkdownForExcerpt } from "@/lib/blog-utils";
import { getCanonicalSiteOrigin } from "@/lib/seo";
import {
  buildFaqPageSchema,
  buildOrganizationSchema,
  buildWebSiteSchema,
} from "@/lib/structured-data";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { usePublicLiveQuery } from "@/lib/public-live-query";
import { Link } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import { toast } from "@/components/ui/toast";

const FEATURED_SERVICES = [
  {
    slug: "corporate-office-security",
    title: "Corporate Office Security",
    description:
      "Front-desk reception personnel, access control, visitor management and lobby security for commercial workplaces.",
    image: PUBLIC_IMAGES.services.corporate,
    alt: "Modern corporate office building secured by commercial security operations",
  },
  {
    slug: "residential-security",
    title: "Residential Security",
    description:
      "Gate management, perimeter patrols and visitor verification for housing societies and gated communities.",
    image: PUBLIC_IMAGES.services.residential,
    alt: "Residential apartment complex with controlled entry and security supervision",
  },
  {
    slug: "industrial-factory-security",
    title: "Industrial & Factory Security",
    description:
      "Material movement checks, shift-change gate control and perimeter guarding for manufacturing facilities.",
    image: PUBLIC_IMAGES.services.industrial,
    alt: "Industrial warehouse and logistics facility secured at loading bays",
  },
  {
    slug: "hospital-security",
    title: "Healthcare & Hospital Security",
    description:
      "Sensitive, calm crowd coordination, emergency bay access control and 24-hour ward perimeter support.",
    image: PUBLIC_IMAGES.services.healthcare,
    alt: "Uniformed RajCommando security officer trained for patient and visitor assistance",
  },
  {
    slug: "warehouse-logistics-security",
    title: "Warehouse & Logistics Security",
    description:
      "Truck gate administration, loading-bay observation, seal verification and perimeter patrols for logistics hubs.",
    image: PUBLIC_IMAGES.services.warehouse,
    alt: "Uniformed RajCommando security guard inspecting gate logs at a logistics warehouse loading bay",
  },
  {
    slug: "cctv-monitoring",
    title: "CCTV & Site Monitoring",
    description:
      "Structured control-room observation, timestamped incident logging and escalation coordination with on-site guards.",
    image: PUBLIC_IMAGES.services.monitoring,
    alt: "Trained RajCommando operator monitoring CCTV surveillance screens in a security control room",
  },
];

const DEFAULT_FAQS = [
  {
    q: "How do I request security personnel for my site?",
    a: "Use our Request a Quote form or submit your site requirements directly. Our operations team reviews your location, shift schedule and staffing needs before conducting a site assessment.",
  },
  {
    q: "Do you provide both security guards and site supervisors?",
    a: "Yes. Deployments can include trained security guards, female security personnel where required, and dedicated field supervisors who conduct site inspections and coordinate replacements.",
  },
  {
    q: "How does RajCommando handle attendance and shift coverage?",
    a: "Assigned personnel mark shift attendance through verified check-in workflows, while supervisors and clients can monitor coverage status and incident reports through their portals.",
  },
  {
    q: "How can job seekers apply for security positions?",
    a: "Visit our Careers page to view current openings and submit an application. All candidates undergo screening and verification before onboarding and site assignment.",
  },
];

export function HomePage() {
  const { data: blocksData } =
    usePublicLiveQuery<{ blocks: Record<string, any> }>("/cms/blocks");
  const { data: postsData } =
    usePublicLiveQuery<{ posts?: any[] }>("/public/posts");
  const cms = blocksData?.blocks || {};
  const cmsPosts = postsData?.posts || [];
  const { data: websiteData } = usePublicWebsite();
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const [selectedIndustry, setSelectedIndustry] = useState(PUBLIC_INDUSTRY_CATALOG[0].id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [submitting, setSubmitting] = useState(false);
  const [quoteStatus, setQuoteStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const sections = websiteData?.sections || {};
  const heroItem = (sections.homepage || []).find((i) => i.slug === "hero");
  const heroSrc = heroItem?.data?.imageUrl || PUBLIC_IMAGES.heroSecurity.src;
  const aboutItem = (sections.homepage || []).find((i) => i.slug === "about");
  const seoItem = (sections.seo || []).find((i) => i.slug === "default-seo");

  const dynamicServices = (sections.service || [])
    .filter((s) => s.data?.featured !== false)
    .slice(0, 6)
    .map((s) => ({
      slug: s.slug,
      title: s.title,
      description: s.summary || "",
      image: s.data?.imageUrl || PUBLIC_IMAGES.services.corporate,
      alt: s.data?.imageAlt || s.title,
    }));
  const displayServices = dynamicServices.length > 0 ? dynamicServices : FEATURED_SERVICES;

  const dynamicIndustries: IndustryProfile[] = (sections.industry || []).map((ind) => {
    const base =
      PUBLIC_INDUSTRY_CATALOG.find(
        (p) => p.id === ind.slug || p.slug === ind.slug || p.label.toLowerCase() === ind.title.toLowerCase(),
      ) || PUBLIC_INDUSTRY_CATALOG[0];
    return {
      ...base,
      id: ind.slug,
      slug: ind.slug,
      label: ind.title,
      heading: (ind.data?.heading as string) || base.heading || ind.title,
      introduction: ind.summary || base.introduction,
      imageUrl: (ind.data?.imageUrl as string) || base.imageUrl,
      imageAlt: (ind.data?.imageAlt as string) || base.imageAlt,
      roles: Array.isArray(ind.data?.roles) && ind.data.roles.length > 0 ? (ind.data.roles as string[]) : base.roles,
      serviceSlug: String(ind.data?.recommendedServiceSlug || base.serviceSlug),
    };
  });
  const displayIndustries = dynamicIndustries.length > 0 ? dynamicIndustries : PUBLIC_INDUSTRY_CATALOG;

  const homeInsights =
    cmsPosts.length > 0
      ? cmsPosts.slice(0, 3).map((p, idx) => ({
          slug: p.slug,
          title: p.title?.trim() || p.slug.replaceAll("-", " "),
          category: p.category || "Security Insights",
          readTime: p.readingTime || p.readTime || calculateReadingStats(p.body || "").label,
          excerpt: stripMarkdownForExcerpt(p.excerpt || p.body || "", 150),
          imageUrl: resolveBlogImageUrl(p) || PUBLIC_INSIGHTS_CATALOG[idx % PUBLIC_INSIGHTS_CATALOG.length].imageUrl,
          imageAlt: p.imageAlt || p.title,
        }))
      : PUBLIC_INSIGHTS_CATALOG.slice(0, 3);

  const cmsStats = (sections.statistic || []).map((s) => ({
    label: s.title,
    value: s.summary || s.data?.value || "",
  }));
  const stats: Array<{ label: string; value: string | number }> =
    cmsStats.length > 0 ? cmsStats : cms["home.stats"]?.items || [];

  const cmsFaqs = (sections.faq || []).map((f) => ({ q: f.title, a: f.summary || f.data?.body || "" }));
  const faqs: Array<{ q: string; a: string }> =
    cmsFaqs.length > 0
      ? cmsFaqs
      : Array.isArray(cms["home.faqs"]?.items) && cms["home.faqs"].items.length > 0
        ? cms["home.faqs"].items
        : DEFAULT_FAQS;

  const activeIndustry = displayIndustries.find((i) => i.id === selectedIndustry) || displayIndustries[0];
  const origin = getCanonicalSiteOrigin();
  const city = branding?.city?.trim();
  const homeTitle =
    seoItem?.title ||
    (city
      ? `RajCommando Security Services in ${city} — Trained Security Guards & Facility Protection`
      : "RajCommando Security Services — Professional Security Guard & Workforce Operations");
  const homeDescription =
    seoItem?.summary ||
    `Professional security agency${city ? ` in ${city}` : ""} providing trained security guards, corporate security services, industrial security, residential security, event security, and CCTV monitoring.`;

  useSeoMeta({
    title: homeTitle,
    description: homeDescription,
    path: "/",
    imageUrl: heroSrc,
    imageAlt: heroItem?.data?.imageAlt || PUBLIC_IMAGES.heroSecurity.alt,
    structuredData: [
      buildOrganizationSchema(branding, origin),
      buildWebSiteSchema(branding, origin),
      buildFaqPageSchema(faqs),
    ],
  });

  return (
    <div>
      {/* Section A: Hero */}
      <section className="relative flex min-h-[340px] items-center overflow-hidden border-b border-[#DEDEDA] bg-[#1E242B] py-10 md:min-h-[440px] md:py-12 lg:min-h-[480px] lg:py-14">
        <PublicPhoto
          src={heroSrc}
          alt={heroItem?.data?.imageAlt || PUBLIC_IMAGES.heroSecurity.alt}
          width={1600}
          height={900}
          {...photoProps(heroSrc, photoSizes.hero)}
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="absolute inset-0 h-full w-full object-cover object-[60%_20%] bg-[#1E242B] lg:object-[50%_20%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(18, 22, 28, 0.84) 0%, rgba(18, 22, 28, 0.68) 58%, rgba(18, 22, 28, 0.45) 100%)",
          }}
        />
        <div className="pub-container relative z-10 w-full">
          <div className="max-w-2xl text-left">
            <h1 className="pub-hero-title text-white">
              {heroItem?.title || cms["home.hero"]?.headline || "Protecting people. Securing businesses."}
            </h1>
            <p className="mt-4 max-w-xl text-[16px] leading-[1.65] text-white/95 sm:text-[17px]">
              {heroItem?.summary ||
                cms["home.hero"]?.support ||
                "RajCommando provides trained security guards, active field supervision and clear attendance tracking for commercial, residential and industrial sites."}
            </p>
            <div className="mt-6 flex flex-nowrap items-center gap-2 sm:mt-7 sm:gap-3">
              <PublicButton
                to={heroItem?.data?.primaryCtaTo || "/request-deployment"}
                variant="primary"
                className="h-12 min-w-0 flex-1 whitespace-nowrap px-2.5 text-[13px] sm:flex-none sm:px-6 sm:text-[15px]"
              >
                {heroItem?.data?.primaryCtaLabel || cms["home.hero"]?.primaryCta || "Request a Quote"}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </PublicButton>
              <Link
                to={heroItem?.data?.secondaryCtaTo || "/services"}
                className="inline-flex h-12 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-[4px] border border-white/85 bg-transparent px-2.5 text-center text-[13px] font-semibold leading-[1.4] text-white transition-colors duration-150 hover:bg-white/15 sm:flex-none sm:px-6 sm:text-[15px]"
              >
                {heroItem?.data?.secondaryCtaLabel || cms["home.hero"]?.secondaryCta || "Explore Our Services"}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Section B: Trust & Credibility */}
      <section className="border-b border-[#DEDEDA] bg-[#F5F4F0] py-6 md:py-8">
        <div className="pub-container">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "Trained Security Personnel",
                body: "Structured candidate screening, verification and site-specific induction before deployment.",
              },
              {
                title: "Dedicated Field Supervision",
                body: "Supervisors conduct regular site inspections, shift handovers and replacement coordination.",
              },
              {
                title: "Operational Accountability",
                body: "Verified shift attendance, digital duty rosters and documented incident escalation.",
              },
              {
                title: "Client Portal Visibility",
                body: "Authorized clients review active deployments, attendance summaries and service requests.",
              },
            ].map((item) => (
              <div key={item.title} className="border-l-2 border-[#86242A] pl-4">
                <h2 className="text-[16px] font-semibold text-[#171717]">{item.title}</h2>
                <p className="mt-1.5 text-[14px] leading-[1.55] text-[#404040]">{item.body}</p>
              </div>
            ))}
          </div>

          {stats.length > 0 && (
            <div className="mt-8 grid gap-6 border-t border-[#DEDEDA] pt-8 sm:grid-cols-2 lg:grid-cols-4">
              {stats.map((s) => (
                <div key={s.label}>
                  <p className="text-[28px] font-semibold text-[#171717]">{s.value}</p>
                  <p className="text-[14px] text-[#595959]">{s.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section C: Security Services */}
      <section className="pub-section bg-white">
        <div className="pub-container">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="pub-h2 text-[#171717]">Security services</h2>
              <p className="mt-2 max-w-2xl text-[16px] text-[#404040]">
                Practical physical security and facility support tailored to your property type and operating hours.
              </p>
            </div>
            <PublicButton to="/services" variant="secondary">
              View all services
            </PublicButton>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
            {displayServices.map((service) => (
              <article
                key={service.slug}
                className="flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#86242A]"
              >
                <ResponsiveImage
                  src={service.image}
                  alt={service.alt}
                  width={800}
                  height={500}
                  fit="cover"
                  position="50% 20%"
                  aspectRatio="16/10"
                  frameClassName="w-full border-b border-[#DEDEDA] bg-[#F5F4F0]"
                />
                <div className="flex flex-1 flex-col p-6">
                  <h3 className="pub-card-title">{service.title}</h3>
                  <p className="mt-2 flex-1 text-[15px] leading-[1.6] text-[#404040]">{service.description}</p>
                  <Link
                    to={`/services/${service.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#86242A] hover:text-[#6D1D22]"
                  >
                    <span className="min-w-0 wrap-anywhere">{service.title} details</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section D: Interactive Industry Explorer */}
      <section className="pub-section border-y border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[13px] font-semibold uppercase tracking-wide text-[#86242A]">
                Sector Coverage
              </p>
              <h2 className="pub-h2 mt-1 text-[#171717]">Industries we serve</h2>
              <p className="mt-2 text-[16px] text-[#404040]">
                Select your property sector to review common security requirements, supported guard coverage, deployed roles and practical benefits.
              </p>
            </div>
            <PublicButton to="/industries" variant="secondary">
              All industries
            </PublicButton>
          </div>

          <div
            role="tablist"
            aria-label="Industries served"
            className="mt-6 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          >
            {displayIndustries.map((ind, idx) => {
              const selected = ind.id === activeIndustry.id;
              return (
                <button
                  key={ind.id}
                  id={`industry-tab-${ind.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`industry-panel-${ind.id}`}
                  onClick={() => setSelectedIndustry(ind.id)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") {
                      e.preventDefault();
                      setSelectedIndustry(displayIndustries[(idx + 1) % displayIndustries.length].id);
                    } else if (e.key === "ArrowLeft") {
                      e.preventDefault();
                      setSelectedIndustry(
                        displayIndustries[(idx - 1 + displayIndustries.length) % displayIndustries.length].id,
                      );
                    }
                  }}
                  className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-[4px] border px-4 py-2 text-[14px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#86242A] ${
                    selected
                      ? "border-[#86242A] bg-[#86242A] text-white"
                      : "border-[#DEDEDA] bg-white text-[#171717] hover:border-[#86242A] hover:text-[#86242A]"
                  }`}
                >
                  {ind.label}
                </button>
              );
            })}
          </div>

          <div
            id={`industry-panel-${activeIndustry.id}`}
            role="tabpanel"
            aria-labelledby={`industry-tab-${activeIndustry.id}`}
            className="mt-6 overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white p-5 sm:p-6 md:p-8"
          >
            <div className="grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
              <div className="min-w-0 lg:col-span-5">
                <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
                  <PublicPhoto
                    src={activeIndustry.imageUrl}
                    alt={activeIndustry.imageAlt}
                    width={960}
                    height={640}
                    {...photoProps(activeIndustry.imageUrl, photoSizes.panel)}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[16/10] w-full object-cover object-top"
                  />
                </div>
              </div>
              <div className="min-w-0 lg:col-span-7">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                  {activeIndustry.label}
                </p>
                <h3 className="pub-h3 mt-1 text-[#171717]">{activeIndustry.heading}</h3>
                <p className="mt-3 text-[15px] leading-[1.68] text-[#404040] sm:text-[16px]">
                  {activeIndustry.introduction}
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <PublicButton
                    to={`/request-deployment?industry=${encodeURIComponent(activeIndustry.requestIndustry)}`}
                    variant="primary"
                  >
                    Request a Quote for {activeIndustry.label}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </PublicButton>
                  <PublicButton to={`/services/${activeIndustry.serviceSlug}`} variant="secondary">
                    {recommendedServiceTitle(activeIndustry)}
                  </PublicButton>
                  <Link
                    to={`/industries/${activeIndustry.slug}`}
                    className="inline-flex min-h-[44px] min-w-0 items-center wrap-anywhere px-2 text-[14px] font-semibold text-[#86242A] hover:underline"
                  >
                    Security for {activeIndustry.label} →
                  </Link>
                </div>
              </div>
            </div>

            <div className="mt-8 grid gap-6 border-t border-[#DEDEDA] pt-6 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <h4 className="text-[14px] font-semibold text-[#171717]">Common security requirements</h4>
                <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                  {activeIndustry.commonRequirements.map((req) => (
                    <li key={req} className="flex items-start gap-2">
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                      <span>{req}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-[14px] font-semibold text-[#171717]">Supported service coverage</h4>
                <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                  {activeIndustry.serviceCoverage.map((cov) => (
                    <li key={cov} className="flex items-start gap-2">
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                      <span>{cov}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-[14px] font-semibold text-[#171717]">Typical personnel deployed</h4>
                <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                  {activeIndustry.roles.map((role) => (
                    <li key={role} className="flex items-start gap-2">
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#86242A]" aria-hidden="true" />
                      <span>{role}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-[14px] font-semibold text-[#171717]">Practical benefits &amp; services</h4>
                <ul className="mt-3 space-y-2 text-[14px] leading-[1.55] text-[#404040]">
                  {activeIndustry.benefits.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[#287A45]" aria-hidden="true" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap gap-2">
                  {activeIndustry.recommendedServices.map((svc) => (
                    <Link
                      key={svc.slug}
                      to={`/services/${svc.slug}`}
                      className="inline-flex items-center rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] px-2.5 py-1 text-[12px] font-semibold text-[#171717] hover:border-[#86242A] hover:text-[#86242A]"
                    >
                      {svc.title}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section E: About RajCommando */}
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <PublicPhoto
                src={aboutItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src}
                alt={aboutItem?.data?.imageAlt || PUBLIC_IMAGES.aboutBriefing.alt}
                width={1000}
                height={700}
                {...photoProps(aboutItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src, photoSizes.panel)}
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <h2 className="pub-h2 text-[#171717]">{aboutItem?.title || "Built for operational accountability"}</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#404040]">
              {aboutItem?.summary ||
                cms["company.about"]?.body ||
                "RajCommando Security Services combines disciplined on-site personnel with structured supervision and transparent reporting. Every deployment is backed by documented rosters, attendance verification and responsive client support."}
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {(Array.isArray(aboutItem?.data?.highlights) && aboutItem.data.highlights.length > 0
                ? (aboutItem.data.highlights as string[])
                : [
                    "Verified background & onboarding records",
                    "Structured shift & patrol oversight",
                    "Clear client & supervisor communication",
                    "Dedicated service replacement coordination",
                  ]
              ).map((pt) => (
                <div key={pt} className="flex items-start gap-2 text-[15px] text-[#171717]">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-[#287A45]" aria-hidden="true" />
                  <span>{pt}</span>
                </div>
              ))}
            </div>
              <div className="mt-8 flex flex-wrap gap-3">
                <PublicButton to="/about" variant="secondary">
                  About RajCommando
                </PublicButton>
                <PublicButton to="/why-choose-us" variant="ghost">
                  Why Choose Us →
                </PublicButton>
              </div>
          </div>
        </div>
      </section>

      {/* Section F & G: Why Choose RajCommando + How Engagement Works */}
      <section className="pub-section border-y border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid gap-12 lg:grid-cols-2">
          <div>
            <h2 className="pub-h2 text-[#171717]">Why organizations choose RajCommando</h2>
            <div className="mt-6 divide-y divide-[#DEDEDA] border-t border-[#DEDEDA]">
              {[
                {
                  title: "Consistent staffing standards",
                  body: "Personnel are screened, inducted and matched to site-specific duty instructions before assignment.",
                },
                {
                  title: "Supervisor-led field quality",
                  body: "Field supervisors verify shift readiness, conduct inspections and handle urgent leave replacements.",
                },
                {
                  title: "Transparent client reporting",
                  body: "Clients receive clear visibility into attendance compliance, active incidents and service requests.",
                },
              ].map((row) => (
                <div key={row.title} className="py-4">
                  <h3 className="text-[18px] font-semibold text-[#171717]">{row.title}</h3>
                  <p className="mt-1 text-[15px] text-[#404040]">{row.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="pub-h2 text-[#171717]">How engagement works</h2>
            <ol className="mt-6 space-y-4">
              {[
                {
                  step: "01",
                  title: "Discuss requirements",
                  body: "Share your property type, operating hours and security objectives via our enquiry form.",
                },
                {
                  step: "02",
                  title: "Assess service needs",
                  body: "Our team reviews entry points, shift coverage and staffing requirements with you.",
                },
                {
                  step: "03",
                  title: "Prepare a tailored proposal",
                  body: "Receive a clear manpower and service quotation aligned to your site schedule.",
                },
                {
                  step: "04",
                  title: "Coordinate service delivery",
                  body: "Trained personnel and supervisors deploy with ongoing attendance and reporting oversight.",
                },
              ].map((item) => (
                <li
                  key={item.step}
                  className="flex gap-4 rounded-[4px] border border-[#DEDEDA] bg-white p-4"
                >
                  <span className="text-[15px] font-semibold text-[#86242A]">{item.step}</span>
                  <div>
                    <h3 className="text-[17px] font-semibold text-[#171717]">{item.title}</h3>
                    <p className="mt-1 text-[14px] text-[#404040]">{item.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Section G2: Training & Workforce Readiness */}
      <section className="pub-section border-b border-[#DEDEDA] bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-[#86242A]">
              Training &amp; Workforce Readiness
            </p>
            <h2 className="pub-h2 mt-2 text-[#171717]">
              Prepared through structured training and daily parade discipline
            </h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#404040]">
              Before deployment, personnel receive classroom orientation on visitor etiquette, post instructions,
              emergency escalation and workplace safety awareness. Daily shift parades reinforce uniform standards,
              alertness and clear communication across every site.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <PublicButton to="/training-recruitment" variant="secondary">
                Training &amp; Recruitment
              </PublicButton>
            </div>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-6">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <PublicPhoto
                src={PUBLIC_IMAGES.training.src}
                alt={PUBLIC_IMAGES.training.alt}
                width={800}
                height={600}
                {...photoProps(PUBLIC_IMAGES.training.src, photoSizes.pair)}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <PublicPhoto
                src={PUBLIC_IMAGES.morningParade.src}
                alt={PUBLIC_IMAGES.morningParade.alt}
                width={800}
                height={600}
                {...photoProps(PUBLIC_IMAGES.morningParade.src, photoSizes.pair)}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section G3: Management & Client Coordination */}
      <section className="pub-section border-b border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-6">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-white">
              <PublicPhoto
                src={PUBLIC_IMAGES.managementMeeting.src}
                alt={PUBLIC_IMAGES.managementMeeting.alt}
                width={800}
                height={600}
                {...photoProps(PUBLIC_IMAGES.managementMeeting.src, photoSizes.pair)}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-white">
              <PublicPhoto
                src={PUBLIC_IMAGES.clientMeeting.src}
                alt={PUBLIC_IMAGES.clientMeeting.alt}
                width={800}
                height={600}
                {...photoProps(PUBLIC_IMAGES.clientMeeting.src, photoSizes.pair)}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
          </div>
          <div className="min-w-0 lg:col-span-6">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-[#86242A]">
              Operations &amp; Client Coordination
            </p>
            <h2 className="pub-h2 mt-2 text-[#171717]">
              Direct management oversight and transparent client communication
            </h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#404040]">
              Our operations team reviews site requirements, shift rosters and supervisor inspection feedback with client
              representatives on an ongoing basis. Clear points of contact ensure staffing adjustments and service
              requests are coordinated promptly.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <PublicButton to="/request-deployment" variant="primary">
                Schedule a Consultation
              </PublicButton>
            </div>
          </div>
        </div>
      </section>

      {/* Section G4: Security Insights & Customer Education */}
      <section className="pub-section border-b border-[#DEDEDA] bg-white">
        <div className="pub-container">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold uppercase tracking-wide text-[#86242A]">
                Security Knowledge
              </p>
              <h2 className="pub-h2 mt-1 text-[#171717]">Security insights &amp; planning guides</h2>
              <p className="mt-2 max-w-2xl text-[16px] text-[#404040]">
                Practical guidance to help property managers, housing societies and businesses plan effective guarding and supervision.
              </p>
            </div>
            <PublicButton to="/blog" variant="secondary">
              View all articles
            </PublicButton>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
            {homeInsights.map((article) => (
              <article
                key={article.slug}
                className="flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#86242A]"
              >
                <PublicPhoto
                  src={article.imageUrl}
                  alt={article.imageAlt}
                  width={800}
                  height={500}
                  {...photoProps(article.imageUrl, photoSizes.card)}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[16/10] h-auto w-full object-cover object-[50%_20%]"
                />
                <div className="flex flex-1 flex-col p-6">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                    <span>{article.category}</span>
                    <span className="text-[#595959]">·</span>
                    <span className="font-medium normal-case text-[#595959]">{article.readTime}</span>
                  </div>
                  <h3 className="pub-card-title mt-2 text-[#171717] wrap-anywhere">{article.title}</h3>
                  <p className="mt-2 flex-1 text-[14px] leading-[1.6] text-[#404040]">{article.excerpt}</p>
                  <Link
                    to={`/blog/${article.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#86242A] hover:text-[#6D1D22]"
                  >
                    <span className="min-w-0 wrap-anywhere">Read {article.title}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section H: Careers */}
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-6 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 md:grid-cols-12 md:p-8">
          <div className="min-w-0 md:col-span-4">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-white">
              <PublicPhoto
                src={PUBLIC_IMAGES.professionalGuard.src}
                alt={PUBLIC_IMAGES.professionalGuard.alt}
                width={800}
                height={600}
                {...photoProps(PUBLIC_IMAGES.professionalGuard.src, photoSizes.card)}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
          </div>
          <div className="min-w-0 md:col-span-8">
            <h2 className="pub-h2 text-[#171717]">Careers at RajCommando</h2>
            <p className="mt-2 text-[16px] text-[#404040]">
              We hire disciplined security guards, supervisors and operations coordinators with clear onboarding,
              digital attendance and structured payroll support.
            </p>
            <PublicButton to="/careers" variant="primary" className="mt-5">
              View open positions
            </PublicButton>
          </div>
        </div>
      </section>

      {/* Section I: Frequently Asked Questions */}
      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container max-w-3xl">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="pub-h2 text-[#171717]">Frequently asked questions</h2>
            <Link to="/faq" className="text-[14px] font-semibold text-[#86242A] hover:underline">
              View all FAQs →
            </Link>
          </div>
          <div className="mt-6 divide-y divide-[#DEDEDA] border-y border-[#DEDEDA] bg-white">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${idx}`}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-[16px] font-semibold text-[#171717] hover:text-[#86242A]"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#595959] transition-transform duration-150 ${
                        isOpen ? "rotate-180 text-[#86242A]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div id={`faq-panel-${idx}`} className="px-5 pb-5 text-[15px] leading-[1.6] text-[#404040]">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section J: Contact & Enquiry */}
      <section className="pub-section border-t border-[#DEDEDA] bg-white">
        <div className="pub-container grid gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <h2 className="pub-h2 text-[#171717]">Request a tailored security proposal</h2>
            <p className="mt-3 text-[16px] leading-[1.62] text-[#404040]">
              Share your site location, property type, and shift staffing needs. Our sales and operations team will
              review your requirements, arrange a site assessment, and prepare a tailored quotation.
            </p>
            {(branding?.phone || branding?.email || branding?.address || (branding?.serviceAreas && branding.serviceAreas.length > 0)) && (
              <address className="mt-5 not-italic space-y-1 text-[14px] text-[#404040]">
                <p className="font-semibold text-[#171717]">{branding?.legalName || branding?.name || "RajCommando Security Services"}</p>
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
                {branding?.serviceAreas && branding.serviceAreas.length > 0 && (
                  <p>Service Areas: {branding.serviceAreas.join(", ")}</p>
                )}
              </address>
            )}
            <div className="mt-6 space-y-2 text-[15px] text-[#404040]">
              <p>
                Need a full multi-site deployment specification?{" "}
                <Link to="/request-deployment" className="font-semibold text-[#86242A] hover:underline">
                  Use our detailed deployment request form →
                </Link>
              </p>
              <p>
                Prefer a general enquiry?{" "}
                <Link to="/contact" className="font-semibold text-[#86242A] hover:underline">
                  Visit our Contact page →
                </Link>
              </p>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <form
              className="space-y-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 md:p-8"
              onSubmit={async (e) => {
                e.preventDefault();
                if (submitting) return;
                setSubmitting(true);
                setQuoteStatus(null);
                const formEl = e.currentTarget;
                const fd = new FormData(formEl);
                try {
                  await api("/leads", {
                    method: "POST",
                    json: {
                      name: fd.get("name"),
                      email: fd.get("email"),
                      phone: fd.get("phone"),
                      organization: fd.get("organization"),
                      message: fd.get("message"),
                      source: "quotation",
                    },
                  });
                  setQuoteStatus({
                    type: "success",
                    message: "Thank you. Your enquiry has been recorded and our sales team has been notified.",
                  });
                  formEl.reset();
                } catch (err: any) {
                  const message = err?.message || "Unable to submit enquiry right now. Please try again.";
                  setQuoteStatus({ type: "error", message });
                  toast.error("Unable to submit quotation", message);
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="home-quote-name"
                  name="name"
                  label="Full name"
                  required
                  placeholder="Your full name"
                  className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#171717]"
                />
                <Input
                  id="home-quote-email"
                  name="email"
                  type="email"
                  label="Work email"
                  required
                  placeholder="name@company.com"
                  className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#171717]"
                />
                <Input
                  id="home-quote-phone"
                  name="phone"
                  label="Phone number"
                  required
                  placeholder="+91 98XXXXXXXX"
                  className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#171717]"
                />
                <Input
                  id="home-quote-org"
                  name="organization"
                  label="Organization"
                  placeholder="Company or society name"
                  className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#171717]"
                />
              </div>

              <Textarea
                id="home-quote-msg"
                name="message"
                label="Security requirements"
                required
                rows={4}
                placeholder="City, property type, number of shifts or guards required"
                className="rounded-[4px] border-[#DEDEDA] bg-white text-[#171717]"
              />

              <PublicButton type="submit" variant="primary" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? "Submitting..." : "Submit quotation request"}
              </PublicButton>

              <p className="text-[12px] text-[#595959]">
                By submitting this form, you acknowledge our{" "}
                <Link to="/privacy" className="underline hover:text-[#86242A]">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link to="/terms" className="underline hover:text-[#86242A]">
                  Terms &amp; Conditions
                </Link>
                .
              </p>

              {quoteStatus?.type === "success" && (
                <p role="status" className="text-[14px] font-medium text-[#287A45]">
                  {quoteStatus.message}
                </p>
              )}
              {quoteStatus?.type === "error" && (
                <p role="alert" className="text-[14px] font-medium text-[#B42318]">
                  {quoteStatus.message}
                </p>
              )}
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
