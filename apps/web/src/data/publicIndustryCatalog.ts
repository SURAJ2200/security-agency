import { PUBLIC_IMAGES } from "@/components/public/PublicUI";

export type IndustryProfile = {
  id: string;
  slug: string;
  label: string;
  requestIndustry: string;
  heading: string;
  imageUrl: string;
  imageAlt: string;
  introduction: string;
  operationalChallenges: string[];
  commonRequirements: string[];
  serviceCoverage: string[];
  roles: string[];
  benefits: string[];
  visitorAndAccessNotes: string;
  incidentCoordinationNotes: string;
  deploymentRequirements: string[];
  safetyConsiderations: string[];
  faqs: Array<{ q: string; a: string }>;
  recommendedServices: Array<{ slug: string; title: string }>;
  serviceSlug: string;
};

export function recommendedServiceTitle(industry: IndustryProfile) {
  return industry.recommendedServices.find(service => service.slug === industry.serviceSlug)?.title
    || industry.serviceSlug.replaceAll("-", " ");
}

export const PUBLIC_INDUSTRY_CATALOG: IndustryProfile[] = [
  {
    id: "corporate",
    slug: "corporate-offices",
    label: "Corporate Offices",
    requestIndustry: "Corporate Office",
    heading: "Corporate Office & Commercial Workplace Security",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    imageAlt: "Uniformed RajCommando security officer managing reception and visitor access in a corporate lobby",
    introduction:
      "Commercial towers, IT parks, and corporate offices require security teams that balance welcoming front-desk hospitality with consistent access discipline. RajCommando deploys presentable, well-spoken officers trained to manage visitor registration, contractor badges, employee entry lanes, and after-hours floor checks without disrupting daily office operations.",
    operationalChallenges: [
      "Peak-hour arrival congestion across turnstiles, elevators, and basement parking ramps",
      "Coordinating third-party IT/facility vendors, courier riders, and interview candidates safely",
      "Protecting sensitive workspaces, server corridors, and conference floors after office hours",
    ],
    commonRequirements: [
      "Controlled lobby, reception, and turnstile entry management",
      "Visitor, courier, and third-party vendor pass verification",
      "Basement parking and loading-bay vehicle movement checks",
      "After-hours floor sweeps and lock-up verification",
    ],
    serviceCoverage: [
      "Front-desk security officers & reception coordination",
      "Access-card and visitor log administration",
      "Day and night rotational shift coverage",
      "Field supervisor inspections & leave replacement support",
    ],
    roles: [
      "Front-desk security officers",
      "Access control specialists",
      "Site security supervisors",
      "Night-shift lobby & patrol guards",
    ],
    benefits: [
      "Courteous, uniform-compliant presence suited to corporate environments",
      "Accurate daily visitor and material movement registers",
      "Single-point supervisor coordination with office administration",
    ],
    visitorAndAccessNotes:
      "Front-desk officers verify visitor appointments against host confirmation, issue temporary visitor passes, log vendor work permits, and restrict unescorted entry into employee work bays.",
    incidentCoordinationNotes:
      "Any access irregularity, lost ID card, parking issue, or safety hazard is logged immediately in the shift register, escalated to the field supervisor, and shared with your office administration lead.",
    deploymentRequirements: [
      "Finalized lobby, turnstile, and basement post instructions signed off with office admin",
      "Access rules for after-hours employee entry and weekend maintenance contractors",
      "Designated escalation contacts within HR, administration, and building management",
    ],
    safetyConsiderations: [
      "Emergency assembly-point awareness and clear stairwell/exit-door checks",
      "Basement traffic-lane guidance during morning and evening rush hours",
      "After-hours check of unattended electrical equipment or unlocked server rooms",
    ],
    faqs: [
      {
        q: "Can RajCommando provide front-desk security staff fluent in English and Hindi?",
        a: "Yes. Front-desk corporate assignments match communication and visitor-handling expectations agreed during requirement review.",
      },
      {
        q: "How do guards coordinate with building management in multi-tenant towers?",
        a: "Post orders distinguish tenant reception duties from common-area lobby/basement rules so teams coordinate smoothly with tower facility staff.",
      },
    ],
    recommendedServices: [
      { slug: "corporate-office-security", title: "Corporate Office Security" },
      { slug: "reception-front-desk", title: "Reception & Front Desk" },
      { slug: "cctv-monitoring", title: "CCTV & Site Monitoring" },
    ],
    serviceSlug: "corporate-office-security",
  },
  {
    id: "residential",
    slug: "residential-societies",
    label: "Residential Properties",
    requestIndustry: "Residential",
    heading: "Residential Societies & Gated Community Security",
    imageUrl: PUBLIC_IMAGES.services.residential,
    imageAlt: "Uniformed RajCommando security personnel stationed at a residential property entrance gate",
    introduction:
      "Apartment complexes, cooperative housing societies, and gated residential communities depend on attentive gatekeeping paired with polite, resident-friendly conduct. RajCommando personnel manage main-gate boom barriers, verify guests, delivery riders, and domestic staff, and conduct scheduled night perimeter rounds across towers, basements, and common amenities.",
    operationalChallenges: [
      "High daily volume of e-commerce, grocery, and food delivery riders at main gates",
      "Coordinating move-ins, interior renovation contractors, and domestic staff verification",
      "Covering multi-tower basements, clubhouses, and perimeter walls overnight",
    ],
    commonRequirements: [
      "Main-gate boom barrier and pedestrian entry screening",
      "Guest, delivery, and domestic-help movement verification",
      "Nighttime perimeter, basement, and common-area patrols",
      "Clubhouse, lift-lobby, and visitor parking coordination",
    ],
    serviceCoverage: [
      "24x7 rotational main-gate and tower guarding",
      "Female security personnel for screening & amenity posts",
      "Scheduled patrol rounds and incident log maintenance",
      "Supervisor site visits and committee reporting",
    ],
    roles: [
      "Main gate security guards",
      "Night perimeter patrol officers",
      "Female security personnel",
      "Residential shift supervisors",
    ],
    benefits: [
      "Respectful communication with families, seniors, and guests",
      "Consistent visitor and vehicle entry documentation",
      "Dependable shift continuity with planned relief coverage",
    ],
    visitorAndAccessNotes:
      "Gate teams separate resident sticker vehicles from visitor lanes, verify guest approvals via society intercom or gate-management apps, and record domestic help and technician entry/exit timings.",
    incidentCoordinationNotes:
      "Supervisors review daily gate logs and night-patrol reports with the estate office or Managing Committee, escalating parking disputes, unauthorized entries, or utility hazards promptly.",
    deploymentRequirements: [
      "Society-approved rules for deliveries, move-in/move-out permits, and visitor parking",
      "Intercom or digital gate-app access setup for main and service gates",
      "Emergency contact list for RWA office-bearers, lift technicians, and maintenance",
    ],
    safetyConsiderations: [
      "Keeping fire-tender lanes and emergency gates completely unobstructed",
      "Checking basement lighting, pump-room locks, and boundary gates during night rounds",
      "Polite assistance for senior citizens, children, and medical transport arrivals",
    ],
    faqs: [
      {
        q: "Can guards enforce RWA rules for interior contractor timings and material passes?",
        a: "Yes. Gate guards verify estate-office approvals and check inward/outward material entries per your society's SOP.",
      },
      {
        q: "Do you provide both main-gate and individual tower lobby guards?",
        a: "Yes. Rosters can cover main vehicular/pedestrian gates alone or include dedicated tower desks and roving night patrols.",
      },
    ],
    recommendedServices: [
      { slug: "residential-security", title: "Residential & Society Security" },
      { slug: "housing-society-apartment-security", title: "Housing Society Security" },
      { slug: "cctv-monitoring", title: "CCTV & Site Monitoring" },
    ],
    serviceSlug: "residential-security",
  },
  {
    id: "healthcare",
    slug: "healthcare",
    label: "Healthcare",
    requestIndustry: "Hospital",
    heading: "Hospitals, Clinics & Healthcare Campus Security",
    imageUrl: PUBLIC_IMAGES.professionalGuard.src,
    imageAlt: "Disciplined RajCommando security officer in uniform prepared for sensitive public-facing duties",
    introduction:
      "Hospitals, diagnostic centers, and medical campuses operate continuously under high footfall and emotionally sensitive situations. Security personnel at healthcare sites must combine calm communication and crowd guidance with firm control over restricted zones such as emergency bays, ICUs, pharmacies, and equipment rooms.",
    operationalChallenges: [
      "Maintaining clear ambulance driveways and emergency entrances during busy OPD hours",
      "Enforcing ICU and inpatient visiting-hour limits empathetically with anxious families",
      "Protecting pharmacies, diagnostic equipment, and maternity wards around the clock",
    ],
    commonRequirements: [
      "Emergency bay and ambulance lane clear-access management",
      "Visiting-hours enforcement at ICUs and inpatient wards",
      "Pharmacy, medical store, and diagnostic wing access checks",
      "Calm crowd guidance at OPD counters and parking areas",
    ],
    serviceCoverage: [
      "24-hour hospital gate, OPD, and ward perimeter posts",
      "De-escalation focused visitor coordination",
      "Female security personnel for maternity and ward floors",
      "Documented incident reporting for hospital administration",
    ],
    roles: [
      "Hospital security officers",
      "Emergency bay & OPD coordinators",
      "Female ward security guards",
      "Shift supervisors",
    ],
    benefits: [
      "Measured, empathetic handling of patients and attendants",
      "Unobstructed emergency vehicle and staff movement",
      "Clear post accountability across 24-hour medical shifts",
    ],
    visitorAndAccessNotes:
      "Officers verify attendant passes at ICU and inpatient ward doors, manage wheelchair/patient drop-off lanes at OPD entrances, and restrict back-of-house access to medical stores and oxygen/utility plants.",
    incidentCoordinationNotes:
      "Any crowd escalation, restricted-area entry attempt, or safety hazard is communicated immediately to nursing supervisors and the hospital Duty Administrator with factual written logs.",
    deploymentRequirements: [
      "Hospital-approved visitor pass limits and peak OPD vs night-shift post allocations",
      "Female security coverage for maternity, gynecology, and female inpatient wings",
      "Direct communication protocol with emergency room desks and facility managers",
    ],
    safetyConsiderations: [
      "Strict patient confidentiality—personnel are prohibited from discussing or recording patient details",
      "Clear stretcher pathways, oxygen-manifold area checks, and fire-exit readiness",
      "Calm, non-confrontational de-escalation training for high-stress environments",
    ],
    faqs: [
      {
        q: "Can security staff support peak OPD crowds during morning hours?",
        a: "Yes. Daytime posts can be weighted toward OPD queues, reception, and ambulance bays while night rosters focus on emergency and ward gates.",
      },
      {
        q: "Are female guards available for hospital maternity and screening posts?",
        a: "Yes. Female security personnel are routinely assigned to maternity wards, screening points, and reception desks.",
      },
    ],
    recommendedServices: [
      { slug: "hospital-security", title: "Healthcare & Hospital Security" },
      { slug: "female-security-personnel", title: "Female Security Personnel" },
      { slug: "cctv-monitoring", title: "CCTV & Site Monitoring" },
    ],
    serviceSlug: "hospital-security",
  },
  {
    id: "retail",
    slug: "retail-malls",
    label: "Retail",
    requestIndustry: "Retail/Mall",
    heading: "Retail Stores, Showrooms & Shopping Complex Security",
    imageUrl: PUBLIC_IMAGES.aboutBriefing.src,
    imageAlt: "RajCommando supervisor briefing uniformed security team before shift deployment",
    introduction:
      "Retail showrooms, multi-brand outlets, and shopping complexes welcome steady customer footfall alongside continuous stock deliveries and late-evening closing routines. RajCommando assigns alert, customer-courteous officers who maintain visible deterrence on the sales floor, oversee service-corridor and receiving-dock entries, and assist with closing lock-ups.",
    operationalChallenges: [
      "Balancing visible theft deterrence with a welcoming, non-intrusive shopper experience",
      "Preventing unauthorized exit or shrinkage through service corridors and loading docks",
      "Managing weekend, holiday, and sale-event footfall spikes and parking congestion",
    ],
    commonRequirements: [
      "Visible entrance presence and customer assistance",
      "Service-entry, stockroom, and receiving-dock monitoring",
      "Store opening and late-night closing lock-up checks",
      "Parking-area awareness and emergency exit readiness",
    ],
    serviceCoverage: [
      "Showroom floor and main-entrance security officers",
      "Back-of-house delivery and vendor log verification",
      "Weekend and peak-season shift staffing adjustments",
      "Supervisor checks and incident escalation protocols",
    ],
    roles: [
      "Retail floor security officers",
      "Receiving dock & stockroom guards",
      "Mall perimeter & parking officers",
      "Field patrol supervisors",
    ],
    benefits: [
      "Approachable presence that supports customer experience",
      "Tighter control over back-door deliveries and staff exits",
      "Reliable closing-hour verification and key-control support",
    ],
    visitorAndAccessNotes:
      "Main-gate officers oversee polite bag/entry screening where required while back-of-house guards verify vendor delivery challans, staff entry/exit logs, and tenant fit-out passes.",
    incidentCoordinationNotes:
      "Lost-and-found items, disorderly conduct, or stock-dock discrepancies are documented factually and coordinated immediately with store managers or mall control desks.",
    deploymentRequirements: [
      "Extended shift coverage covering pre-opening stock deliveries through final closing lock-up",
      "Male and female screening personnel at mall entrances where bag checks apply",
      "Clear escalation instructions coordinated with store managers and mall security heads",
    ],
    safetyConsiderations: [
      "Keeping mall emergency exits, fire staircases, and loading corridors clear of merchandise",
      "Crowd-flow guidance near escalators, food courts, and parking exits during weekend peaks",
      "Safe closing checks after cash-counter and high-value showcase lock-up",
    ],
    faqs: [
      {
        q: "Can RajCommando add temporary guards during festive sales or weekend rushes?",
        a: "Yes. Seasonal and weekend staffing increases can be coordinated in advance with your store or mall manager.",
      },
      {
        q: "Do retail guards assist with late-night store closing lock-ups?",
        a: "Yes. Evening shift rosters cover final customer exit, shutter lock-up verification, and service-door checks.",
      },
    ],
    recommendedServices: [
      { slug: "retail-shopping-mall-security", title: "Retail & Shopping Mall Security" },
      { slug: "female-security-personnel", title: "Female Security Personnel" },
      { slug: "cctv-monitoring", title: "CCTV & Site Monitoring" },
    ],
    serviceSlug: "retail-shopping-mall-security",
  },
  {
    id: "warehouses",
    slug: "warehousing",
    label: "Warehouses",
    requestIndustry: "Warehouse",
    heading: "Warehouses, Cold Storage & Logistics Hub Security",
    imageUrl: PUBLIC_IMAGES.services.warehouse,
    imageAlt: "RajCommando security guard inspecting dispatch documentation at a warehouse loading bay",
    introduction:
      "Distribution centers, fulfillment hubs, and storage yards handle high-value inventory and round-the-clock fleet movement across multiple loading bays. RajCommando deploys gatehouse and yard officers trained to reconcile challans and gate passes, verify vehicle seal numbers, log driver entries, and patrol compound perimeters at night.",
    operationalChallenges: [
      "Reconciling continuous 24x7 truck arrivals, dispatches, and container seal numbers accurately",
      "Preventing unauthorized yard access or unverified material movement across multi-bay docks",
      "Maintaining perimeter vigilance across expansive open yards during overnight hours",
    ],
    commonRequirements: [
      "Truck gate-in/gate-out logging and driver ID verification",
      "Container seal inspection and dispatch register checks",
      "Loading-bay observation during peak dispatch windows",
      "Boundary wall, yard lighting, and night perimeter patrols",
    ],
    serviceCoverage: [
      "24x7 gatehouse and weighbridge checkpoint staffing",
      "Inward and outward material gate-pass verification",
      "Night-shift yard and perimeter patrol teams",
      "CCTV control-room coordination where required",
    ],
    roles: [
      "Gatehouse & weighbridge guards",
      "Dispatch verification officers",
      "Night yard patrol teams",
      "Logistics site supervisors",
    ],
    benefits: [
      "Disciplined inward-outward vehicle and material records",
      "Stronger perimeter vigilance during overnight hours",
      "Clear shift-to-shift handover logs for hub managers",
    ],
    visitorAndAccessNotes:
      "Gatehouse teams verify driver licenses and vehicle papers, check seal integrity against dispatch documents, log loader/visitor entries, and conduct authorized exit-point checks.",
    incidentCoordinationNotes:
      "Any broken container seal, mismatched challan, dock-door anomaly, or perimeter alert is logged with timestamps and escalated immediately to the Warehouse Manager and field supervisor.",
    deploymentRequirements: [
      "SOPs for truck seal verification, weighbridge logging, and authorized signatory lists",
      "Coordination between truck-gate guards, loading-bay observers, and CCTV room operators",
      "Defined night-patrol routes covering boundary corners, fuel/DG yards, and parked trailers",
    ],
    safetyConsiderations: [
      "High-visibility vests and safe vehicle-marshaling awareness near loading docks",
      "Checking emergency exits, fire-hydrant access, and yard floodlighting at night",
      "Cold-storage and pharma hub door-closure verification during non-dispatch hours",
    ],
    faqs: [
      {
        q: "Do warehouse guards verify container seal numbers before trucks exit?",
        a: "Yes. Checking seal integrity and recording seal numbers in the outward dispatch register is a core warehouse gate duty.",
      },
      {
        q: "Can we pair gate guards with CCTV monitoring operators for overnight coverage?",
        a: "Yes. Combining control-room CCTV operators with ground patrol guards strengthens overnight hub visibility.",
      },
    ],
    recommendedServices: [
      { slug: "warehouse-logistics-security", title: "Warehouse & Logistics Security" },
      { slug: "cctv-monitoring", title: "CCTV & Site Monitoring" },
      { slug: "security-risk-assessments", title: "Security Risk Assessments" },
    ],
    serviceSlug: "warehouse-logistics-security",
  },
  {
    id: "industrial",
    slug: "industrial-estates",
    label: "Industrial Facilities",
    requestIndustry: "Industrial",
    heading: "Factories, Manufacturing Plants & Industrial Estates",
    imageUrl: PUBLIC_IMAGES.services.industrial,
    imageAlt: "RajCommando security guard standing watch at an industrial manufacturing facility entrance",
    introduction:
      "Manufacturing plants, workshops, and industrial estates involve heavy vehicle movement, multi-shift workforces, third-party contractors, and strict safety compliance zones. RajCommando personnel enforce gate-pass and PPE entry rules, manage shift-change footfall smoothly, maintain raw-material and finished-goods registers, and conduct perimeter rounds.",
    operationalChallenges: [
      "Processing large worker shift changes smoothly while enforcing ID and safety-PPE checks",
      "Managing returnable/non-returnable material challans, scrap movement, and weighbridge logs",
      "Monitoring expansive plant perimeters, utility yards, and contractor zones 24x7",
    ],
    commonRequirements: [
      "Worker shift-change gate management and ID checks",
      "Contractor, transporter, and material movement registers",
      "PPE and safety-zone entry compliance at plant gates",
      "Perimeter wall, fuel/utility yard, and night-shift rounds",
    ],
    serviceCoverage: [
      "Multi-shift factory gate and time-office security",
      "Material inward/outward documentation support",
      "Dedicated perimeter patrol guards and supervisors",
      "Incident logging and emergency assembly coordination",
    ],
    roles: [
      "Plant main-gate officers",
      "Material-gate documentation guards",
      "Perimeter patrol guards",
      "Industrial field supervisors",
    ],
    benefits: [
      "Orderly shift transitions for large plant workforces",
      "Strict gate-pass discipline for materials and contractors",
      "Consistent compliance with site safety rules",
    ],
    visitorAndAccessNotes:
      "Plant gates maintain separate logs for permanent staff, contract labor, transport drivers, and official visitors, checking work-permit and PPE readiness before allowing plant-floor entry.",
    incidentCoordinationNotes:
      "Supervisors conduct daily register audits and coordinate directly with Plant HR, EHS, and Operations leads to escalate gate-pass discrepancies, safety breaches, or perimeter incidents.",
    deploymentRequirements: [
      "Aligned 3-shift (A/B/C) roster timings matching plant shift-change schedules",
      "Approved signatory specimens for outward material and scrap gate passes",
      "Site-specific EHS safety briefing covering assembly points and restricted zones",
    ],
    safetyConsiderations: [
      "Enforcing mandatory helmet, safety-shoe, and visitor-vest rules at factory entry",
      "Fire-exit, hazardous-store perimeter, and boiler/utility yard boundary checks",
      "Supporting emergency evacuation headcounts at plant assembly points",
    ],
    faqs: [
      {
        q: "Can RajCommando manage separate personnel gates and heavy-material gates?",
        a: "Yes. Multi-gate factories typically use dedicated guards for worker time-office gates and material/weighbridge gates.",
      },
      {
        q: "Are industrial guards briefed on plant safety rules?",
        a: "Yes. Guards undergo site-specific orientation covering PPE requirements, restricted machinery zones, and emergency assembly points.",
      },
    ],
    recommendedServices: [
      { slug: "industrial-factory-security", title: "Industrial & Factory Security" },
      { slug: "warehouse-logistics-security", title: "Warehouse & Logistics Security" },
      { slug: "security-supervisors", title: "Security Supervisors" },
    ],
    serviceSlug: "industrial-factory-security",
  },
  {
    id: "education",
    slug: "education-campuses",
    label: "Educational Institutions",
    requestIndustry: "School",
    heading: "Schools, Colleges, Universities & Hostel Campuses",
    imageUrl: PUBLIC_IMAGES.morningParade.src,
    imageAlt: "Uniformed RajCommando security team lined up in disciplined morning parade formation",
    introduction:
      "Schools, colleges, and residential hostels require calm, vigilant boundary protection that safeguards students, faculty, and campus property throughout academic hours and after-hours hostel schedules. RajCommando assigns verified, approachable personnel to manage parent and visitor verification, arrival/dispersal traffic, hostel entry timings, and campus events.",
    operationalChallenges: [
      "Controlling visitor and parent entry safely while keeping morning drop-off traffic flowing",
      "Securing academic blocks, laboratories, and exam halls alongside 24-hour hostel wings",
      "Providing verified female security personnel at girls' hostels and school gates",
    ],
    commonRequirements: [
      "Campus gate visitor verification and parent pass checks",
      "Arrival and dispersal traffic coordination at school gates",
      "Hostel entry-time registers and night perimeter rounds",
      "Auditorium, exam-center, and annual event crowd support",
    ],
    serviceCoverage: [
      "Day-shift school gate and corridor security officers",
      "24x7 university campus and hostel perimeter guarding",
      "Female security personnel for girls' hostels and gates",
      "Supervisor inspections and administrator coordination",
    ],
    roles: [
      "Campus gate security guards",
      "Hostel security personnel",
      "Female campus guards",
      "Campus & event supervisors",
    ],
    benefits: [
      "Verified personnel suited to student-focused environments",
      "Safer gate traffic and organized visitor screening",
      "Dependable 24-hour oversight for residential hostels",
    ],
    visitorAndAccessNotes:
      "Campus gates verify student/faculty ID cards, check parent/guardian passes for early pickups, log vendor visits with school office approval, and enforce hostel curfew/visitor policies.",
    incidentCoordinationNotes:
      "Campus supervisors coordinate directly with Principals, Registrars, and Hostel Wardens so any visitor irregularity, student medical emergency, or facility issue is escalated immediately.",
    deploymentRequirements: [
      "Documented pickup authorization and visitor-pass rules from school/college administration",
      "24x7 hostel coverage with female security personnel where required",
      "Event and examination season surge-staffing plans when applicable",
    ],
    safetyConsiderations: [
      "Student-safe conduct and verified onboarding records for all campus personnel",
      "Pedestrian-first traffic marshaling around school buses and drop-off bays",
      "Night perimeter and boundary-wall vigilance around residential hostels",
    ],
    faqs: [
      {
        q: "Can RajCommando cover both daytime school hours and 24x7 residential hostels?",
        a: "Yes. Rosters can combine daytime school gate shifts with 24x7 rotational campus and hostel coverage.",
      },
      {
        q: "Are guards trained to handle parent pickups and school bus bays safely?",
        a: "Yes. Campus briefings emphasize calm communication, authorized guardian verification, and orderly student dispersal.",
      },
    ],
    recommendedServices: [
      { slug: "school-security", title: "School Security Services" },
      { slug: "college-university-security", title: "College & University Security" },
      { slug: "hostel-security", title: "Hostel Security Services" },
    ],
    serviceSlug: "school-security",
  },
];

export function findIndustryProfile(slugOrId?: string): IndustryProfile | undefined {
  if (!slugOrId) return undefined;
  return PUBLIC_INDUSTRY_CATALOG.find(
    (item) => item.slug === slugOrId || item.id === slugOrId,
  );
}
