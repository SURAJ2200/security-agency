import type { IndustrySlug, InsightSlug, ServiceSlug } from "./constants.js";

export const DEFAULT_ORGANIZATION_LOGO_PATH = "/icon-512.png";
export const DEFAULT_OG_IMAGE_PATH = "/images/rajcommando/01-hero-security-team.webp";

/**
 * Resolves a public SEO/Schema/Social asset URL to an absolute HTTPS/HTTP URL.
 * Rejects `data:`, `blob:`, `javascript:`, and non-HTTP schemes so malformed URIs
 * like `https://example.com/data:image/...` are never emitted.
 */
export function resolveAbsoluteSeoAssetUrl(
  assetPathOrUrl: string | null | undefined,
  origin: string,
  fallbackPath = DEFAULT_OG_IMAGE_PATH,
  options?: { requireRaster?: boolean },
): string {
  const baseOrigin = origin.replace(/\/+$/, "");
  const fallbackClean = fallbackPath.startsWith("/") ? fallbackPath : `/${fallbackPath}`;
  const fallbackAbs = baseOrigin ? `${baseOrigin}${fallbackClean}` : fallbackClean;

  const raw = assetPathOrUrl?.trim();
  if (!raw) return fallbackAbs;

  if (/^(data|blob|javascript|vbscript|file):/i.test(raw)) {
    return fallbackAbs;
  }

  const normalized = raw.startsWith("//") ? `https:${raw}` : raw;

  if (/^https?:\/\//i.test(normalized)) {
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return fallbackAbs;
      }
      if (options?.requireRaster && /\.svg(?:$|\?)/i.test(parsed.pathname)) {
        return fallbackAbs;
      }
      return parsed.toString();
    } catch {
      return fallbackAbs;
    }
  }

  // Reject any other explicit URI scheme (e.g. mailto:, custom:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized)) {
    return fallbackAbs;
  }

  const cleanPath = normalized.startsWith("/") ? normalized : `/${normalized}`;
  if (options?.requireRaster && /\.svg(?:$|\?)/i.test(cleanPath)) {
    return fallbackAbs;
  }
  return baseOrigin ? `${baseOrigin}${cleanPath}` : cleanPath;
}

export type SeoStaticPageMeta = {
  path: string;
  title: string;
  description: string;
  heading: string;
  imagePath?: string;
  imageAlt?: string;
  breadcrumbs?: Array<{ name: string; path?: string }>;
};

export const PUBLIC_STATIC_PAGE_META: Record<string, SeoStaticPageMeta> = {
  "/": {
    path: "/",
    title: "RajCommando Security Services — Professional Security Guard & Workforce Operations",
    description:
      "Protection. Discipline. Trust. Professional security agency providing trained security guards, corporate, industrial, residential, and event security services with field supervision.",
    heading: "Protecting people. Securing businesses.",
    imagePath: "/images/rajcommando/01-hero-security-team.webp",
    imageAlt: "RajCommando uniformed Indian security team stationed at a corporate office entrance",
  },
  "/about": {
    path: "/about",
    title: "About RajCommando Security Services",
    description:
      "Learn about RajCommando Security Services — trained security guards, dedicated field supervision, and accountable workforce operations.",
    heading: "About RajCommando Security Services",
    imagePath: "/images/rajcommando/05-supervisor-team-briefing.webp",
    imageAlt: "Field supervisor conducting a daily shift briefing with uniformed security guards",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "About Us" }],
  },
  "/services": {
    path: "/services",
    title: "Security Guard & Facility Manpower Services | RajCommando Security Services",
    description:
      "Explore professional security services: corporate office security, residential society guards, industrial and warehouse guarding, event security, and CCTV monitoring.",
    heading: "Security & Integrated Services",
    imagePath: "/images/rajcommando/09-corporate-security.webp",
    imageAlt: "Modern corporate office building secured by commercial security operations",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Services" }],
  },
  "/industries": {
    path: "/industries",
    title: "Industries We Serve | RajCommando Security Services",
    description:
      "Explore sector-specific physical security coverage across corporate offices, residential societies, healthcare, retail, warehouses, industrial plants and educational campuses.",
    heading: "Industries We Serve",
    imagePath: "/images/rajcommando/09-corporate-security.webp",
    imageAlt: "Commercial office property protected by RajCommando security personnel",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Industries" }],
  },
  "/why-choose-us": {
    path: "/why-choose-us",
    title: "Why Choose Us | RajCommando Security Services",
    description:
      "Operational transparency, trained security personnel, verified attendance workflows, and supervisor-led site quality.",
    heading: "Why Choose Us",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Why Choose Us" }],
  },
  "/technology": {
    path: "/technology",
    title: "Our Technology | RajCommando Security Services",
    description:
      "Workforce management capabilities powering RajCommando operations: RBAC portals, real-time notifications, audit logs, and verified shift attendance.",
    heading: "Our Technology",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Our Technology" }],
  },
  "/training-recruitment": {
    path: "/training-recruitment",
    title: "Training and Recruitment | RajCommando Security Services",
    description:
      "Structured security personnel recruitment, document verification, role-based induction training, and onboarding into active site deployments.",
    heading: "Training and Recruitment",
    imagePath: "/images/rajcommando/03-security-guard-training.webp",
    imageAlt: "Security personnel attending classroom safety and protocol training",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Training and Recruitment" }],
  },
  "/compliance": {
    path: "/compliance",
    title: "Compliance and Certifications | RajCommando Security Services",
    description:
      "State-specific compliance record configuration, document expiry tracking, and employee verification visibility for authorized roles.",
    heading: "Compliance and Certifications",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Compliance and Certifications" }],
  },
  "/careers": {
    path: "/careers",
    title: "Careers at RajCommando — Security Guard & Supervisor Jobs",
    description:
      "Explore security guard, female security personnel, and field supervisor job openings with RajCommando Security Services.",
    heading: "Careers at RajCommando",
    imagePath: "/images/rajcommando/02-professional-security-guard.webp",
    imageAlt: "Uniformed Indian private security guard standing alert on duty",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Careers" }],
  },
  "/blog": {
    path: "/blog",
    title: "Security Insights & Guides | RajCommando Security Services",
    description:
      "Practical customer guides on selecting a security agency, planning residential and commercial guarding, supervisor roles and CCTV monitoring.",
    heading: "Security Insights",
    imagePath: "/images/rajcommando/07-client-meeting.webp",
    imageAlt: "RajCommando operations representative consulting with a corporate client",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Security Insights" }],
  },
  "/contact": {
    path: "/contact",
    title: "Contact Us | RajCommando Security Services",
    description:
      "Contact RajCommando Security Services for trained security guards, site assessments, commercial and residential guarding proposals, or recruitment inquiries.",
    heading: "Contact Us",
    imagePath: "/images/rajcommando/07-client-meeting.webp",
    imageAlt: "RajCommando operations representative consulting with a corporate client",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Contact" }],
  },
  "/faq": {
    path: "/faq",
    title: "Frequently Asked Questions | RajCommando Security Services",
    description:
      "Detailed answers on RajCommando security services, guard responsibilities, supervision, pricing factors, deployment steps, recruitment, and customer privacy.",
    heading: "Frequently Asked Questions",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "FAQ" }],
  },
  "/privacy": {
    path: "/privacy",
    title: "Privacy Policy | RajCommando Security Services",
    description:
      "How RajCommando Security Services collects, processes, stores, and protects personal data submitted through forms, authentication portals, and optional analytics.",
    heading: "Privacy Policy",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Privacy Policy" }],
  },
  "/terms": {
    path: "/terms",
    title: "Terms & Conditions | RajCommando Security Services",
    description:
      "Website usage terms, acceptable use, intellectual property, enquiry conditions, and limitation rules for RajCommando Security Services.",
    heading: "Terms & Conditions",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Terms & Conditions" }],
  },
};

export const SERVICE_SEO_CATALOG: Record<
  ServiceSlug,
  { title: string; description: string; imagePath: string; imageAlt: string }
> = {
  "residential-security": {
    title: "Residential & Society Security",
    description:
      "24-hour gate management, visitor verification, perimeter patrols and courteous resident support for housing societies and gated communities.",
    imagePath: "/images/rajcommando/11-residential-security.webp",
    imageAlt: "Uniformed RajCommando security guard verifying entry at a residential society gate",
  },
  "housing-society-apartment-security": {
    title: "Housing Society & Apartment Security",
    description:
      "Professional housing society and apartment security guards for boom-barrier gate control, visitor verification, and night perimeter patrols.",
    imagePath: "/images/rajcommando/11-residential-security.webp",
    imageAlt: "RajCommando housing society and apartment security operations",
  },
  "corporate-office-security": {
    title: "Corporate Office Security",
    description:
      "Front-desk security officers, visitor verification, access management and lobby coordination for corporate workplaces and IT parks.",
    imagePath: "/images/rajcommando/09-corporate-security.webp",
    imageAlt: "Uniformed Indian corporate security officer managing visitor reception at an office lobby",
  },
  "school-security": {
    title: "School Security Services",
    description:
      "Trained school security guards for campus gate visitor checks, parent pass verification, and arrival and dispersal safety.",
    imagePath: "/images/rajcommando/04-morning-parade.webp",
    imageAlt: "Uniformed RajCommando security personnel prepared for school campus guarding",
  },
  "college-university-security": {
    title: "College & University Security",
    description:
      "24x7 campus boundary guarding, student and visitor access verification, and event support for colleges and universities.",
    imagePath: "/images/rajcommando/04-morning-parade.webp",
    imageAlt: "RajCommando security team supporting college and university campus safety",
  },
  "hostel-security": {
    title: "Hostel Security Services",
    description:
      "Dependable 24-hour hostel gate security, entry-time registers, female security personnel, and night perimeter rounds.",
    imagePath: "/images/rajcommando/11-residential-security.webp",
    imageAlt: "RajCommando hostel security personnel managing residential campus entry",
  },
  "hospital-security": {
    title: "Healthcare & Hospital Security",
    description:
      "Calm, empathetic security personnel for hospital lobbies, emergency bays, visitor regulation and coordination with medical staff.",
    imagePath: "/images/rajcommando/02-professional-security-guard.webp",
    imageAlt: "Uniformed RajCommando security officer ready for courteous visitor and facility assistance",
  },
  "industrial-factory-security": {
    title: "Industrial & Factory Security",
    description:
      "Gate control, contractor verification, safety awareness and perimeter guarding for manufacturing plants and industrial estates.",
    imagePath: "/images/rajcommando/10-industrial-security.webp",
    imageAlt: "Uniformed industrial security officer conducting gate verification at a manufacturing facility",
  },
  "warehouse-logistics-security": {
    title: "Warehouse & Logistics Security",
    description:
      "Loading bay supervision, vehicle gate administration, seal checks and inventory perimeter security for fulfillment centers and hubs.",
    imagePath: "/images/rajcommando/12-warehouse-security.webp",
    imageAlt: "Uniformed RajCommando security guard inspecting gate logs at a logistics warehouse loading bay",
  },
  "retail-shopping-mall-security": {
    title: "Retail & Shopping Mall Security",
    description:
      "Customer-friendly uniformed personnel for mall concourses, retail showrooms, entry screening and coordination with store management.",
    imagePath: "/images/rajcommando/02-professional-security-guard.webp",
    imageAlt: "Uniformed RajCommando security personnel trained for public-facing commercial duties",
  },
  "construction-site-security": {
    title: "Construction Site Security",
    description:
      "Perimeter protection, material entry registers, and 24-hour watch for active construction and infrastructure sites.",
    imagePath: "/images/rajcommando/10-industrial-security.webp",
    imageAlt: "RajCommando security guard monitoring a commercial construction site perimeter",
  },
  "event-security": {
    title: "Event Security Services",
    description:
      "Trained event security personnel and supervisors for guest entry screening, crowd coordination, and venue perimeter management.",
    imagePath: "/images/rajcommando/02-professional-security-guard.webp",
    imageAlt: "RajCommando event security personnel supporting venue access and crowd management",
  },
  "female-security-personnel": {
    title: "Female Security Personnel",
    description:
      "Trained female security guards for corporate receptions, residential societies, malls, schools, hostels, and healthcare wards.",
    imagePath: "/images/rajcommando/02-professional-security-guard.webp",
    imageAlt: "RajCommando female security personnel for screening and facility posts",
  },
  "security-supervisors": {
    title: "Security Supervisors",
    description:
      "Dedicated field and site security supervisors managing shift inspections, post discipline, patrol audits, and replacement coordination.",
    imagePath: "/images/rajcommando/05-supervisor-team-briefing.webp",
    imageAlt: "RajCommando field supervisor briefing uniformed security personnel",
  },
  "reception-front-desk": {
    title: "Reception & Front Desk Personnel",
    description:
      "Presentable, courteous front-desk security and visitor management personnel for corporate offices and commercial towers.",
    imagePath: "/images/rajcommando/09-corporate-security.webp",
    imageAlt: "RajCommando front-desk security officer managing corporate visitor registration",
  },
  "facility-management": {
    title: "Facility Management Support",
    description:
      "Integrated facility support and supervised site manpower aligned to commercial, residential, and institutional schedules.",
    imagePath: "/images/rajcommando/06-security-management-meeting.webp",
    imageAlt: "RajCommando operations team coordinating facility management deployments",
  },
  "housekeeping-manpower": {
    title: "Housekeeping Manpower Services",
    description:
      "Screened and supervised housekeeping manpower for corporate offices, residential communities, hospitals, and campuses.",
    imagePath: "/images/rajcommando/06-security-management-meeting.webp",
    imageAlt: "RajCommando supervised facility and housekeeping manpower operations",
  },
  "security-risk-assessments": {
    title: "Security Risk Assessments",
    description:
      "Structured on-site walkthroughs to map entry gates, blind spots, shift coverage, and post-wise security manpower plans.",
    imagePath: "/images/rajcommando/07-client-meeting.webp",
    imageAlt: "RajCommando operations specialists reviewing site security risk assessments",
  },
  "cctv-monitoring": {
    title: "CCTV Monitoring & Control Room Support",
    description:
      "Dedicated control-room operators for continuous camera observation, anomaly logging and coordinated escalation with on-site guards.",
    imagePath: "/images/rajcommando/08-cctv-monitoring.webp",
    imageAlt: "Trained RajCommando operator monitoring CCTV surveillance screens in a security control room",
  },
};

export const INDUSTRY_SEO_CATALOG: Record<
  IndustrySlug,
  { label: string; heading: string; description: string; imagePath: string; imageAlt: string }
> = {
  "corporate-offices": {
    label: "Corporate Offices",
    heading: "Corporate Office & Commercial Workplace Security",
    description:
      "Front-desk reception security, visitor registration, contractor badge checks, and after-hours protection for corporate offices and IT parks.",
    imagePath: "/images/rajcommando/09-corporate-security.webp",
    imageAlt: "Uniformed RajCommando security officer managing reception and visitor access in a corporate lobby",
  },
  "residential-societies": {
    label: "Residential Properties",
    heading: "Residential Societies & Gated Community Security",
    description:
      "24x7 main-gate boom barrier management, visitor and delivery verification, and scheduled night perimeter patrols for housing societies.",
    imagePath: "/images/rajcommando/11-residential-security.webp",
    imageAlt: "Uniformed RajCommando security personnel stationed at a residential property entrance gate",
  },
  healthcare: {
    label: "Healthcare",
    heading: "Hospitals, Clinics & Healthcare Campus Security",
    description:
      "Patient-respectful hospital security officers for emergency bay clearance, visiting-hour enforcement, and 24-hour ward protection.",
    imagePath: "/images/rajcommando/02-professional-security-guard.webp",
    imageAlt: "Disciplined RajCommando security officer in uniform prepared for sensitive public-facing duties",
  },
  "retail-malls": {
    label: "Retail",
    heading: "Retail Stores, Showrooms & Shopping Complex Security",
    description:
      "Customer-courteous uniformed security personnel for retail showrooms, mall concourses, receiving docks, and closing lock-ups.",
    imagePath: "/images/rajcommando/05-supervisor-team-briefing.webp",
    imageAlt: "RajCommando supervisor briefing uniformed security team before shift deployment",
  },
  warehousing: {
    label: "Warehouses",
    heading: "Warehouses, Cold Storage & Logistics Hub Security",
    description:
      "Truck gate-pass verification, container seal checks, loading-bay observation, and night yard patrols for logistics facilities.",
    imagePath: "/images/rajcommando/12-warehouse-security.webp",
    imageAlt: "RajCommando security guard inspecting dispatch documentation at a warehouse loading bay",
  },
  "industrial-estates": {
    label: "Industrial Facilities",
    heading: "Factories, Manufacturing Plants & Industrial Estates",
    description:
      "Multi-shift factory gate control, worker shift-change management, PPE compliance checks, and perimeter patrols.",
    imagePath: "/images/rajcommando/10-industrial-security.webp",
    imageAlt: "RajCommando security guard standing watch at an industrial manufacturing facility entrance",
  },
  "education-campuses": {
    label: "Educational Institutions",
    heading: "Schools, Colleges, Universities & Hostel Campuses",
    description:
      "Campus gate visitor screening, arrival/dispersal traffic coordination, female hostel guards, and 24-hour campus protection.",
    imagePath: "/images/rajcommando/04-morning-parade.webp",
    imageAlt: "Uniformed RajCommando security team lined up in disciplined morning parade formation",
  },
};

export const INSIGHT_SEO_CATALOG: Record<
  InsightSlug,
  { title: string; description: string; imagePath: string; imageAlt: string }
> = {
  "how-to-choose-a-professional-security-services-company": {
    title: "How to Choose a Professional Security Services Company",
    description:
      "Key operational questions organizations should evaluate—from personnel screening and field supervision to attendance transparency—before appointing a security partner.",
    imagePath: "/images/rajcommando/07-client-meeting.webp",
    imageAlt: "Client representatives reviewing security deployment plans with RajCommando operations leads",
  },
  "understanding-security-requirements-for-residential-societies": {
    title: "Understanding Security Requirements for Residential Societies",
    description:
      "How Managing Committees and estate managers can structure main-gate screening, visitor logs and night patrols for safer gated communities.",
    imagePath: "/images/rajcommando/11-residential-security.webp",
    imageAlt: "Uniformed RajCommando guard managing entry verification at a residential society gate",
  },
  "what-businesses-should-consider-when-requesting-security-personnel": {
    title: "What Businesses Should Consider When Requesting Security Personnel",
    description:
      "A practical checklist covering entry points, shift hours, role specialization and supervision needs before deploying guards at a commercial site.",
    imagePath: "/images/rajcommando/09-corporate-security.webp",
    imageAlt: "Security officer stationed at a commercial office reception desk",
  },
  "importance-of-professional-training-and-communication": {
    title: "The Importance of Professional Training and Communication",
    description:
      "Why classroom induction, daily parade discipline and polite communication turn routine guarding into dependable site protection.",
    imagePath: "/images/rajcommando/03-security-guard-training.webp",
    imageAlt: "Security personnel participating in a structured classroom training session",
  },
  "understanding-the-role-of-security-supervisors": {
    title: "Understanding the Role of Security Supervisors",
    description:
      "How field and site supervisors bridge daily guard operations, attendance compliance, shift handovers and client communication.",
    imagePath: "/images/rajcommando/05-supervisor-team-briefing.webp",
    imageAlt: "RajCommando field supervisor conducting a team briefing with security personnel",
  },
  "security-personnel-requirements-for-commercial-workplaces": {
    title: "Security Personnel Requirements for Commercial Workplaces",
    description:
      "Understanding front-desk roles, contractor verification and after-hours building checks in modern offices and business parks.",
    imagePath: "/images/rajcommando/06-security-management-meeting.webp",
    imageAlt: "Security operations managers discussing workplace coverage and roster planning",
  },
  "information-to-prepare-before-requesting-a-security-quotation": {
    title: "Information Customers Should Prepare Before Requesting a Security Quotation",
    description:
      "Preparing your site address, shift schedule, gate count and special requirements helps operations teams build an accurate, transparent proposal.",
    imagePath: "/images/rajcommando/12-warehouse-security.webp",
    imageAlt: "Security officer reviewing site entry logs at an active commercial facility",
  },
  "understanding-cctv-monitoring-and-responsible-information-handling": {
    title: "Understanding CCTV Monitoring and Responsible Information Handling",
    description:
      "How structured control-room observation supports on-site guards while respecting privacy, access boundaries and incident documentation.",
    imagePath: "/images/rajcommando/08-cctv-monitoring.webp",
    imageAlt: "Trained RajCommando operator observing CCTV surveillance feeds in a control room",
  },
  "planning-event-security-and-crowd-management": {
    title: "Planning Event Security and Venue Crowd Management",
    description:
      "How organizers can plan entry screening, guest pass checks, backstage access control, and supervisor coordination for corporate and public events.",
    imagePath: "/images/rajcommando/02-professional-security-guard.webp",
    imageAlt: "RajCommando security personnel coordinating venue entry and crowd management",
  },
};
