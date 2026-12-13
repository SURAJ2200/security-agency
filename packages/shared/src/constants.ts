export const BRAND = {
  brandName: "RajCommando",
  displayName: "RajCommando",
  name: "RajCommando Security Services",
  proposedLegalName: "RajCommando Security Services Private Limited",
  shortName: "RCSS",
  initials: "RC",
  tagline: "Protecting people. Securing businesses.",
  secondaryTagline: "Smarter Security. Stronger Protection.",
  heroHeadline: "Protecting people. Securing businesses.",
  heroSupport:
    "RajCommando Security Services provides trained security personnel, dedicated field supervision and transparent workforce operations.",
  defaultProductionUrl: "https://security-agency-teal.vercel.app",
  futureDomains: ["rajcommando.com", "rajcommando.in"] as const,
  assets: {
    logoPrimary: "/branding/rajcommando-logo-horizontal.svg",
    logoHorizontal: "/branding/rajcommando-logo-horizontal.svg",
    logoCompact: "/branding/rajcommando-logo.svg",
    logoShield: "/branding/rajcommando-symbol.svg",
    logoFull: "/branding/rajcommando-logo-full.svg",
    logoLight: "/branding/rajcommando-logo-light.svg",
    logoDark: "/branding/rajcommando-logo-dark.svg",
    logoMonochrome: "/branding/rajcommando-logo-monochrome.svg",
    logoPng192: "/icon-192.png",
    logoPng512: "/icon-512.png",
    logoMaskable512: "/icon-maskable-512.png",
    faviconSvg: "/favicon.svg",
    faviconIco: "/favicon.ico",
    faviconPng32: "/favicon-32x32.png",
    appleTouchIcon: "/apple-touch-icon.png",
    socialOgImage: "/images/rajcommando/01-hero-security-team.webp",
    socialShareBanner: "/branding/rajcommando-og-1200x630.png",
  },
  colors: {
    primary: "#86242A",
    primaryHover: "#6D1D22",
    secondary: "#C5A45D",
    ink: "#222222",
    midnightNavy: "#081426",
    royalBlue: "#2563EB",
    premiumGold: "#C5A45D",
    cloudWhite: "#F8FAFC",
    slateGray: "#64748B",
  },
  pwa: {
    name: "RajCommando Security Services",
    shortName: "RajCommando",
    description:
      "Protecting people. Securing businesses. Smarter Security. Stronger Protection.",
    themeColor: "#FFFFFF",
    backgroundColor: "#FFFFFF",
  },
} as const;

export const DEPLOYMENT_REQUEST_STATUSES = [
  "submitted",
  "under_review",
  "site_survey",
  "quotation_sent",
  "negotiation",
  "contract_approved",
  "workforce_assigned",
  "deployment_active",
  "completed",
  "renewed",
] as const;

export type DeploymentRequestStatus = (typeof DEPLOYMENT_REQUEST_STATUSES)[number];

export const INCIDENT_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];

export const INCIDENT_STATUSES = [
  "reported",
  "acknowledged",
  "investigating",
  "resolved",
  "closed",
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const LEAVE_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const SERVICE_SLUGS = [
  "residential-security",
  "housing-society-apartment-security",
  "corporate-office-security",
  "school-security",
  "college-university-security",
  "hostel-security",
  "hospital-security",
  "industrial-factory-security",
  "warehouse-logistics-security",
  "retail-shopping-mall-security",
  "construction-site-security",
  "event-security",
  "female-security-personnel",
  "security-supervisors",
  "reception-front-desk",
  "facility-management",
  "housekeeping-manpower",
  "security-risk-assessments",
  "cctv-monitoring",
] as const;

export type ServiceSlug = (typeof SERVICE_SLUGS)[number];

export const INDUSTRY_SLUGS = [
  "corporate-offices",
  "residential-societies",
  "healthcare",
  "retail-malls",
  "warehousing",
  "industrial-estates",
  "education-campuses",
] as const;

export type IndustrySlug = (typeof INDUSTRY_SLUGS)[number];

export const INSIGHT_SLUGS = [
  "how-to-choose-a-professional-security-services-company",
  "understanding-security-requirements-for-residential-societies",
  "what-businesses-should-consider-when-requesting-security-personnel",
  "importance-of-professional-training-and-communication",
  "understanding-the-role-of-security-supervisors",
  "security-personnel-requirements-for-commercial-workplaces",
  "information-to-prepare-before-requesting-a-security-quotation",
  "understanding-cctv-monitoring-and-responsible-information-handling",
  "planning-event-security-and-crowd-management",
] as const;

export type InsightSlug = (typeof INSIGHT_SLUGS)[number];

export const PUBLIC_STATIC_ROUTES = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/services", changefreq: "weekly", priority: "0.9" },
  { path: "/industries", changefreq: "weekly", priority: "0.9" },
  { path: "/about", changefreq: "monthly", priority: "0.8" },
  { path: "/careers", changefreq: "weekly", priority: "0.8" },
  { path: "/blog", changefreq: "weekly", priority: "0.8" },
  { path: "/contact", changefreq: "monthly", priority: "0.8" },
  { path: "/why-choose-us", changefreq: "monthly", priority: "0.7" },
  { path: "/technology", changefreq: "monthly", priority: "0.7" },
  { path: "/training-recruitment", changefreq: "monthly", priority: "0.7" },
  { path: "/compliance", changefreq: "monthly", priority: "0.7" },
  { path: "/faq", changefreq: "monthly", priority: "0.7" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
] as const;

export const NOINDEX_ROUTE_PREFIXES = [
  "/app",
  "/login",
  "/signup",
  "/setup-admin",
  "/accept-invitation",
  "/reset-password",
  "/request-deployment",
] as const;

export const CLIENT_SERVICE_REQUEST_STAGES = [
  { key: "request_submitted", label: "Request Submitted" },
  { key: "under_review", label: "Under Review" },
  { key: "sales_executive_assigned", label: "Sales Executive Assigned" },
  { key: "requirement_discussion", label: "Requirement Discussion" },
  { key: "requirement_confirmed", label: "Requirement Confirmed" },
  { key: "deployment_request_created", label: "Deployment Request Created" },
  { key: "site_survey_scheduled", label: "Site Survey Scheduled" },
  { key: "site_survey_completed", label: "Site Survey Completed" },
  { key: "quotation_received", label: "Quotation Received" },
  { key: "quotation_accepted", label: "Quotation Accepted" },
  { key: "contract_preparation", label: "Contract Preparation" },
  { key: "contract_signing", label: "Contract Signing" },
  { key: "contract_activated", label: "Contract Activated" },
  { key: "deployment_scheduled", label: "Deployment Scheduled" },
  { key: "service_started", label: "Service Started" },
] as const;

export type ClientServiceRequestStage = (typeof CLIENT_SERVICE_REQUEST_STAGES)[number]["key"] | "cancelled";
