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
  commonRequirements: string[];
  serviceCoverage: string[];
  roles: string[];
  benefits: string[];
  recommendedServices: Array<{ slug: string; title: string }>;
  serviceSlug: string;
};

export const PUBLIC_INDUSTRY_CATALOG: IndustryProfile[] = [
  {
    id: "corporate",
    slug: "corporate-offices",
    label: "Corporate Offices",
    requestIndustry: "Corporate Office",
    heading: "Corporate Office & Commercial Workplace Security",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    imageAlt: "Uniformed RajForce security officer managing reception and visitor access in a corporate lobby",
    introduction:
      "Commercial towers, IT parks and corporate offices require security teams that balance welcoming front-desk hospitality with consistent access discipline. RajForce deploys presentable, well-spoken officers trained to manage visitor registration, contractor badges, employee entry lanes and after-hours floor checks without disrupting daily office operations. Working alongside your administration and facility teams, our field supervisors maintain documented post instructions, verified shift handovers and clear escalation protocols across daytime business hours and overnight building protection.",
    commonRequirements: [
      "Controlled lobby, reception and turnstile entry management",
      "Visitor, courier and third-party vendor pass verification",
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
    recommendedServices: [
      { slug: "corporate-office-security", title: "Corporate Office Security" },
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
    imageAlt: "Uniformed RajForce security personnel stationed at a residential property entrance gate",
    introduction:
      "Apartment complexes, cooperative housing societies and gated residential communities depend on attentive gatekeeping paired with polite, resident-friendly conduct. RajForce personnel manage main-gate boom barriers, verify guests, delivery riders and domestic staff, and conduct scheduled night perimeter rounds across towers, basements and common amenities. Our field supervisors coordinate closely with Managing Committees and estate managers so post orders stay clear, shift handovers remain disciplined and residents experience dependable 24-hour boundary protection.",
    commonRequirements: [
      "Main-gate boom barrier and pedestrian entry screening",
      "Guest, delivery and domestic-help movement verification",
      "Nighttime perimeter, basement and common-area patrols",
      "Clubhouse, lift-lobby and visitor parking coordination",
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
      "Respectful communication with families, seniors and guests",
      "Consistent visitor and vehicle entry documentation",
      "Dependable shift continuity with planned relief coverage",
    ],
    recommendedServices: [
      { slug: "residential-security", title: "Residential & Society Security" },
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
    imageAlt: "Disciplined RajForce security officer in uniform prepared for sensitive public-facing duties",
    introduction:
      "Hospitals, diagnostic centers and medical campuses operate continuously under high footfall and emotionally sensitive situations. Security personnel at healthcare sites must combine calm communication and crowd guidance with firm control over restricted zones such as emergency bays, ICUs, pharmacies and equipment rooms. RajForce trains assigned officers in patient-respectful conduct, visitor-hour discipline and structured escalation to hospital administration so clinical teams can focus on care without front-gate or ward-corridor disruption.",
    commonRequirements: [
      "Emergency bay and ambulance lane clear-access management",
      "Visiting-hours enforcement at ICUs and inpatient wards",
      "Pharmacy, medical store and diagnostic wing access checks",
      "Calm crowd guidance at OPD counters and parking areas",
    ],
    serviceCoverage: [
      "24-hour hospital gate, OPD and ward perimeter posts",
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
    recommendedServices: [
      { slug: "hospital-security", title: "Healthcare & Hospital Security" },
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
    imageAlt: "RajForce supervisor briefing uniformed security team before shift deployment",
    introduction:
      "Retail showrooms, multi-brand outlets and shopping complexes welcome steady customer footfall alongside continuous stock deliveries and late-evening closing routines. RajForce assigns alert, customer-courteous officers who maintain visible deterrence on the sales floor, oversee service-corridor and receiving-dock entries, and assist with closing lock-ups and parking discipline. With supervisor oversight and clear post instructions, retail managers gain dependable shrinkage deterrence without creating an intimidating atmosphere for shoppers.",
    commonRequirements: [
      "Visible entrance presence and customer assistance",
      "Service-entry, stockroom and receiving-dock monitoring",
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
    recommendedServices: [
      { slug: "retail-shopping-mall-security", title: "Retail & Shopping Mall Security" },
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
    imageAlt: "RajForce security guard inspecting dispatch documentation at a warehouse loading bay",
    introduction:
      "Distribution centers, fulfillment hubs and storage yards handle high-value inventory and round-the-clock fleet movement across multiple loading bays. RajForce deploys gatehouse and yard officers trained to reconcile challans and gate passes, verify vehicle seal numbers, log driver entries and patrol compound perimeters at night. Our structured shift handovers and supervisor audits help warehouse managers maintain clear inward-outward accountability and reduce unauthorized yard access.",
    commonRequirements: [
      "Truck gate-in/gate-out logging and driver ID verification",
      "Container seal inspection and dispatch register checks",
      "Loading-bay observation during peak dispatch windows",
      "Boundary wall, yard lighting and night perimeter patrols",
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
    recommendedServices: [
      { slug: "warehouse-logistics-security", title: "Warehouse & Logistics Security" },
      { slug: "cctv-monitoring", title: "CCTV & Site Monitoring" },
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
    imageAlt: "RajForce security guard standing watch at an industrial manufacturing facility entrance",
    introduction:
      "Manufacturing plants, workshops and industrial estates involve heavy vehicle movement, multi-shift workforces, third-party contractors and strict safety compliance zones. RajForce personnel enforce gate-pass and PPE entry rules, manage shift-change footfall smoothly, maintain raw-material and finished-goods registers and conduct perimeter rounds around plant boundaries and utility areas. Field supervisors oversee post discipline and coordinate directly with plant HR and safety leads.",
    commonRequirements: [
      "Worker shift-change gate management and ID checks",
      "Contractor, transporter and material movement registers",
      "PPE and safety-zone entry compliance at plant gates",
      "Perimeter wall, fuel/utility yard and night-shift rounds",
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
    recommendedServices: [
      { slug: "industrial-factory-security", title: "Industrial & Factory Security" },
      { slug: "warehouse-logistics-security", title: "Warehouse & Logistics Security" },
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
    imageAlt: "Uniformed RajForce security team lined up in disciplined morning parade formation",
    introduction:
      "Schools, colleges and residential hostels require calm, vigilant boundary protection that safeguards students, faculty and campus property throughout academic hours and after-hours hostel schedules. RajForce assigns verified, approachable personnel to manage parent and visitor verification at campus gates, coordinate morning drop-off and dispersal traffic, monitor hostel entry timings and support campus events. Supervisors work with school administrators and hostel wardens to uphold clear, student-safe campus protocols.",
    commonRequirements: [
      "Campus gate visitor verification and parent pass checks",
      "Arrival and dispersal traffic coordination at school gates",
      "Hostel entry-time registers and night perimeter rounds",
      "Auditorium, exam-center and annual event crowd support",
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
    recommendedServices: [
      { slug: "corporate-office-security", title: "Campus & Institutional Guarding" },
      { slug: "residential-security", title: "Hostel & Residential Security" },
    ],
    serviceSlug: "corporate-office-security",
  },
];

export function findIndustryProfile(slugOrId?: string): IndustryProfile | undefined {
  if (!slugOrId) return undefined;
  return PUBLIC_INDUSTRY_CATALOG.find(
    (item) => item.slug === slugOrId || item.id === slugOrId,
  );
}
