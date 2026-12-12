import { SERVICE_SLUGS } from "@sentricore/shared";
import { db, id, nowIso, pool } from "./index.js";

if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
  console.error("Refusing to run local CMS population in production/Vercel environment.");
  process.exit(1);
}

type CmsSeedItem = {
  sectionType: string;
  slug: string;
  title: string;
  summary: string;
  bodyJson: Record<string, unknown>;
  status?: "draft" | "published";
  displayOrder?: number;
  isDemo?: boolean;
};

const SERVICE_DESCRIPTIONS: Record<string, { title: string; summary: string; image: string }> = {
  "corporate-office-security": {
    title: "Corporate Office Security",
    summary:
      "Front-desk reception personnel, access control, visitor management and lobby security for commercial workplaces.",
    image: "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=80",
  },
  "residential-security": {
    title: "Residential Security",
    summary:
      "Gate management, perimeter patrols and visitor verification for housing societies and gated communities.",
    image: "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=800&q=80",
  },
  "industrial-factory-security": {
    title: "Industrial & Factory Security",
    summary:
      "Material movement checks, shift-change gate control and perimeter guarding for manufacturing facilities.",
    image: "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=800&q=80",
  },
  "hospital-security": {
    title: "Healthcare & Hospital Security",
    summary:
      "Calm crowd coordination, emergency bay access control and 24-hour ward perimeter support.",
    image: "https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=800&q=80",
  },
  "retail-shopping-mall-security": {
    title: "Retail & Commercial Security",
    summary:
      "Loss prevention presence, customer assistance and parking area patrols for retail stores and malls.",
    image: "https://images.unsplash.com/photo-1519567241046-7f570eee3ce6?auto=format&fit=crop&w=800&q=80",
  },
  "cctv-monitoring": {
    title: "CCTV & Site Monitoring",
    summary:
      "Structured surveillance monitoring, incident logging and escalation coordination alongside on-site guards.",
    image: "https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=800&q=80",
  },
};

const SEED_ITEMS: CmsSeedItem[] = [
  {
    sectionType: "homepage",
    slug: "hero",
    title: "Protecting people. Securing businesses.",
    summary:
      "SentriCore provides trained security personnel, dedicated field supervision and transparent workforce operations for commercial, residential and industrial sites.",
    bodyJson: {
      primaryCtaLabel: "Request a Quote",
      primaryCtaTo: "/request-deployment",
      secondaryCtaLabel: "Explore Our Services",
      secondaryCtaTo: "/services",
      imageUrl: "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80",
      imageAlt: "Commercial corporate office property protected by SentriCore security operations",
    },
    status: "published",
    displayOrder: 1,
  },
  {
    sectionType: "homepage",
    slug: "about",
    title: "Built for operational accountability",
    summary:
      "SentriCore Security & Integrated Services combines disciplined on-site personnel with structured supervision and transparent reporting. Every deployment is backed by documented rosters, attendance verification and responsive client support.",
    bodyJson: {
      imageUrl: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1000&q=80",
      imageAlt: "Modern corporate office lobby managed with structured visitor access and reception security",
      highlights: [
        "Verified background & onboarding records",
        "Structured shift & patrol oversight",
        "Clear client & supervisor communication",
        "Dedicated service replacement coordination",
      ],
    },
    status: "published",
    displayOrder: 2,
  },
  {
    sectionType: "company_page",
    slug: "about",
    title: "About SentriCore",
    summary:
      "SentriCore Security & Integrated Services — disciplined on-site personnel, structured supervision and transparent workforce operations.",
    bodyJson: {
      heading: "Accountable physical security operations",
      body: "We plan and deliver structured security deployments for commercial offices, residential communities, healthcare facilities, educational campuses and industrial sites. Our operations combine screened, site-inducted personnel with field supervisor inspections, verified shift attendance and dedicated client portal reporting.",
      mission:
        "Deliver dependable protection and clear operational transparency for every client site, backed by documented compliance and verifiable attendance.",
      principles:
        "We focus on consistent staffing, timely supervisor check-ins, clear incident escalation and responsive client support.",
    },
    status: "published",
    displayOrder: 1,
  },
  {
    sectionType: "company_page",
    slug: "why-choose-us",
    title: "Why Choose SentriCore",
    summary: "Operational discipline backed by transparent workforce technology.",
    bodyJson: {
      points: [
        "Structured candidate screening, verification and role-based induction",
        "Dedicated field supervision and scheduled site inspections",
        "Geofenced shift attendance and replacement coordination",
        "Dedicated client, supervisor and employee operational portals",
      ],
    },
    status: "published",
    displayOrder: 2,
  },
  {
    sectionType: "company_page",
    slug: "technology",
    title: "Workforce Operations Platform",
    summary: "Unified visibility across Client, Supervisor, Employee and Admin portals.",
    bodyJson: {
      points: [
        "Verified shift attendance with configurable site geofence checks",
        "Digital duty rosters, leave and replacement workflows",
        "Structured incident reporting and supervisor escalation",
        "Authorized client dashboard for deployment and billing transparency",
      ],
    },
    status: "published",
    displayOrder: 3,
  },
  {
    sectionType: "company_page",
    slug: "training-recruitment",
    title: "Training & Recruitment",
    summary: "Structured preparation from application screening to site deployment.",
    bodyJson: {
      points: [
        "Application screening, interview and required background verification",
        "Access control, visitor management and site conduct orientation",
        "Emergency awareness, incident logging and reporting procedures",
        "Ongoing supervisor evaluations and refresher briefings",
      ],
    },
    status: "published",
    displayOrder: 4,
  },
  {
    sectionType: "company_page",
    slug: "compliance",
    title: "Compliance & Governance",
    summary: "Documented statutory processes and role-restricted record handling.",
    bodyJson: {
      points: [
        "Structured employee verification and onboarding documentation",
        "Role-based access controls protecting confidential records",
        "Audit trails across attendance, deployments and client approvals",
        "Statutory and licensing disclosures published only upon verification",
      ],
    },
    status: "published",
    displayOrder: 5,
  },
  {
    sectionType: "company_page",
    slug: "privacy",
    title: "Privacy Policy",
    summary: "Draft policy pending legal review prior to production publication.",
    bodyJson: {
      body: "SentriCore processes account, operational and attendance data for legitimate workforce management and service delivery purposes. Sensitive identity documents are stored only when necessary and access is strictly role-restricted.",
      requiresLegalReview: true,
    },
    status: "draft",
    displayOrder: 6,
  },
  {
    sectionType: "company_page",
    slug: "terms",
    title: "Terms & Conditions",
    summary: "Draft terms pending legal review prior to production publication.",
    bodyJson: {
      body: "Use of the SentriCore platform and service enquiry workflows is subject to formal quotation acceptance and executed client contracts.",
      requiresLegalReview: true,
    },
    status: "draft",
    displayOrder: 7,
  },
  {
    sectionType: "website_setting",
    slug: "site-settings",
    title: "SentriCore Security & Integrated Services",
    summary: "Smarter Security. Stronger Protection.",
    bodyJson: {
      companyName: "SentriCore",
      legalName: "SentriCore Security & Integrated Services",
      tagline: "Smarter Security. Stronger Protection.",
      headerCtaLabel: "Request a Quote",
      headerCtaTo: "/request-deployment",
      footerDescription: "Professional physical security personnel and transparent workforce operations.",
    },
    status: "published",
    displayOrder: 1,
  },
  {
    sectionType: "seo",
    slug: "default-seo",
    title: "SentriCore Security & Integrated Services",
    summary:
      "Professional physical security personnel, field supervision and transparent workforce operations for commercial, residential and industrial sites.",
    bodyJson: {
      ogTitle: "SentriCore Security & Integrated Services",
      ogDescription: "Protecting people. Securing businesses.",
    },
    status: "published",
    displayOrder: 1,
  },
];

// Add all 19 services
SERVICE_SLUGS.forEach((slug, index) => {
  const preset = SERVICE_DESCRIPTIONS[slug];
  const title =
    preset?.title ||
    slug
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  SEED_ITEMS.push({
    sectionType: "service",
    slug,
    title,
    summary:
      preset?.summary ||
      `Structured ${title.toLowerCase()} operations with screened personnel, supervisor oversight and clear site reporting.`,
    bodyJson: {
      featured: index < 6,
      imageUrl: preset?.image || "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=80",
      imageAlt: `${title} service coverage`,
      benefits: [
        "Screened and site-inducted security personnel",
        "Dedicated field supervisor inspections and shift handover checks",
        "Digital attendance verification and incident escalation",
      ],
      responsibilities: [
        "Entry and exit access control and visitor verification",
        "Scheduled perimeter and interior patrol rounds",
        "Daily shift log maintenance and incident reporting",
      ],
      process: [
        "Submit site requirements and shift schedule",
        "On-site security assessment and manpower planning",
        "Quotation approval, contract confirmation and deployment",
      ],
    },
    status: "published",
    displayOrder: index + 1,
  });
});

// Add industries
[
  {
    slug: "corporate-offices",
    title: "Corporate Offices",
    summary: "Professional lobby presence, contractor badge checks, after-hours floor sweeps and executive visitor handling.",
    roles: ["Front-desk security officers", "Access control specialists", "Site security supervisors"],
    serviceSlug: "corporate-office-security",
  },
  {
    slug: "residential-properties",
    title: "Residential Properties",
    summary: "Disciplined gate control, delivery verification, resident assistance and scheduled night perimeter rounds.",
    roles: ["Main gate security guards", "Patrol officers", "Female security personnel"],
    serviceSlug: "residential-security",
  },
  {
    slug: "healthcare",
    title: "Healthcare",
    summary: "De-escalation trained officers for emergency departments, visitor hour enforcement and pharmacy access protection.",
    roles: ["Hospital security officers", "Emergency bay coordinators", "Shift supervisors"],
    serviceSlug: "hospital-security",
  },
  {
    slug: "retail",
    title: "Retail & Malls",
    summary: "Visible storefront deterrence, back-of-house inventory checks and coordinated emergency evacuation support.",
    roles: ["Floor security officers", "Receiving dock guards", "Mall patrol supervisors"],
    serviceSlug: "retail-shopping-mall-security",
  },
  {
    slug: "warehouses",
    title: "Warehouses & Logistics",
    summary: "Vehicle seal inspection, gate pass reconciliation, loading bay supervision and perimeter vigilance.",
    roles: ["Gatehouse guards", "Dispatch verification officers", "Night patrol teams"],
    serviceSlug: "warehouse-logistics-security",
  },
  {
    slug: "industrial-facilities",
    title: "Industrial Facilities",
    summary: "Strict PPE and contractor entry compliance, material register audits and multi-shift plant protection.",
    roles: ["Plant gate officers", "Perimeter patrol guards", "Field supervisors"],
    serviceSlug: "industrial-factory-security",
  },
  {
    slug: "educational-institutions",
    title: "Educational Institutions",
    summary: "Campus boundary monitoring, student drop-off safety, hostel access control and event crowd management.",
    roles: ["Campus gate guards", "Hostel security personnel", "Event security teams"],
    serviceSlug: "school-security",
  },
].forEach((ind, idx) => {
  SEED_ITEMS.push({
    sectionType: "industry",
    slug: ind.slug,
    title: ind.title,
    summary: ind.summary,
    bodyJson: {
      roles: ind.roles,
      recommendedServiceSlug: ind.serviceSlug,
    },
    status: "published",
    displayOrder: idx + 1,
  });
});

// Add FAQs
[
  {
    slug: "how-to-request-security",
    title: "How do I request security personnel for my site?",
    summary:
      "Use our Request a Quote form or submit your site requirements directly. Our operations team reviews your location, shift schedule and staffing needs before conducting a site assessment.",
  },
  {
    slug: "guards-and-supervisors",
    title: "Do you provide both security guards and site supervisors?",
    summary:
      "Yes. Deployments can include trained security guards, female security personnel where required, and dedicated field supervisors who conduct site inspections and coordinate replacements.",
  },
  {
    slug: "attendance-and-shift-coverage",
    title: "How does SentriCore handle attendance and shift coverage?",
    summary:
      "Assigned personnel mark shift attendance through verified check-in workflows, while supervisors and clients can monitor coverage status and incident reports through their portals.",
  },
  {
    slug: "careers-application-process",
    title: "How can job seekers apply for security positions?",
    summary:
      "Visit our Careers page to view current openings and submit an application. All candidates undergo screening and verification before onboarding and site assignment.",
  },
].forEach((faq, idx) => {
  SEED_ITEMS.push({
    sectionType: "faq",
    slug: faq.slug,
    title: faq.title,
    summary: faq.summary,
    bodyJson: { category: "General" },
    status: "published",
    displayOrder: idx + 1,
  });
});

// Add Navigation & Footer
SEED_ITEMS.push({
  sectionType: "navigation",
  slug: "header-nav",
  title: "Primary Header Navigation",
  summary: "Main public header menu items",
  bodyJson: {
    items: [
      { label: "Home", to: "/" },
      { label: "About Us", to: "/about" },
      { label: "Services", to: "/services", hasDropdown: true },
      { label: "Industries", to: "/industries" },
      { label: "Careers", to: "/careers" },
      { label: "Contact", to: "/contact" },
    ],
  },
  status: "published",
  displayOrder: 1,
});

// Add Draft-only placeholders for sensitive/unverified business items
SEED_ITEMS.push(
  {
    sectionType: "leadership",
    slug: "leadership-template",
    title: "Operations Leadership (Requires Approval)",
    summary: "Replace with verified leadership member details before publishing.",
    bodyJson: { designation: "Director of Operations", bio: "" },
    status: "draft",
    displayOrder: 1,
  },
  {
    sectionType: "testimonial",
    slug: "client-testimonial-template",
    title: "Authorized Client Feedback (Requires Approval)",
    summary: "Add verified client-approved testimonial before publishing.",
    bodyJson: { authorName: "", organization: "", designation: "" },
    status: "draft",
    displayOrder: 1,
  },
  {
    sectionType: "certification",
    slug: "psara-licence-template",
    title: "PSARA Licence Record (Requires Approval)",
    summary: "Enter verified state PSARA licence number and issuing authority before publishing.",
    bodyJson: { licenceNumber: "", authority: "", validUntil: "" },
    status: "draft",
    displayOrder: 1,
  },
);

async function populate() {
  let inserted = 0;
  for (const item of SEED_ITEMS) {
    const res = await db.prepare(
      `INSERT INTO cms_items (id, section_type, slug, title, summary, body_json, is_demo, display_order, status, version_number, published_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(section_type, slug) DO NOTHING`,
    ).run(
      id("cms_"),
      item.sectionType,
      item.slug,
      item.title,
      item.summary,
      JSON.stringify(item.bodyJson),
      item.isDemo ? 1 : 0,
      item.displayOrder ?? 0,
      item.status ?? "draft",
      item.status === "published" ? nowIso() : null,
      nowIso(),
    );
    if (res.changes > 0) inserted += 1;
  }
  console.log(`CMS population complete: ${inserted} new records added (existing records preserved).`);
  await pool.end();
}

populate().catch((err) => {
  console.error("CMS population failed:", err);
  process.exit(1);
});
