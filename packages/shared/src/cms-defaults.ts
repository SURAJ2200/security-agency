import { BRAND, INDUSTRY_SLUGS, INSIGHT_SLUGS, SERVICE_SLUGS } from "./constants.js";
import {
  CAREERS_EXPECTATIONS,
  CAREERS_FAQS,
  COMPLIANCE_SECTIONS,
  FAQ_CATEGORIES,
  PRIVACY_POLICY_META,
  PRIVACY_POLICY_SECTIONS,
  TECHNOLOGY_SECTIONS,
  TERMS_META,
  TERMS_SECTIONS,
  TRAINING_RECRUITMENT_SECTIONS,
  WHY_CHOOSE_US_SECTIONS,
} from "./public-content.js";
import { INDUSTRY_SEO_CATALOG, INSIGHT_SEO_CATALOG, SERVICE_SEO_CATALOG } from "./seo-catalog.js";

export type DefaultCmsSeedItem = {
  sectionType: string;
  slug: string;
  title: string;
  summary: string;
  bodyJson: Record<string, unknown>;
  status: "draft" | "published";
  displayOrder: number;
  isDemo?: boolean;
};

function slugifyQuestion(category: string, question: string, index: number): string {
  const base = `${category}-${question}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 68);
  return `${base}-${index + 1}`;
}

export function buildDefaultCmsItems(): DefaultCmsSeedItem[] {
  const items: DefaultCmsSeedItem[] = [
    {
      sectionType: "homepage",
      slug: "hero",
      title: BRAND.heroHeadline,
      summary:
        "RajCommando Security Services provides trained security personnel, dedicated field supervision and transparent workforce operations for commercial, residential and industrial sites.",
      bodyJson: {
        primaryCtaLabel: "Request a Quote",
        primaryCtaTo: "/request-deployment",
        secondaryCtaLabel: "Explore Our Services",
        secondaryCtaTo: "/services",
        imageUrl: BRAND.assets.socialOgImage,
        imageAlt: "RajCommando uniformed Indian security team stationed at a corporate office entrance",
      },
      status: "published",
      displayOrder: 1,
    },
    {
      sectionType: "homepage",
      slug: "about",
      title: "Built for operational accountability",
      summary:
        "RajCommando Security Services combines disciplined on-site personnel with structured supervision and transparent reporting. Every deployment is backed by documented rosters, attendance verification and responsive client support.",
      bodyJson: {
        imageUrl: "/images/rajcommando/03-company-operations.webp",
        imageAlt: "RajCommando operations review meeting with site attendance and inspection documentation",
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
      title: "About RajCommando",
      summary:
        "RajCommando Security Services — disciplined on-site personnel, structured supervision and transparent workforce operations.",
      bodyJson: {
        heading: "Accountable physical security operations",
        body: "We plan and deliver structured security deployments for commercial offices, residential communities, healthcare facilities, educational campuses and industrial sites. Our operations combine screened, site-inducted personnel with field supervisor inspections, verified shift attendance and dedicated client portal reporting.",
        mission:
          "Deliver dependable protection and clear operational transparency for every client site, backed by documented compliance and verifiable attendance.",
        principles:
          "We focus on consistent staffing, timely supervisor check-ins, clear incident escalation and responsive client support.",
        imageUrl: "/images/rajcommando/03-company-operations.webp",
        imageAlt: "RajCommando operations briefing and workforce oversight",
      },
      status: "published",
      displayOrder: 1,
    },
    {
      sectionType: "company_page",
      slug: "why-choose-us",
      title: "Why Choose RajCommando",
      summary: "Operational discipline backed by structured supervision and transparent workforce technology.",
      bodyJson: {
        sections: WHY_CHOOSE_US_SECTIONS,
        points: WHY_CHOOSE_US_SECTIONS.map((s) => `${s.heading}: ${s.body}`),
      },
      status: "published",
      displayOrder: 2,
    },
    {
      sectionType: "company_page",
      slug: "technology",
      title: "Workforce Operations Platform",
      summary: "Unified operational visibility across Client, Supervisor, Employee and Admin portals.",
      bodyJson: {
        sections: TECHNOLOGY_SECTIONS,
        points: TECHNOLOGY_SECTIONS.map((s) => `${s.heading}: ${s.body}`),
      },
      status: "published",
      displayOrder: 3,
    },
    {
      sectionType: "company_page",
      slug: "training-recruitment",
      title: "Training & Recruitment",
      summary: "Structured candidate selection, document verification, classroom orientation and site induction.",
      bodyJson: {
        sections: TRAINING_RECRUITMENT_SECTIONS,
        points: TRAINING_RECRUITMENT_SECTIONS.map((s) => `${s.heading}: ${s.body}`),
      },
      status: "published",
      displayOrder: 4,
    },
    {
      sectionType: "company_page",
      slug: "compliance",
      title: "Compliance & Governance",
      summary: "Responsible statutory processes, worker documentation tracking and role-restricted privacy safeguards.",
      bodyJson: {
        sections: COMPLIANCE_SECTIONS,
        points: COMPLIANCE_SECTIONS.map((s) => `${s.heading}: ${s.body}`),
      },
      status: "published",
      displayOrder: 5,
    },
    {
      sectionType: "company_page",
      slug: "careers",
      title: "Careers at RajCommando",
      summary: "Explore security guard, female security personnel, supervisor and facility support opportunities.",
      bodyJson: {
        expectations: CAREERS_EXPECTATIONS,
        faqs: CAREERS_FAQS,
      },
      status: "published",
      displayOrder: 6,
    },
    {
      sectionType: "company_page",
      slug: "contact",
      title: "Contact Us",
      summary: "Reach RajCommando sales, operations or recruitment teams.",
      bodyJson: {
        heading: "How can we help?",
        body: "Submit your inquiry for security deployment proposals, site assessments, existing client support or recruitment coordination. Share your site city, preferred shift coverage and contact number.",
      },
      status: "published",
      displayOrder: 7,
    },
    {
      sectionType: "company_page",
      slug: "privacy",
      title: "Privacy Policy",
      summary:
        "How RajCommando Security Services collects, processes, stores, and protects personal data submitted through forms, authentication portals, and optional analytics.",
      bodyJson: {
        meta: PRIVACY_POLICY_META,
        sections: PRIVACY_POLICY_SECTIONS,
        requiresLegalReview: true,
      },
      status: "draft",
      displayOrder: 8,
    },
    {
      sectionType: "company_page",
      slug: "terms",
      title: "Terms & Conditions",
      summary:
        "Website usage terms, acceptable use, intellectual property, enquiry conditions, and limitation rules for RajCommando Security Services.",
      bodyJson: {
        meta: TERMS_META,
        sections: TERMS_SECTIONS,
        requiresLegalReview: true,
      },
      status: "draft",
      displayOrder: 9,
    },
    {
      sectionType: "website_setting",
      slug: "site-settings",
      title: BRAND.name,
      summary: BRAND.secondaryTagline,
      bodyJson: {
        companyName: BRAND.brandName,
        legalName: BRAND.name,
        tagline: BRAND.secondaryTagline,
        headerCtaLabel: "Request a Quote",
        headerCtaTo: "/request-deployment",
        footerDescription:
          "Professional physical security personnel, field supervision and transparent workforce operations.",
      },
      status: "published",
      displayOrder: 1,
    },
    {
      sectionType: "seo",
      slug: "default-seo",
      title: BRAND.name,
      summary:
        "Professional physical security personnel, field supervision and transparent workforce operations for commercial, residential and industrial sites.",
      bodyJson: {
        ogTitle: BRAND.name,
        ogDescription: BRAND.tagline,
      },
      status: "published",
      displayOrder: 1,
    },
    {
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
    },
  ];

  // All 19 services
  SERVICE_SLUGS.forEach((slug, index) => {
    const seo = SERVICE_SEO_CATALOG[slug];
    items.push({
      sectionType: "service",
      slug,
      title: seo.title,
      summary: seo.description,
      bodyJson: {
        featured: index < 6,
        imageUrl: seo.imagePath,
        imageAlt: seo.imageAlt,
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

  // All 7 industries (matching INDUSTRY_SLUGS)
  const industryServiceFallback: Record<(typeof INDUSTRY_SLUGS)[number], string> = {
    "corporate-offices": "corporate-office-security",
    "residential-societies": "residential-security",
    healthcare: "hospital-security",
    "retail-malls": "retail-shopping-mall-security",
    warehousing: "warehouse-logistics-security",
    "industrial-estates": "industrial-factory-security",
    "education-campuses": "school-security",
  };
  INDUSTRY_SLUGS.forEach((slug, idx) => {
    const seo = INDUSTRY_SEO_CATALOG[slug];
    items.push({
      sectionType: "industry",
      slug,
      title: seo.label,
      summary: seo.description,
      bodyJson: {
        heading: seo.heading,
        imageUrl: seo.imagePath,
        imageAlt: seo.imageAlt,
        recommendedServiceSlug: industryServiceFallback[slug],
      },
      status: "published",
      displayOrder: idx + 1,
    });
  });

  // All 3 insights/blog guides
  INSIGHT_SLUGS.forEach((slug, idx) => {
    const seo = INSIGHT_SEO_CATALOG[slug];
    items.push({
      sectionType: "blog",
      slug,
      title: seo.title,
      summary: seo.description,
      bodyJson: {
        category: "Operational Guides",
        author: BRAND.name,
        imageUrl: seo.imagePath,
        imageAlt: seo.imageAlt,
        featured: true,
        body: `${seo.description}\n\nSpeak with RajCommando operations specialists through our Request a Quote or Contact workflow for property-specific guidance.`,
      },
      status: "published",
      displayOrder: idx + 1,
    });
  });

  // All FAQs from all 8 FAQ_CATEGORIES
  let faqOrder = 1;
  FAQ_CATEGORIES.forEach((cat) => {
    cat.items.forEach((entry, idx) => {
      items.push({
        sectionType: "faq",
        slug: slugifyQuestion(cat.category, entry.q, idx),
        title: entry.q,
        summary: entry.a,
        bodyJson: {
          category: cat.category,
          ...(entry.linkTo ? { linkTo: entry.linkTo } : {}),
          ...(entry.linkLabel ? { linkLabel: entry.linkLabel } : {}),
        },
        status: "published",
        displayOrder: faqOrder++,
      });
    });
  });

  // Safe draft templates for unverified disclosures (never auto-published)
  items.push(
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

  return items;
}
