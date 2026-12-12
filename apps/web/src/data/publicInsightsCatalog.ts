import { PUBLIC_IMAGES } from "@/components/public/PublicUI";

export type InsightArticle = {
  slug: string;
  title: string;
  category: string;
  readTime: string;
  excerpt: string;
  imageUrl: string;
  imageAlt: string;
  sections: Array<{
    heading: string;
    body: string;
    bullets?: string[];
  }>;
  relatedServiceSlug: string;
  relatedServiceLabel: string;
};

export const PUBLIC_INSIGHTS_CATALOG: InsightArticle[] = [
  {
    slug: "how-to-choose-a-professional-security-services-company",
    title: "How to Choose a Professional Security Services Company",
    category: "Buyer Guide",
    readTime: "4 min read",
    excerpt:
      "Key operational questions organizations should evaluate—from personnel screening and field supervision to attendance transparency—before appointing a security partner.",
    imageUrl: PUBLIC_IMAGES.clientMeeting.src,
    imageAlt: "Client representatives reviewing security deployment plans with RajForce operations leads",
    sections: [
      {
        heading: "Look beyond headcount pricing",
        body: "When comparing security proposals, hourly or monthly guard rates only tell part of the story. Long-term site reliability depends on how personnel are screened before joining, how clearly post instructions are documented and whether field supervisors actively inspect shifts.",
      },
      {
        heading: "Core operational factors to verify",
        body: "Ask prospective agencies how they manage day-to-day workforce accountability once guards are deployed on your premises:",
        bullets: [
          "Pre-deployment onboarding: identity verification, background documentation and site-specific orientation.",
          "Field supervision: scheduled and unscheduled supervisor visits to check alertness, uniform standards and logbooks.",
          "Leave and reliever planning: clear procedures for arranging trained replacements during planned leave or illness.",
          "Attendance and reporting: transparent records of shift check-ins, duty rosters and incident escalation.",
        ],
      },
      {
        heading: "Aligning expectations from day one",
        body: "Before signing an agreement, walk the property with the agency's operations team to define gate responsibilities, shift timings and escalation contacts. Clear post orders prevent misunderstandings and ensure consistent service delivery.",
      },
    ],
    relatedServiceSlug: "corporate-office-security",
    relatedServiceLabel: "Corporate Office Security",
  },
  {
    slug: "understanding-security-requirements-for-residential-societies",
    title: "Understanding Security Requirements for Residential Societies",
    category: "Residential",
    readTime: "4 min read",
    excerpt:
      "How Managing Committees and estate managers can structure main-gate screening, visitor logs and night patrols for safer gated communities.",
    imageUrl: PUBLIC_IMAGES.services.residential,
    imageAlt: "Uniformed RajForce guard managing entry verification at a residential society gate",
    sections: [
      {
        heading: "Balancing hospitality with boundary control",
        body: "Residential communities have a unique security dynamic: gates must feel welcoming to residents and guests while maintaining consistent verification for deliveries, service technicians and unfamiliar vehicles.",
      },
      {
        heading: "Practical checkpoints for housing societies",
        body: "Effective residential security relies on simple, repeatable routines rather than ad-hoc rules:",
        bullets: [
          "Main-gate separation: clear lanes or procedures for resident vehicles versus visitors and commercial deliveries.",
          "Visitor and domestic-staff records: consistent entry logging with resident confirmation before granting access.",
          "Night perimeter rounds: scheduled walks covering boundary walls, basement parking, stairwells and utility rooms.",
          "Supervisor coordination: regular reviews between the security supervisor and RWA or estate office.",
        ],
      },
      {
        heading: "Reviewing coverage as the community grows",
        body: "New tower handovers, festive gatherings or renovation periods change footfall patterns. Periodic roster reviews ensure gate staffing matches current occupancy.",
      },
    ],
    relatedServiceSlug: "residential-security",
    relatedServiceLabel: "Residential & Society Security",
  },
  {
    slug: "what-businesses-should-consider-when-requesting-security-personnel",
    title: "What Businesses Should Consider When Requesting Security Personnel",
    category: "Planning",
    readTime: "3 min read",
    excerpt:
      "A practical checklist covering entry points, shift hours, role specialization and supervision needs before deploying guards at a commercial site.",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    imageAlt: "Security officer stationed at a commercial office reception desk",
    sections: [
      {
        heading: "Start with site layout and operating hours",
        body: "Every property has distinct entry points and peak activity windows. A single-tenant office operating nine hours a day requires a very different roster from a 24-hour logistics warehouse or multi-gate manufacturing plant.",
      },
      {
        heading: "Key decisions to clarify early",
        body: "Defining these operational details upfront helps your security provider recommend the right staffing mix:",
        bullets: [
          "Post count and visibility: which gates, lobbies, loading bays or patrol routes require continuous staffing.",
          "Shift duration: whether 8-hour or 12-hour rotational shifts best fit your facility schedule and local norms.",
          "Role requirements: front-desk visitor etiquette, material gate-pass handling, or female personnel for screening.",
          "Supervision structure: whether on-site shift supervisors or regular visiting field supervisors are needed.",
        ],
      },
      {
        heading: "Using a site assessment",
        body: "If you are unsure of the exact guard count required, request an on-site walkthrough so operations specialists can map blind spots, entry bottlenecks and handover requirements.",
      },
    ],
    relatedServiceSlug: "industrial-factory-security",
    relatedServiceLabel: "Industrial & Factory Security",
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
        body: "A security guard is often the first person a visitor, patient, resident or employee meets. How that officer speaks, checks identification and responds during busy hours directly reflects on your organization.",
      },
      {
        heading: "What structured induction covers",
        body: "Before site assignment, professional training reinforces both practical duties and workplace demeanor:",
        bullets: [
          "Visitor etiquette and clear, respectful communication under pressure.",
          "Accurate maintenance of visitor, vehicle and material movement registers.",
          "Observation skills, shift handover discipline and emergency escalation.",
          "Daily parade readiness: uniform neatness, alertness and post briefing.",
        ],
      },
      {
        heading: "Ongoing reinforcement on site",
        body: "Initial training works best when reinforced by field supervisors during daily briefings and routine site inspections.",
      },
    ],
    relatedServiceSlug: "corporate-office-security",
    relatedServiceLabel: "Corporate Office Security",
  },
  {
    slug: "understanding-the-role-of-security-supervisors",
    title: "Understanding the Role of Security Supervisors",
    category: "Operations",
    readTime: "3 min read",
    excerpt:
      "How field and site supervisors bridge daily guard operations, attendance compliance, shift handovers and client communication.",
    imageUrl: PUBLIC_IMAGES.aboutBriefing.src,
    imageAlt: "RajForce field supervisor conducting a team briefing with security personnel",
    sections: [
      {
        heading: "Why supervision sustains quality",
        body: "Even well-trained guards perform more consistently when supported by active field supervision. Supervisors act as the operational link between on-site posts and client management.",
      },
      {
        heading: "Core responsibilities of a supervisor",
        body: "Depending on site size, supervision may be dedicated on-site or structured through regular field visits:",
        bullets: [
          "Shift readiness checks: verifying attendance, uniform standards and post-order awareness.",
          "Replacement coordination: arranging timely relievers when a guard is unavailable.",
          "Register and patrol audits: reviewing gate logs and night-round completion.",
          "Client liaison: addressing feedback promptly and escalating incidents with clear facts.",
        ],
      },
      {
        heading: "Clear accountability for clients",
        body: "Having a named supervisor point of contact saves facility managers from managing individual guard rosters day to day.",
      },
    ],
    relatedServiceSlug: "warehouse-logistics-security",
    relatedServiceLabel: "Warehouse & Logistics Security",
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
        body: "Commercial offices host hybrid employees, client meetings, housekeeping teams, IT vendors and courier deliveries throughout the day. Security personnel help keep movement orderly without slowing down business.",
      },
      {
        heading: "Key functions at commercial sites",
        body: "Well-organized office deployments typically combine reception vigilance with perimeter awareness:",
        bullets: [
          "Reception and turnstile support for visitor badges and host confirmation.",
          "Vendor and maintenance contractor sign-in with work-permit verification.",
          "After-hours lock-up checks of conference rooms, server corridors and exit doors.",
          "Clear incident logging for lost access cards, parking issues or safety hazards.",
        ],
      },
      {
        heading: "Integrating physical presence with monitoring",
        body: "Combining lobby officers with control-room CCTV observation gives facility teams stronger visibility across multi-floor or multi-building campuses.",
      },
    ],
    relatedServiceSlug: "corporate-office-security",
    relatedServiceLabel: "Corporate Office Security",
  },
  {
    slug: "information-to-prepare-before-requesting-a-security-quotation",
    title: "Information Customers Should Prepare Before Requesting a Security Quotation",
    category: "Quotation Guide",
    readTime: "3 min read",
    excerpt:
      "Preparing your site address, shift schedule, gate count and special requirements helps operations teams build an accurate, transparent proposal.",
    imageUrl: PUBLIC_IMAGES.services.warehouse,
    imageAlt: "Security officer reviewing site entry logs at an active commercial facility",
    sections: [
      {
        heading: "Why clear inputs lead to better proposals",
        body: "Accurate security quotations depend on understanding the physical layout and operating rhythm of your premises. Sharing a few practical details upfront speeds up assessment and avoids surprises later.",
      },
      {
        heading: "Helpful details to have ready",
        body: "When filling out a deployment or quotation request, consider noting:",
        bullets: [
          "Property type and complete site address (city, PIN code and campus layout).",
          "Number of entry/exit gates, lobbies, loading bays or patrol zones.",
          "Required coverage hours (daytime only, night only, or 24x7 rotational shifts).",
          "Estimated guard and supervisor count—or indicate if you need consultation.",
          "Expected start date and any special preferences such as female personnel or CCTV monitoring.",
        ],
      },
      {
        heading: "Not sure of exact numbers?",
        body: "You do not need every answer finalized before reaching out. Our operations team conducts a structured assessment and recommends post-wise staffing.",
      },
    ],
    relatedServiceSlug: "industrial-factory-security",
    relatedServiceLabel: "Industrial & Factory Security",
  },
  {
    slug: "understanding-cctv-monitoring-and-responsible-information-handling",
    title: "Understanding CCTV Monitoring and Responsible Information Handling",
    category: "Surveillance",
    readTime: "4 min read",
    excerpt:
      "How structured control-room observation supports on-site guards while respecting privacy, access boundaries and incident documentation.",
    imageUrl: PUBLIC_IMAGES.services.monitoring,
    imageAlt: "Trained RajForce operator observing CCTV surveillance feeds in a control room",
    sections: [
      {
        heading: "Supporting on-site guards with visibility",
        body: "CCTV cameras work best when paired with attentive human observation and clear escalation. Control-room operators help spot perimeter movement, gate congestion or blind-zone alerts and coordinate immediately with guards on the ground.",
      },
      {
        heading: "Principles of responsible monitoring",
        body: "Professional surveillance operations follow disciplined documentation and privacy practices:",
        bullets: [
          "Authorized observation: control-room access limited to designated personnel.",
          "Timestamped incident logs: recording factual observations rather than guesswork.",
          "Immediate ground coordination: alerting site supervisors or gate guards when anomalies occur.",
          "Client-governed retention: footage storage and sharing follow the client organization's policies.",
        ],
      },
      {
        heading: "Practical value for multi-zone sites",
        body: "For warehouses, campuses and large residential estates, structured monitoring helps extend awareness across wide perimeters without overstaffing.",
      },
    ],
    relatedServiceSlug: "cctv-monitoring",
    relatedServiceLabel: "CCTV & Site Monitoring",
  },
];

export function findInsightArticle(slug?: string): InsightArticle | undefined {
  if (!slug) return undefined;
  return PUBLIC_INSIGHTS_CATALOG.find((a) => a.slug === slug);
}
