import { PUBLIC_IMAGES, PublicButton, useDocumentSeo, usePublicWebsite } from "@/components/public/PublicUI";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";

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
    alt: "Uniformed RajForce security officer trained for patient and visitor assistance",
  },
  {
    slug: "warehouse-logistics-security",
    title: "Warehouse & Logistics Security",
    description:
      "Truck gate administration, loading-bay observation, seal verification and perimeter patrols for logistics hubs.",
    image: PUBLIC_IMAGES.services.warehouse,
    alt: "Uniformed RajForce security guard inspecting gate logs at a logistics warehouse loading bay",
  },
  {
    slug: "cctv-monitoring",
    title: "CCTV & Site Monitoring",
    description:
      "Structured control-room observation, timestamped incident logging and escalation coordination with on-site guards.",
    image: PUBLIC_IMAGES.services.monitoring,
    alt: "Trained RajForce operator monitoring CCTV surveillance screens in a security control room",
  },
];

const INDUSTRY_PROFILES = [
  {
    id: "corporate",
    label: "Corporate Offices",
    summary:
      "Professional lobby presence, contractor badge checks, after-hours floor sweeps and executive visitor handling.",
    roles: ["Front-desk security officers", "Access control specialists", "Site security supervisors"],
    serviceSlug: "corporate-office-security",
  },
  {
    id: "residential",
    label: "Residential Properties",
    summary:
      "Disciplined gate control, delivery verification, resident assistance and scheduled night perimeter rounds.",
    roles: ["Main gate security guards", "Patrol officers", "Female security personnel"],
    serviceSlug: "residential-security",
  },
  {
    id: "healthcare",
    label: "Healthcare",
    summary:
      "De-escalation trained officers for emergency departments, visitor hour enforcement and pharmacy access protection.",
    roles: ["Hospital security officers", "Emergency bay coordinators", "Shift supervisors"],
    serviceSlug: "hospital-security",
  },
  {
    id: "retail",
    label: "Retail",
    summary:
      "Visible storefront deterrence, back-of-house inventory checks and coordinated emergency evacuation support.",
    roles: ["Floor security officers", "Receiving dock guards", "Mall patrol supervisors"],
    serviceSlug: "retail-shopping-mall-security",
  },
  {
    id: "warehouses",
    label: "Warehouses",
    summary:
      "Vehicle seal inspection, gate pass reconciliation, loading bay supervision and perimeter vigilance.",
    roles: ["Gatehouse guards", "Dispatch verification officers", "Night patrol teams"],
    serviceSlug: "warehouse-logistics-security",
  },
  {
    id: "industrial",
    label: "Industrial Facilities",
    summary:
      "Strict PPE and contractor entry compliance, material register audits and multi-shift plant protection.",
    roles: ["Plant gate officers", "Perimeter patrol guards", "Field supervisors"],
    serviceSlug: "industrial-factory-security",
  },
  {
    id: "education",
    label: "Educational Institutions",
    summary:
      "Campus boundary monitoring, student drop-off safety, hostel access control and event crowd management.",
    roles: ["Campus gate guards", "Hostel security personnel", "Event security teams"],
    serviceSlug: "school-security",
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
    q: "How does RajForce handle attendance and shift coverage?",
    a: "Assigned personnel mark shift attendance through verified check-in workflows, while supervisors and clients can monitor coverage status and incident reports through their portals.",
  },
  {
    q: "How can job seekers apply for security positions?",
    a: "Visit our Careers page to view current openings and submit an application. All candidates undergo screening and verification before onboarding and site assignment.",
  },
];

export function HomePage() {
  const [cms, setCms] = useState<Record<string, any>>({});
  const { data: websiteData } = usePublicWebsite();
  const [selectedIndustry, setSelectedIndustry] = useState(INDUSTRY_PROFILES[0].id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [submitting, setSubmitting] = useState(false);
  const [quoteStatus, setQuoteStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void api<{ blocks: Record<string, any> }>("/cms/blocks")
      .then((d) => setCms(d.blocks || {}))
      .catch(() => setCms({}));
  }, []);

  const sections = websiteData?.sections || {};
  const heroItem = (sections.homepage || []).find((i) => i.slug === "hero");
  const aboutItem = (sections.homepage || []).find((i) => i.slug === "about");
  const seoItem = (sections.seo || []).find((i) => i.slug === "default-seo");
  useDocumentSeo(seoItem?.title, seoItem?.summary || undefined);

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

  const dynamicIndustries = (sections.industry || []).map((ind) => ({
    id: ind.slug,
    label: ind.title,
    summary: ind.summary || "",
    roles: Array.isArray(ind.data?.roles) ? (ind.data.roles as string[]) : [],
    serviceSlug: String(ind.data?.recommendedServiceSlug || "corporate-office-security"),
  }));
  const displayIndustries = dynamicIndustries.length > 0 ? dynamicIndustries : INDUSTRY_PROFILES;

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

  return (
    <div>
      {/* Section A: Hero */}
      <section className="relative flex min-h-[340px] items-center overflow-hidden border-b border-[#DEDEDA] bg-[#1E242B] py-10 md:min-h-[440px] md:py-12 lg:min-h-[480px] lg:py-14">
        <img
          src={heroItem?.data?.imageUrl || PUBLIC_IMAGES.heroSecurity.src}
          alt={heroItem?.data?.imageAlt || PUBLIC_IMAGES.heroSecurity.alt}
          width={1600}
          height={900}
          fetchPriority="high"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="absolute inset-0 h-full w-full object-cover object-[72%_20%] sm:object-[center_20%]"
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
            <h1 className="text-[28px] font-semibold leading-[1.16] text-white sm:text-[32px] md:text-[42px] lg:text-[48px]">
              {heroItem?.title || cms["home.hero"]?.headline || "Protecting people. Securing businesses."}
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-[1.6] text-white/90 sm:text-[16px]">
              {heroItem?.summary ||
                cms["home.hero"]?.support ||
                "RajForce provides trained security personnel, dedicated field supervision and transparent workforce operations for commercial, residential and industrial sites."}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:mt-7 sm:gap-3">
              <PublicButton
                to={heroItem?.data?.primaryCtaTo || "/request-deployment"}
                variant="primary"
                className="min-h-[44px] px-4 text-[14px] sm:min-h-[48px] sm:px-6 sm:text-[15px]"
              >
                {heroItem?.data?.primaryCtaLabel || cms["home.hero"]?.primaryCta || "Request a Quote"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </PublicButton>
              <Link
                to={heroItem?.data?.secondaryCtaTo || "/services"}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[4px] border border-white/85 bg-transparent px-4 text-[14px] font-semibold text-white transition-colors duration-150 hover:bg-white/15 sm:min-h-[48px] sm:px-6 sm:text-[15px]"
              >
                {heroItem?.data?.secondaryCtaLabel || cms["home.hero"]?.secondaryCta || "Explore Our Services"}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Section B: Trust & Credibility */}
      <section className="border-b border-[#DEDEDA] bg-[#F5F4F0] py-10 md:py-12">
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
              <div key={item.title} className="border-l-2 border-[#8B252B] pl-4">
                <h2 className="text-[16px] font-semibold text-[#222222]">{item.title}</h2>
                <p className="mt-1.5 text-[14px] leading-[1.55] text-[#555555]">{item.body}</p>
              </div>
            ))}
          </div>

          {stats.length > 0 && (
            <div className="mt-8 grid gap-6 border-t border-[#DEDEDA] pt-8 sm:grid-cols-2 lg:grid-cols-4">
              {stats.map((s) => (
                <div key={s.label}>
                  <p className="text-[28px] font-semibold text-[#222222]">{s.value}</p>
                  <p className="text-[14px] text-[#666666]">{s.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section C: Security Services */}
      <section className="pub-section bg-white">
        <div className="pub-container">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="pub-h2 text-[#222222]">Security services</h2>
              <p className="mt-2 max-w-2xl text-[16px] text-[#555555]">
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
                className="flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#8B252B]"
              >
                <img
                  src={service.image}
                  alt={service.alt}
                  width={800}
                  height={500}
                  loading="lazy"
                  decoding="async"
                  className="h-[210px] w-full object-cover"
                />
                <div className="flex flex-1 flex-col p-6">
                  <h3 className="pub-card-title">{service.title}</h3>
                  <p className="mt-2 flex-1 text-[15px] leading-[1.6] text-[#555555]">{service.description}</p>
                  <Link
                    to={`/services/${service.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#8B252B] hover:text-[#702026]"
                  >
                    <span>Service details</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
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
          <div className="max-w-2xl">
            <h2 className="pub-h2 text-[#222222]">Industries we serve</h2>
            <p className="mt-2 text-[16px] text-[#555555]">
              Select your sector to review relevant security roles and service coverage.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Industries served"
            className="mt-6 flex flex-wrap gap-2"
          >
            {displayIndustries.map((ind) => {
              const selected = ind.id === activeIndustry.id;
              return (
                <button
                  key={ind.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedIndustry(ind.id)}
                  className={`min-h-[44px] rounded-[4px] border px-4 py-2 text-[14px] font-medium transition-colors duration-150 ${
                    selected
                      ? "border-[#8B252B] bg-[#8B252B] text-white"
                      : "border-[#DEDEDA] bg-white text-[#222222] hover:border-[#8B252B] hover:text-[#8B252B]"
                  }`}
                >
                  {ind.label}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className="mt-6 grid gap-6 rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:grid-cols-12 md:p-8"
          >
            <div className="min-w-0 md:col-span-7">
              <h3 className="pub-h3 text-[#222222]">{activeIndustry.label}</h3>
              <p className="mt-3 text-[16px] leading-[1.62] text-[#555555]">{activeIndustry.summary}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <PublicButton
                  to={`/request-deployment?industry=${encodeURIComponent(activeIndustry.label)}`}
                  variant="primary"
                >
                  Request a Quote for {activeIndustry.label}
                </PublicButton>
                <PublicButton to={`/services/${activeIndustry.serviceSlug}`} variant="secondary">
                  View recommended service
                </PublicButton>
              </div>
            </div>
            <div className="min-w-0 border-t border-[#DEDEDA] pt-4 md:col-span-5 md:border-l md:border-t-0 md:pl-8 md:pt-0">
              <p className="text-[14px] font-semibold text-[#222222]">Typical personnel deployed</p>
              <ul className="mt-3 space-y-2.5 text-[15px] text-[#555555]">
                {activeIndustry.roles.map((role) => (
                  <li key={role} className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
                    <span>{role}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Section E: About RajForce */}
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <img
                src={aboutItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src}
                alt={aboutItem?.data?.imageAlt || PUBLIC_IMAGES.aboutBriefing.alt}
                width={1000}
                height={700}
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <h2 className="pub-h2 text-[#222222]">{aboutItem?.title || "Built for operational accountability"}</h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
              {aboutItem?.summary ||
                cms["company.about"]?.body ||
                "RajForce Security Services combines disciplined on-site personnel with structured supervision and transparent reporting. Every deployment is backed by documented rosters, attendance verification and responsive client support."}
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
                <div key={pt} className="flex items-start gap-2 text-[15px] text-[#222222]">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-[#287A45]" aria-hidden="true" />
                  <span>{pt}</span>
                </div>
              ))}
            </div>
            <div className="mt-8">
              <PublicButton to="/about" variant="secondary">
                About RajForce
              </PublicButton>
            </div>
          </div>
        </div>
      </section>

      {/* Section F & G: Why Choose RajForce + How Engagement Works */}
      <section className="pub-section border-y border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid gap-12 lg:grid-cols-2">
          <div>
            <h2 className="pub-h2 text-[#222222]">Why organizations choose RajForce</h2>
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
                  <h3 className="text-[18px] font-semibold text-[#222222]">{row.title}</h3>
                  <p className="mt-1 text-[15px] text-[#555555]">{row.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="pub-h2 text-[#222222]">How engagement works</h2>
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
                  <span className="text-[15px] font-semibold text-[#8B252B]">{item.step}</span>
                  <div>
                    <h3 className="text-[17px] font-semibold text-[#222222]">{item.title}</h3>
                    <p className="mt-1 text-[14px] text-[#555555]">{item.body}</p>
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
            <p className="text-[13px] font-semibold uppercase tracking-wide text-[#8B252B]">
              Training &amp; Workforce Readiness
            </p>
            <h2 className="pub-h2 mt-2 text-[#222222]">
              Prepared through structured training and daily parade discipline
            </h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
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
              <img
                src={PUBLIC_IMAGES.training.src}
                alt={PUBLIC_IMAGES.training.alt}
                width={800}
                height={600}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <img
                src={PUBLIC_IMAGES.morningParade.src}
                alt={PUBLIC_IMAGES.morningParade.alt}
                width={800}
                height={600}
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
              <img
                src={PUBLIC_IMAGES.managementMeeting.src}
                alt={PUBLIC_IMAGES.managementMeeting.alt}
                width={800}
                height={600}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-white">
              <img
                src={PUBLIC_IMAGES.clientMeeting.src}
                alt={PUBLIC_IMAGES.clientMeeting.alt}
                width={800}
                height={600}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
          </div>
          <div className="min-w-0 lg:col-span-6">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-[#8B252B]">
              Operations &amp; Client Coordination
            </p>
            <h2 className="pub-h2 mt-2 text-[#222222]">
              Direct management oversight and transparent client communication
            </h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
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

      {/* Section H: Careers */}
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-6 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 md:grid-cols-12 md:p-8">
          <div className="min-w-0 md:col-span-4">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-white">
              <img
                src={PUBLIC_IMAGES.professionalGuard.src}
                alt={PUBLIC_IMAGES.professionalGuard.alt}
                width={800}
                height={600}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
          </div>
          <div className="min-w-0 md:col-span-8">
            <h2 className="pub-h2 text-[#222222]">Careers at RajForce</h2>
            <p className="mt-2 text-[16px] text-[#555555]">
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
          <h2 className="pub-h2 text-[#222222]">Frequently asked questions</h2>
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
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-[16px] font-semibold text-[#222222] hover:text-[#8B252B]"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#666666] transition-transform duration-150 ${
                        isOpen ? "rotate-180 text-[#8B252B]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div id={`faq-panel-${idx}`} className="px-5 pb-5 text-[15px] leading-[1.6] text-[#555555]">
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
            <h2 className="pub-h2 text-[#222222]">Request a tailored security proposal</h2>
            <p className="mt-3 text-[16px] leading-[1.62] text-[#555555]">
              Share your site location and staffing needs. Our sales and operations team will follow up to schedule an
              assessment and prepare a quotation.
            </p>
            <div className="mt-6 space-y-2 text-[15px] text-[#555555]">
              <p>
                Need a full multi-site deployment specification?{" "}
                <Link to="/request-deployment" className="font-semibold text-[#8B252B] hover:underline">
                  Use our detailed deployment request form →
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
                  setQuoteStatus({
                    type: "error",
                    message: err?.message || "Unable to submit enquiry right now. Please try again.",
                  });
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="home-quote-name" className="mb-1.5 block text-[14px] font-medium text-[#222222]">
                    Full name *
                  </label>
                  <Input
                    id="home-quote-name"
                    name="name"
                    required
                    placeholder="Your full name"
                    className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#222222]"
                  />
                </div>
                <div>
                  <label htmlFor="home-quote-email" className="mb-1.5 block text-[14px] font-medium text-[#222222]">
                    Work email *
                  </label>
                  <Input
                    id="home-quote-email"
                    name="email"
                    type="email"
                    required
                    placeholder="name@company.com"
                    className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#222222]"
                  />
                </div>
                <div>
                  <label htmlFor="home-quote-phone" className="mb-1.5 block text-[14px] font-medium text-[#222222]">
                    Phone number *
                  </label>
                  <Input
                    id="home-quote-phone"
                    name="phone"
                    required
                    placeholder="+91 98XXXXXXXX"
                    className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#222222]"
                  />
                </div>
                <div>
                  <label htmlFor="home-quote-org" className="mb-1.5 block text-[14px] font-medium text-[#222222]">
                    Organization
                  </label>
                  <Input
                    id="home-quote-org"
                    name="organization"
                    placeholder="Company or society name"
                    className="h-12 rounded-[4px] border-[#DEDEDA] bg-white text-[#222222]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="home-quote-msg" className="mb-1.5 block text-[14px] font-medium text-[#222222]">
                  Security requirements *
                </label>
                <Textarea
                  id="home-quote-msg"
                  name="message"
                  required
                  rows={4}
                  placeholder="City, property type, number of shifts or guards required"
                  className="rounded-[4px] border-[#DEDEDA] bg-white text-[#222222]"
                />
              </div>

              <PublicButton type="submit" variant="primary" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? "Submitting..." : "Submit quotation request"}
              </PublicButton>

              {quoteStatus && (
                <p
                  role="status"
                  className={`text-[14px] font-medium ${
                    quoteStatus.type === "success" ? "text-[#287A45]" : "text-[#B42318]"
                  }`}
                >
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
