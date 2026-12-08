export const BRAND = {
  name: "SentriCore Security & Integrated Services",
  shortName: "SentriCore",
  tagline: "Smarter Security. Stronger Protection.",
  heroHeadline: "Your Safety. Our Responsibility. Powered by Technology.",
  heroSupport:
    "Professional security personnel, intelligent workforce management and complete operational transparency for businesses, institutions and communities.",
  colors: {
    midnightNavy: "#081426",
    royalBlue: "#2563EB",
    premiumGold: "#D4AF37",
    cloudWhite: "#F8FAFC",
    slateGray: "#64748B",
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
