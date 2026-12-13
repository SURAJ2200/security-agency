import { PUBLIC_IMAGES } from "@/components/public/PublicUI";

export type InsightSection = {
  heading: string;
  body: string;
  bullets?: string[];
  subsections?: Array<{
    heading: string;
    body: string;
  }>;
};

export type InsightArticle = {
  slug: string;
  title: string;
  category: string;
  readTime: string;
  excerpt: string;
  imageUrl: string;
  imageAlt: string;
  sections: InsightSection[];
  relatedServiceSlug: string;
  relatedServiceLabel: string;
  relatedIndustrySlug?: string;
  relatedIndustryLabel?: string;
};

export const PUBLIC_INSIGHTS_CATALOG: InsightArticle[] = [
  {
    slug: "how-to-choose-a-professional-security-services-company",
    title: "How to Choose a Professional Security Services Company",
    category: "Buyer Guide",
    readTime: "5 min read",
    excerpt:
      "Key operational questions organizations should evaluate—from personnel screening and field supervision to attendance transparency—before appointing a security partner.",
    imageUrl: PUBLIC_IMAGES.clientMeeting.src,
    imageAlt: "Client representatives reviewing security deployment plans with RajCommando operations leads",
    sections: [
      {
        heading: "Look beyond headcount pricing",
        body: "When comparing proposals for commercial or residential security guard services, hourly or monthly guard rates only tell part of the story. Long-term site reliability depends on how personnel are screened before joining, how clearly post instructions are documented, and whether field supervisors actively inspect shifts.",
        subsections: [
          {
            heading: "Why low-cost bids often create hidden operational gaps",
            body: "Unstructured staffing without planned relievers or supervision frequently leads to uncovered night posts, incomplete visitor registers, and frequent guard turnover that forces your own administration team to retrain new guards repeatedly.",
          },
        ],
      },
      {
        heading: "Core operational factors to verify",
        body: "Ask prospective security agencies how they manage day-to-day workforce accountability once guards are deployed on your premises:",
        bullets: [
          "Pre-deployment onboarding: identity verification, address documentation, and site-specific orientation (see our [Training and Recruitment standards](/training-recruitment)).",
          "Field supervision: scheduled and unscheduled supervisor visits across both daytime and overnight shifts to audit alertness, uniform standards, and logbooks.",
          "Leave and reliever planning: clear procedures for arranging trained replacements during planned leave or illness.",
          "Attendance and reporting: verifiable records of shift check-ins, duty rosters, and documented incident escalation.",
          "Regulatory documentation: transparent discussion of state licensing and statutory compliance applicable to your contract ([Compliance overview](/compliance)).",
        ],
      },
      {
        heading: "Aligning expectations from day one",
        body: "Before signing an agreement, walk the property with the agency's operations team to define gate responsibilities, shift timings, and escalation contacts. Review our [Corporate Office Security](/services/corporate-office-security) or [Security Risk Assessments](/services/security-risk-assessments) pages, or [contact our team](/contact) to schedule a site walkthrough.",
      },
    ],
    relatedServiceSlug: "corporate-office-security",
    relatedServiceLabel: "Corporate Office Security",
    relatedIndustrySlug: "corporate-offices",
    relatedIndustryLabel: "Corporate Offices",
  },
  {
    slug: "understanding-security-requirements-for-residential-societies",
    title: "Understanding Security Requirements for Residential Societies",
    category: "Residential",
    readTime: "5 min read",
    excerpt:
      "How Managing Committees and estate managers can structure main-gate screening, visitor logs and night patrols for safer gated communities.",
    imageUrl: PUBLIC_IMAGES.services.residential,
    imageAlt: "Uniformed RajCommando guard managing entry verification at a residential society gate",
    sections: [
      {
        heading: "Balancing hospitality with boundary control",
        body: "Residential communities have a unique security dynamic: gates must feel welcoming to families, senior citizens, and guests while maintaining consistent verification for delivery riders, service technicians, domestic staff, and unfamiliar vehicles.",
        subsections: [
          {
            heading: "Managing high delivery volume at apartment gates",
            body: "In multi-tower societies, dozens of courier and food deliveries arrive every hour. Separating resident-sticker lanes from visitor and delivery lanes prevents evening gate congestion while keeping entry logs accurate.",
          },
        ],
      },
      {
        heading: "Practical checkpoints for housing societies",
        body: "Effective [Residential Security](/services/residential-security) and [Housing Society & Apartment Security](/services/housing-society-apartment-security) rely on simple, repeatable routines:",
        bullets: [
          "Main-gate separation: clear lanes and boom-barrier procedures for resident vehicles versus visitors and commercial deliveries.",
          "Visitor and domestic-staff records: consistent entry logging with resident intercom or app confirmation before granting access.",
          "Move-in and contractor permits: checking estate-office permissions for interior work labor and furniture/appliance movement.",
          "Night perimeter rounds: scheduled patrols covering boundary walls, multi-level basements, pump rooms, and tower lobbies.",
          "Supervisor coordination: regular reviews between the field supervisor and the RWA or estate office.",
        ],
      },
      {
        heading: "Reviewing coverage as the community grows",
        body: "New tower handovers, festive gatherings, or renovation periods change footfall patterns. Periodic roster reviews with your [Residential Security](/industries/residential-societies) partner ensure gate staffing matches current occupancy.",
      },
    ],
    relatedServiceSlug: "residential-security",
    relatedServiceLabel: "Residential & Society Security",
    relatedIndustrySlug: "residential-societies",
    relatedIndustryLabel: "Residential Societies",
  },
  {
    slug: "what-businesses-should-consider-when-requesting-security-personnel",
    title: "What Businesses Should Consider When Requesting Security Personnel",
    category: "Planning",
    readTime: "4 min read",
    excerpt:
      "A practical checklist covering entry points, shift hours, role specialization and supervision needs before deploying guards at a commercial site.",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    imageAlt: "Security officer stationed at a commercial office reception desk",
    sections: [
      {
        heading: "Start with site layout and operating hours",
        body: "Every property has distinct entry points and peak activity windows. A single-tenant office operating nine hours a day requires a very different roster from a 24-hour logistics warehouse or multi-gate manufacturing plant.",
        subsections: [
          {
            heading: "Mapping peak traffic windows",
            body: "Identify when worker shift changes, morning office arrivals, or late-night truck dispatches occur so post instructions reflect real gate pressure rather than static assumptions.",
          },
        ],
      },
      {
        heading: "Key decisions to clarify early",
        body: "Defining these operational details upfront helps your security provider recommend the right staffing mix across [Industrial & Factory Security](/services/industrial-factory-security), [Warehouse Security](/services/warehouse-logistics-security), or commercial offices:",
        bullets: [
          "Post count and visibility: which gates, lobbies, loading bays, or patrol routes require continuous staffing.",
          "Shift duration: whether 8-hour or 12-hour rotational shifts fit your facility schedule and applicable local norms.",
          "Role requirements: [Reception & Front Desk](/services/reception-front-desk) etiquette, material gate-pass handling, or [Female Security Personnel](/services/female-security-personnel) for screening.",
          "Supervision structure: whether dedicated on-site [Security Supervisors](/services/security-supervisors) or visiting field supervisors are needed.",
        ],
      },
      {
        heading: "Using a structured site assessment",
        body: "If you are unsure of the exact guard count required, request a walkthrough via [Security Risk Assessments](/services/security-risk-assessments) or browse our [FAQ](/faq) before submitting an enquiry.",
      },
    ],
    relatedServiceSlug: "industrial-factory-security",
    relatedServiceLabel: "Industrial & Factory Security",
    relatedIndustrySlug: "industrial-estates",
    relatedIndustryLabel: "Industrial Estates",
  },
  {
    slug: "importance-of-professional-training-and-communication",
    title: "The Importance of Professional Training and Communication",
    category: "Workforce Standards",
    readTime: "4 min read",
    excerpt:
      "Why classroom induction, daily parade discipline and polite communication turn routine guarding into dependable site protection.",
    imageUrl: PUBLIC_IMAGES.training.src,
    imageAlt: "Security personnel participating in a structured classroom training session",
    sections: [
      {
        heading: "Training shapes everyday conduct",
        body: "A security guard is often the first person a visitor, patient, resident, or employee meets. How that officer speaks, checks identification, and responds during busy hours directly reflects on your organization.",
        subsections: [
          {
            heading: "Communication matters most in high-footfall environments",
            body: "In [Healthcare & Hospital Security](/services/hospital-security), [Schools](/services/school-security), and [Retail & Shopping Malls](/services/retail-shopping-mall-security), firm boundary control must always pair with calm, courteous communication.",
          },
        ],
      },
      {
        heading: "What structured induction covers",
        body: "Before site assignment, our [Training & Recruitment](/training-recruitment) orientation reinforces both practical duties and workplace demeanor:",
        bullets: [
          "Visitor etiquette and clear, respectful questioning under busy arrival conditions.",
          "Accurate maintenance of visitor, vehicle, and material movement registers.",
          "Observation skills, shift handover discipline, and immediate incident escalation.",
          "Daily parade readiness: uniform neatness, alertness, and post-order briefing.",
        ],
      },
      {
        heading: "Ongoing reinforcement on site",
        body: "Initial training works best when reinforced by field supervisors during daily briefings, shift inspections, and periodic refresher reviews tailored to each client's evolving post orders.",
      },
    ],
    relatedServiceSlug: "corporate-office-security",
    relatedServiceLabel: "Corporate Office Security",
    relatedIndustrySlug: "healthcare",
    relatedIndustryLabel: "Healthcare",
  },
  {
    slug: "understanding-the-role-of-security-supervisors",
    title: "Understanding the Role of Security Supervisors",
    category: "Operations",
    readTime: "4 min read",
    excerpt:
      "How field and site supervisors bridge daily guard operations, attendance compliance, shift handovers and client communication.",
    imageUrl: PUBLIC_IMAGES.aboutBriefing.src,
    imageAlt: "RajCommando field supervisor conducting a team briefing with security personnel",
    sections: [
      {
        heading: "Why supervision sustains quality",
        body: "Even well-trained guards perform more consistently when supported by active field supervision. Supervisors act as the operational link between on-site posts and client management—keeping standards consistent long after deployment launch.",
        subsections: [
          {
            heading: "On-site supervisors vs. visiting field supervisors",
            body: "Large factories, universities, and multi-tower townships often assign a dedicated shift supervisor on site, while smaller commercial offices or retail showrooms benefit from scheduled and surprise visits by a zone field supervisor.",
          },
        ],
      },
      {
        heading: "Core responsibilities of a supervisor",
        body: "As detailed on our [Security Supervisors](/services/security-supervisors) service page, supervisors manage:",
        bullets: [
          "Shift readiness checks: verifying attendance, uniform standards, and post-order awareness.",
          "Replacement coordination: arranging timely relievers when a guard is on leave or unwell.",
          "Register and patrol audits: reviewing gate logs, material passes, and night-round completion.",
          "Client liaison: addressing facility feedback promptly and escalating incidents with clear facts.",
        ],
      },
      {
        heading: "Clear accountability for clients",
        body: "Having a named supervisor point of contact saves facility managers from managing individual guard rosters day to day. Explore how [Our Technology](/technology) supports supervisor attendance and incident tracking.",
      },
    ],
    relatedServiceSlug: "security-supervisors",
    relatedServiceLabel: "Security Supervisors",
    relatedIndustrySlug: "warehousing",
    relatedIndustryLabel: "Warehouses & Logistics",
  },
  {
    slug: "security-personnel-requirements-for-commercial-workplaces",
    title: "Security Personnel Requirements for Commercial Workplaces",
    category: "Commercial",
    readTime: "4 min read",
    excerpt:
      "Understanding front-desk roles, contractor verification and after-hours building checks in modern offices and business parks.",
    imageUrl: PUBLIC_IMAGES.managementMeeting.src,
    imageAlt: "Security operations managers discussing workplace coverage and roster planning",
    sections: [
      {
        heading: "Adapting to modern workplace traffic",
        body: "Commercial offices host hybrid employees, client meetings, housekeeping teams, IT vendors, and courier deliveries throughout the day. [Corporate Office Security](/services/corporate-office-security) teams help keep movement orderly without slowing down business.",
        subsections: [
          {
            heading: "Coordinating reception and basement checkpoints",
            body: "Effective commercial guarding connects front-desk badge issuance with basement parking and loading-bay checks so vehicles, laptops, and vendor tools are tracked consistently from entry to exit.",
          },
        ],
      },
      {
        heading: "Key functions at commercial sites",
        body: "Well-organized office deployments typically combine reception vigilance with perimeter awareness:",
        bullets: [
          "[Reception and front-desk](/services/reception-front-desk) support for visitor badges and host confirmation.",
          "Vendor and maintenance contractor sign-in with work-permit verification.",
          "After-hours lock-up checks of conference rooms, server corridors, and exit doors.",
          "Clear incident logging for lost access cards, parking issues, or safety hazards.",
        ],
      },
      {
        heading: "Integrating physical presence with monitoring",
        body: "Combining lobby officers with [CCTV Monitoring](/services/cctv-monitoring) gives facility teams stronger visibility across multi-floor or multi-building campuses. [Request a consultation](/contact) to review your building schedule.",
      },
    ],
    relatedServiceSlug: "corporate-office-security",
    relatedServiceLabel: "Corporate Office Security",
    relatedIndustrySlug: "corporate-offices",
    relatedIndustryLabel: "Corporate Offices",
  },
  {
    slug: "information-to-prepare-before-requesting-a-security-quotation",
    title: "Information Customers Should Prepare Before Requesting a Security Quotation",
    category: "Quotation Guide",
    readTime: "4 min read",
    excerpt:
      "Preparing your site address, shift schedule, gate count and special requirements helps operations teams build an accurate, transparent proposal.",
    imageUrl: PUBLIC_IMAGES.services.warehouse,
    imageAlt: "Security officer reviewing site entry logs at an active commercial facility",
    sections: [
      {
        heading: "Why clear inputs lead to better proposals",
        body: "Accurate security quotations depend on understanding the physical layout, statutory location, and operating rhythm of your premises. Sharing a few practical details upfront speeds up assessment and helps avoid scope misunderstandings later.",
        subsections: [
          {
            heading: "How location and shift structure affect quotations",
            body: "Applicable minimum wage norms, 8-hour versus 12-hour shift patterns, and dedicated versus visiting supervision all directly shape monthly staffing proposals.",
          },
        ],
      },
      {
        heading: "Helpful details to have ready",
        body: "When filling out our [Contact form](/contact) or authenticated Request a Quote workflow, consider noting:",
        bullets: [
          "Property type and complete site address (city, state, PIN code, and campus layout).",
          "Number of entry/exit gates, lobbies, loading bays, or patrol zones.",
          "Required coverage hours (daytime only, night only, or 24x7 rotational shifts).",
          "Estimated guard and supervisor count—or indicate if you need a [Security Risk Assessment](/services/security-risk-assessments).",
          "Expected start date and special preferences such as [Female Security Personnel](/services/female-security-personnel) or CCTV console operators.",
        ],
      },
      {
        heading: "Not sure of exact numbers?",
        body: "You do not need every answer finalized before reaching out. Review our [Pricing & Quotations FAQs](/faq) or share your site location via [Contact Us](/contact) so our team can schedule a walkthrough.",
      },
    ],
    relatedServiceSlug: "industrial-factory-security",
    relatedServiceLabel: "Industrial & Factory Security",
    relatedIndustrySlug: "industrial-estates",
    relatedIndustryLabel: "Industrial Estates",
  },
  {
    slug: "understanding-cctv-monitoring-and-responsible-information-handling",
    title: "Understanding CCTV Monitoring and Responsible Information Handling",
    category: "Surveillance",
    readTime: "4 min read",
    excerpt:
      "How structured control-room observation supports on-site guards while respecting privacy, access boundaries and incident documentation.",
    imageUrl: PUBLIC_IMAGES.services.monitoring,
    imageAlt: "Trained RajCommando operator observing CCTV surveillance feeds in a control room",
    sections: [
      {
        heading: "Supporting on-site guards with visibility",
        body: "CCTV cameras work best when paired with attentive human observation and clear ground escalation. Dedicated [CCTV Monitoring](/services/cctv-monitoring) operators help spot perimeter movement, gate congestion, or blind-zone alerts and coordinate immediately with guards on patrol.",
        subsections: [
          {
            heading: "Real-time coordination at warehouses and large estates",
            body: "At [Warehouses & Logistics hubs](/industries/warehousing) and large housing societies, a single operator watching camera banks can alert roving night guards to investigate boundary gates or loading bays immediately.",
          },
        ],
      },
      {
        heading: "Principles of responsible monitoring",
        body: "Professional surveillance operations follow disciplined documentation and privacy practices:",
        bullets: [
          "Authorized observation: control-room access limited to designated personnel.",
          "Timestamped incident logs: recording factual observations rather than guesswork.",
          "Immediate ground coordination: alerting site supervisors or gate guards when anomalies occur.",
          "Client-governed retention: footage storage and clip sharing remain strictly under client policies and authorized contacts.",
        ],
      },
      {
        heading: "Practical value for multi-zone sites",
        body: "For warehouses, campuses, and large residential estates, structured monitoring helps extend awareness across wide perimeters. Learn more about our privacy approach in our [Privacy Policy](/privacy).",
      },
    ],
    relatedServiceSlug: "cctv-monitoring",
    relatedServiceLabel: "CCTV & Site Monitoring",
    relatedIndustrySlug: "warehousing",
    relatedIndustryLabel: "Warehouses & Logistics",
  },
  {
    slug: "planning-event-security-and-crowd-management",
    title: "Planning Event Security and Venue Crowd Management",
    category: "Event Security",
    readTime: "4 min read",
    excerpt:
      "How organizers can plan entry screening, guest pass checks, backstage access control, and supervisor coordination for corporate and public events.",
    imageUrl: PUBLIC_IMAGES.professionalGuard.src,
    imageAlt: "RajCommando security personnel coordinating venue entry and crowd management",
    sections: [
      {
        heading: "Why early event planning prevents gate bottlenecks",
        body: "Corporate conferences, trade exhibitions, college annual functions, and community gatherings experience concentrated arrival waves. Without clearly mapped entry lanes and pass checkpoints, even a modest guest list can cause lobby congestion and unverified backstage access.",
        subsections: [
          {
            heading: "Separating setup, live event, and teardown shifts",
            body: "Vendor equipment movement during pre-event setup and post-event teardown often carries higher equipment risk than the main program itself. Planning shift coverage across all three phases prevents gaps.",
          },
        ],
      },
      {
        heading: "Essential checkpoints for venue security",
        body: "When arranging [Event Security Services](/services/event-security), organizers and venue managers should define:",
        bullets: [
          "Entry & pass verification: separating general attendee queues from VIP, speaker, and vendor check-in counters.",
          "Male and female screening lanes: assigning [Female Security Personnel](/services/female-security-personnel) alongside male guards where bag checks apply.",
          "Restricted zone control: guarding green rooms, AV control consoles, and backstage corridors.",
          "Emergency exit readiness: keeping fire doors and ambulance access routes unobstructed throughout the event.",
          "On-site supervisor liaison: naming a lead [Security Supervisor](/services/security-supervisors) to coordinate directly with the event manager.",
        ],
      },
      {
        heading: "Preparing for your event enquiry",
        body: "Share your venue address, event dates, expected headcount, and gate layout via our [Contact page](/contact) at least 7–14 days before the event so our team can schedule a walkthrough and recommend post coverage.",
      },
    ],
    relatedServiceSlug: "event-security",
    relatedServiceLabel: "Event Security Services",
    relatedIndustrySlug: "corporate-offices",
    relatedIndustryLabel: "Corporate Offices",
  },
];

export function findInsightArticle(slug?: string): InsightArticle | undefined {
  if (!slug) return undefined;
  return PUBLIC_INSIGHTS_CATALOG.find((a) => a.slug === slug);
}
