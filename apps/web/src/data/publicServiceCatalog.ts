import { PUBLIC_IMAGES } from "@/components/public/PublicUI";
import type { ServiceSlug } from "@sentricore/shared";

export type ServiceContentProfile = {
  slug: string;
  title: string;
  overview: string;
  imageUrl: string;
  imageAlt: string;
  paragraphs: string[];
  customerRequirements: string[];
  includes: string[];
  whoItIsFor: string[];
  benefits: string[];
  deploymentConsiderations: string[];
  supervisionNote: string;
  process: string[];
  faqs: Array<{ q: string; a: string }>;
  relatedSlugs: string[];
  relatedIndustries: Array<{ slug: string; label: string }>;
};

const DEFAULT_PROCESS = [
  "Share your site location, property type, operating hours, and approximate guard requirements via our contact or quote enquiry form.",
  "Our operations team schedules a site walkthrough to map entry gates, blind spots, shift timings, and post-wise duties.",
  "Receive a structured manpower deployment proposal and commercial quotation tailored to your site schedule.",
  "Upon contract confirmation, screened and site-inducted personnel are assigned with documented post instructions.",
  "Field supervisors verify shift attendance, conduct routine site inspections, and coordinate leave replacements and reporting.",
];

export const PUBLIC_SERVICE_CATALOG: Record<ServiceSlug, ServiceContentProfile> = {
  "corporate-office-security": {
    slug: "corporate-office-security",
    title: "Corporate Office Security",
    overview:
      "Front-desk security officers, visitor verification, access management and lobby coordination for corporate workplaces and IT parks.",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    imageAlt: "Uniformed Indian corporate security officer managing visitor reception at an office lobby",
    paragraphs: [
      "Corporate offices, business centers, and multi-tenant IT parks host employees, clients, couriers, and maintenance contractors throughout the business day. Front-desk security personnel must combine courteous hospitality with consistent verification so unauthorized access is prevented without slowing workplace movement.",
      "RajCommando corporate security personnel manage reception desks, visitor badge issuance, turnstile access lanes, basement parking checks, and vendor gate passes. After standard office hours, guards conduct floor lock-up sweeps and monitor main building entry points.",
      "Every corporate assignment operates under post instructions finalized with your administration or facility team, backed by digital shift attendance verification and regular supervisor reviews.",
    ],
    customerRequirements: [
      "Balancing welcoming lobby hospitality with strict visitor and vendor badge verification",
      "Managing peak morning arrival congestion at turnstiles and basement vehicle ramps",
      "Tracking IT equipment, courier parcels, and vendor material movement with gate passes",
      "Ensuring reliable overnight building lock-up and server-corridor perimeter checks",
    ],
    includes: [
      "Reception and main-lobby security desk staffing",
      "Visitor registration, ID verification, and temporary pass issuance",
      "Employee access-card and turnstile lane monitoring",
      "Vendor, courier, and material gate-pass documentation",
      "After-hours floor sweeps, lighting checks, and lock-up verification",
      "Incident logging and structured shift handover reporting",
    ],
    whoItIsFor: [
      "Corporate headquarters and single-tenant commercial buildings",
      "IT parks, technology campuses, and BPO workplaces",
      "Co-working hubs, financial offices, and consulting firms",
    ],
    benefits: [
      "Presentable, well-spoken uniformed personnel suited to corporate environments",
      "Clear daily visitor, contractor, and material movement audit trails",
      "Coordinated shift continuity with supervisor-managed relief coverage",
      "Single point of operational contact for office administration teams",
    ],
    deploymentConsiderations: [
      "Lobby and basement posts typically require distinct grooming and communication briefings.",
      "8-hour or 12-hour rotational shift schedules depend on building hours and statutory norms.",
      "Integration with your existing visitor-management software or physical registers is agreed prior to start.",
      "Supervisors review daily handover logs and attend periodic facility review meetings.",
    ],
    supervisionNote:
      "Field supervisors conduct scheduled and unscheduled site visits to verify uniform standards, visitor register accuracy, and shift handover discipline.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can RajCommando provide both lobby reception guards and basement parking personnel?",
        a: "Yes. Deployments can combine front-desk security officers with basement vehicle control, loading-bay checks, and night-shift lobby guards under one roster.",
      },
      {
        q: "How do guards coordinate with our office administration team?",
        a: "Post instructions are documented with your admin or facility lead before deployment, and an assigned field supervisor handles daily coordination and feedback.",
      },
      {
        q: "Are night-shift and weekend coverage options available?",
        a: "Yes. We staff daytime-only, extended business-hour, or 24x7 rotational rosters depending on your building's operating schedule.",
      },
      {
        q: "How is guard attendance verified at corporate sites?",
        a: "Assigned personnel mark shift attendance through verified check-in workflows, allowing supervisors and authorized client portal users to view attendance summaries.",
      },
    ],
    relatedSlugs: ["reception-front-desk", "cctv-monitoring", "security-supervisors"],
    relatedIndustries: [{ slug: "corporate-offices", label: "Corporate Offices" }],
  },
  "residential-security": {
    slug: "residential-security",
    title: "Residential & Society Security",
    overview:
      "24-hour gate management, visitor verification, perimeter patrols and courteous resident support for housing societies and gated communities.",
    imageUrl: PUBLIC_IMAGES.services.residential,
    imageAlt: "Uniformed RajCommando security guard verifying entry at a residential society gate",
    paragraphs: [
      "Residential enclaves, villa communities, and gated townships depend on attentive boundary control paired with polite, family-friendly conduct. Security guards at residential gates interact daily with families, senior citizens, children, domestic staff, and delivery riders.",
      "RajCommando residential security teams oversee boom-barrier operation, visitor confirmation, delivery and service-provider entry logs, parking discipline, and scheduled night perimeter patrols across common areas and boundary walls.",
      "Field supervisors coordinate regularly with estate managers and Resident Welfare Associations to keep post orders clear and ensure uninterrupted 24-hour gate coverage.",
    ],
    customerRequirements: [
      "Controlling high-volume delivery riders, cab entries, and service technicians without blocking resident lanes",
      "Maintaining accurate domestic help, driver, and vendor entry-exit logs",
      "Ensuring alert nighttime perimeter rounds across towers, basements, and boundary walls",
      "Providing polite assistance to residents, guests, and emergency responders",
    ],
    includes: [
      "Main-gate pedestrian and boom-barrier vehicle control",
      "Visitor, courier, and domestic-staff verification per society rules",
      "Scheduled night perimeter, basement, and stairwell patrol rounds",
      "Visitor parking guidance and common-amenity entry support",
      "Emergency gate clearance and immediate escalation to estate management",
    ],
    whoItIsFor: [
      "Gated residential townships and plotted villa developments",
      "Independent residential estates and serviced enclaves",
      "Senior-living communities requiring calm, attentive gate support",
    ],
    benefits: [
      "Respectful, approachable communication with residents and visitors",
      "Consistent entry documentation for vehicles, guests, and contractors",
      "24x7 shift continuity supported by supervisor inspections and relief planning",
      "Transparent incident reporting and attendance visibility for management committees",
    ],
    deploymentConsiderations: [
      "Post count depends on the number of active vehicular/pedestrian gates and perimeter blind spots.",
      "Entry approval rules (intercom, society app, or physical register) are documented in site SOPs.",
      "Night patrols can be structured around checkpoints in basements, pump rooms, and boundary corners.",
      "Female security personnel can be added for clubhouse, amenity, or screening posts.",
    ],
    supervisionNote:
      "Assigned field supervisors conduct routine day and night inspections and review gate logs with the estate manager or managing committee.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can female security guards be included in residential deployments?",
        a: "Yes. Female security personnel can be assigned to main gates, clubhouses, or visitor screening posts based on community requirements.",
      },
      {
        q: "How do guards handle food and parcel delivery riders?",
        a: "Guards follow your community's intercom, app-based, or register approval procedure and verify flat details before permitting entry.",
      },
      {
        q: "What happens if an assigned guard takes planned or emergency leave?",
        a: "Field supervisors coordinate replacement personnel from standby rosters to maintain gate coverage.",
      },
      {
        q: "Do guards assist with ambulance or fire-tender access during emergencies?",
        a: "Yes. Personnel are briefed on keeping emergency lanes unobstructed, guiding responders, and notifying estate contacts promptly.",
      },
    ],
    relatedSlugs: ["housing-society-apartment-security", "female-security-personnel", "cctv-monitoring"],
    relatedIndustries: [{ slug: "residential-societies", label: "Residential Societies" }],
  },
  "housing-society-apartment-security": {
    slug: "housing-society-apartment-security",
    title: "Housing Society & Apartment Security",
    overview:
      "Dedicated multi-tower apartment and RWA security guards for main-gate access, intercom coordination, tower lobbies, and night patrols.",
    imageUrl: PUBLIC_IMAGES.services.residential,
    imageAlt: "RajCommando security personnel managing apartment complex entry and visitor verification",
    paragraphs: [
      "Multi-tower cooperative housing societies and high-rise apartment complexes face distinct operational needs compared to standalone homes: hundreds of daily deliveries, move-in/move-out permissions, contractor renovations, and shared basement parking.",
      "RajCommando provides trained apartment security guards for main entrance gates, tower desks, service-lift lobbies, and basement patrol beats. Personnel verify visitor approvals via your society's intercom or gate app and enforce move-in gate passes.",
      "Supervisors work directly with Managing Committees and facility managers to audit night patrol registers and adjust staffing during festive events or tower handovers.",
    ],
    customerRequirements: [
      "Separating resident sticker-verified traffic from commercial deliveries and cabs",
      "Enforcing RWA rules for interior work contractors, move-ins, and material movement",
      "Coordinating tower lobby visibility alongside multi-level basement patrols",
      "Maintaining clear handover logs between daytime and overnight gate teams",
    ],
    includes: [
      "Main gate and exit gate boom-barrier traffic coordination",
      "Intercom and gate-management app verification for guests and deliveries",
      "Tower lobby desk presence and service-lift vendor checks",
      "Move-in/move-out society permission and material pass checks",
      "Multi-level basement parking and terrace lock-up rounds",
    ],
    whoItIsFor: [
      "Cooperative housing societies and RWA-managed apartment complexes",
      "High-rise residential towers with multi-level basement parking",
      "Newly handed-over residential projects managing fit-out traffic",
    ],
    benefits: [
      "Reduced gate congestion through organized resident and visitor entry lanes",
      "Clear accountability over contractor and material movement in residential towers",
      "Dependable night-shift rounds covering basements, lifts, and utility areas",
      "Regular committee coordination with a dedicated field supervisor",
    ],
    deploymentConsiderations: [
      "Tower-desk staffing and main-gate staffing are planned separately based on tower layout.",
      "Renovation-heavy phases often require dedicated service-gate and material-pass checks.",
      "Night shifts require clear escalation numbers for society office-bearers and maintenance staff.",
    ],
    supervisionNote:
      "Field supervisors audit tower registers, night patrol logs, and uniform standards during regular unscheduled visits.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can RajCommando guards use our existing society gate-management app?",
        a: "Yes. Guards are briefed on your society's visitor approval workflow, whether app-based, intercom-based, or register-based.",
      },
      {
        q: "Do guards verify furniture or interior renovation material entering the society?",
        a: "Yes. Per your RWA SOP, gate guards verify society office approvals and record inward/outward material entries.",
      },
      {
        q: "How are tower lobbies and basements covered at night?",
        a: "Night rosters combine fixed main-gate posts with scheduled roving patrols covering tower lobbies, basements, and perimeter gates.",
      },
      {
        q: "Can we start with main-gate guards and add tower guards later?",
        a: "Yes. Post counts can be adjusted through formal service requests as additional towers become occupied.",
      },
    ],
    relatedSlugs: ["residential-security", "cctv-monitoring", "housekeeping-manpower"],
    relatedIndustries: [{ slug: "residential-societies", label: "Residential Societies" }],
  },
  "school-security": {
    slug: "school-security",
    title: "School Security Services",
    overview:
      "Trained school security guards for campus gate visitor screening, parent pass checks, arrival/dispersal safety, and boundary vigilance.",
    imageUrl: PUBLIC_IMAGES.morningParade.src,
    imageAlt: "Uniformed RajCommando security team briefed for disciplined school campus duty",
    paragraphs: [
      "Schools carry a vital responsibility to maintain safe, orderly campuses for students, teachers, and visiting parents. Security personnel at school gates must remain vigilant while maintaining calm, respectful communication suited to an educational environment.",
      "RajCommando deploys verified security guards and female security personnel to manage campus entry gates, verify parent and visitor passes, coordinate morning drop-off and afternoon dispersal traffic, and monitor boundary walls during school hours.",
      "All school deployments operate under protocols agreed with the school principal and transport/admin office, with regular field supervisor checks.",
    ],
    customerRequirements: [
      "Preventing unauthorized visitors from entering academic blocks during school hours",
      "Managing busy morning arrival and afternoon school-bus dispersal safely",
      "Verifying early-pickup guardian authorization with school administration",
      "Providing female security staff for campus gates and sensitive areas",
    ],
    includes: [
      "Main campus gate visitor verification and parent pass registers",
      "Arrival and dispersal traffic coordination outside student walkways",
      "School bus bay and student boarding-area observation",
      "Vendor and maintenance technician escort and sign-in checks",
      "Daytime boundary patrols and after-school lock-up verification",
    ],
    whoItIsFor: [
      "Primary, secondary, and K-12 day schools",
      "Boarding schools requiring 24-hour campus boundary protection",
      "Preschools and specialized learning centers",
    ],
    benefits: [
      "Background-screened personnel briefed specifically on child-safe conduct",
      "Organized parent/visitor verification reducing front-gate confusion",
      "Safer vehicle movement around student arrival and dispersal windows",
      "Consistent day-to-day coordination with school administrative staff",
    ],
    deploymentConsiderations: [
      "School-hour deployments often require peak staffing at gates during opening and closing bells.",
      "Female security personnel are recommended at main gates and pre-primary wings.",
      "Strict rules for early student pickups must be documented by the school office before start.",
    ],
    supervisionNote:
      "Field supervisors coordinate directly with school administrators to review visitor logs, gate discipline, and bus-bay safety routines.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Are school security guards background-verified before deployment?",
        a: "Yes. Candidates undergo identity, address, and document verification during onboarding before being assigned to campus duties.",
      },
      {
        q: "Can female security personnel be assigned to school gates?",
        a: "Yes. Female security guards are available for school gates, reception desks, and primary-wing posts.",
      },
      {
        q: "How do guards handle parents arriving during class hours?",
        a: "Guards log visitor details at the gate, issue temporary passes only after school office confirmation, and follow your campus escort rules.",
      },
      {
        q: "Do you provide 24-hour guards for boarding school campuses?",
        a: "Yes. Rotational day and night rosters can be configured for residential school campuses.",
      },
    ],
    relatedSlugs: ["female-security-personnel", "college-university-security", "hostel-security"],
    relatedIndustries: [{ slug: "education-campuses", label: "Education Campuses" }],
  },
  "college-university-security": {
    slug: "college-university-security",
    title: "College & University Security",
    overview:
      "24x7 campus boundary guarding, student ID verification, auditorium event support, and academic-block protection for higher-education campuses.",
    imageUrl: PUBLIC_IMAGES.morningParade.src,
    imageAlt: "RajCommando security team assembled for higher-education campus duty",
    paragraphs: [
      "Colleges and universities span multi-acre campuses with multiple entry gates, academic blocks, laboratories, libraries, sports grounds, and large student footfall. Security teams must manage open academic movement while protecting restricted laboratories, exam halls, and residential wings.",
      "RajCommando provides campus security guards, female security personnel, and site supervisors trained to verify student and visitor IDs, monitor vehicle parking zones, patrol expansive grounds at night, and support convocation or cultural events.",
      "Supervisors coordinate with campus proctors, registrars, and estate offices to maintain orderly rosters across academic semesters and vacation periods.",
    ],
    customerRequirements: [
      "Verifying student ID cards and visitor passes across multi-gate university campuses",
      "Protecting laboratories, IT server rooms, and examination offices after academic hours",
      "Supporting crowd flow during examinations, admissions, seminars, and annual fests",
      "Conducting reliable night patrols across expansive grounds and parking lots",
    ],
    includes: [
      "Multi-gate student ID and visitor pass screening",
      "Academic block, library, and laboratory lock-up verification",
      "Campus parking and speed/traffic discipline support",
      "Nighttime roving perimeter patrols across open campus grounds",
      "Temporary surge staffing for exams, convocations, and campus events",
    ],
    whoItIsFor: [
      "Universities, engineering colleges, and multi-faculty campuses",
      "Medical, management, and professional training institutes",
      "Research centers and examination venues",
    ],
    benefits: [
      "Structured multi-gate coordination under unified campus supervision",
      "Flexible staffing across academic terms, exam seasons, and holiday breaks",
      "Calm, respectful communication with students, faculty, and guests",
      "Documented incident and handover reporting for campus estate offices",
    ],
    deploymentConsiderations: [
      "Large campuses typically combine static gate posts with roving night-patrol pairs.",
      "Exam and admission periods may require temporary additional female and male screening staff.",
      "Coordination points with campus wardens and estate security officers are defined in post orders.",
    ],
    supervisionNote:
      "Site supervisors manage shift transitions across campus gates and conduct regular night patrol audits with campus estate officers.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can RajCommando cover multiple gates across a large university campus?",
        a: "Yes. We structure multi-post rosters covering main gates, service gates, academic blocks, and campus hostels.",
      },
      {
        q: "Do you support temporary staffing during university exams or annual fests?",
        a: "Yes. Additional trained guards and event supervisors can be requested ahead of scheduled campus events.",
      },
      {
        q: "How are laboratories and restricted academic wings monitored at night?",
        a: "Night-shift guards verify lock-ups after classes conclude and conduct scheduled patrol rounds per your campus checklist.",
      },
      {
        q: "Can female security staff be deployed at college gates and girls' common areas?",
        a: "Yes. Female security personnel can be posted across entry gates, exam halls, and residential hostels.",
      },
    ],
    relatedSlugs: ["hostel-security", "school-security", "event-security"],
    relatedIndustries: [{ slug: "education-campuses", label: "Education Campuses" }],
  },
  "hostel-security": {
    slug: "hostel-security",
    title: "Hostel Security Services",
    overview:
      "24-hour hostel gate security, entry-time registers, visitor restrictions, female guards for girls' hostels, and night perimeter watch.",
    imageUrl: PUBLIC_IMAGES.services.residential,
    imageAlt: "Uniformed security guard stationed at a student hostel entrance gate",
    paragraphs: [
      "Student hostels, PG accommodations, and staff quarters operate 24 hours a day and require consistent entry control, accurate late-entry logging, and strict compliance with warden policies regarding visitors.",
      "RajCommando assigns disciplined hostel security guards—including female security personnel for girls' hostels—to verify resident IDs, record entry/exit timings per hostel rules, manage parcel deliveries at the gate, and keep night-shift watch over corridors and perimeters.",
      "Every hostel deployment coordinates directly with hostel wardens and institutional management for clear reporting and shift accountability.",
    ],
    customerRequirements: [
      "Enforcing hostel curfew/entry-time registers and resident ID checks consistently",
      "Preventing unauthorized visitors from entering residential hostel blocks",
      "Ensuring female security personnel presence at girls' hostel entrances",
      "Coordinating urgent medical or maintenance escalations overnight with wardens",
    ],
    includes: [
      "24x7 hostel main-gate resident ID and entry-time register management",
      "Visitor and parent verification restricted to approved lobby/visiting hours",
      "Delivery parcel drop-off coordination at designated gate counters",
      "Nighttime perimeter, terrace-door, and common-corridor rounds",
      "Immediate escalation to hostel wardens during medical or facility emergencies",
    ],
    whoItIsFor: [
      "University and college student hostels (boys' and girls' blocks)",
      "Coaching-institute residential hostels and PG complexes",
      "Hospital nurse quarters and corporate staff accommodations",
    ],
    benefits: [
      "Consistent adherence to warden-approved entry and visitor policies",
      "Dedicated female security guards available for women's and girls' hostels",
      "Accurate overnight entry logs and incident reporting",
      "Calm, respectful interaction with students and families",
    ],
    deploymentConsiderations: [
      "Girls' hostels typically require 24x7 female security personnel at inner gates.",
      "Warden escalation trees and emergency medical protocols must be finalized prior to start.",
      "Parcel and food-delivery drop zones at the outer gate help keep residential floors restricted.",
    ],
    supervisionNote:
      "Field supervisors conduct regular late-evening checks to audit entry registers, alertness, and warden escalation logs.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Do you provide female security guards for girls' hostels?",
        a: "Yes. Trained female security personnel can be scheduled for 24x7 coverage at girls' and women's hostels.",
      },
      {
        q: "How are student late entries or outstation leaves recorded?",
        a: "Gate guards maintain entry/exit registers or follow your institution's digital pass system as instructed by the hostel warden.",
      },
      {
        q: "Are delivery riders allowed inside hostel blocks?",
        a: "Guards enforce your hostel's policy—typically restricting deliveries to a designated outer gate collection point.",
      },
      {
        q: "What should guards do if a student has a night-time medical emergency?",
        a: "Guards immediately notify the duty warden, keep the main gate clear for transport or ambulances, and log the incident.",
      },
    ],
    relatedSlugs: ["female-security-personnel", "college-university-security", "residential-security"],
    relatedIndustries: [{ slug: "education-campuses", label: "Education Campuses" }],
  },
  "hospital-security": {
    slug: "hospital-security",
    title: "Healthcare & Hospital Security",
    overview:
      "Calm, empathetic security personnel for hospital lobbies, emergency bays, visitor regulation and coordination with medical staff.",
    imageUrl: PUBLIC_IMAGES.services.healthcare,
    imageAlt: "Uniformed RajCommando security officer ready for courteous visitor and facility assistance",
    paragraphs: [
      "Hospitals and diagnostic centers operate continuously under high footfall and emotionally sensitive situations. Security personnel must regulate visiting hours, keep emergency corridors unobstructed, and protect clinical teams and equipment without creating tension.",
      "RajCommando healthcare security officers are briefed on patient-sensitive communication, emergency-bay traffic clearance, ICU and maternity ward pass discipline, and respectful de-escalation in coordination with hospital administration.",
      "We prioritize steady demeanor, clear guidance for attendants, and strict respect for patient privacy.",
    ],
    customerRequirements: [
      "Keeping ambulance lanes and emergency entrances clear at all hours",
      "Enforcing ICU, NICU, and inpatient visiting-hour pass limits calmly",
      "Guiding crowded OPD queues and supporting clinical staff during tense moments",
      "Restricting unauthorized access to pharmacies, diagnostic rooms, and medical stores",
    ],
    includes: [
      "OPD lobby queue assistance and visitor direction",
      "Emergency and ambulance bay clearance and traffic coordination",
      "ICU, maternity, and restricted-ward visitor pass enforcement",
      "Pharmacy and medical-equipment store access checks",
      "Night-shift staff safety rounds and documented incident reporting",
    ],
    whoItIsFor: [
      "Multi-specialty hospitals and trauma care centers",
      "Maternity clinics, nursing homes, and eye/dental hospitals",
      "Diagnostic laboratories and medical research campuses",
    ],
    benefits: [
      "Measured, empathetic communication with patients and attendants",
      "Unobstructed emergency vehicle and stretcher movement",
      "Support for doctors and nursing teams during peak OPD hours",
      "Strict instruction on patient privacy and non-disclosure",
    ],
    deploymentConsiderations: [
      "Maternity and female inpatient wings benefit from female security personnel.",
      "Peak OPD mornings often need extra lobby coordination compared to overnight shifts.",
      "De-escalation protocols and hospital admin escalation contacts are mapped before deployment.",
    ],
    supervisionNote:
      "Supervisors coordinate directly with the hospital Medical Superintendent or Facility Officer to align shift posts with OPD and visiting-hour peaks.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Are hospital security guards briefed on polite visitor communication?",
        a: "Yes. Healthcare deployments emphasize calm, respectful communication and clear guidance for patients and attendants.",
      },
      {
        q: "Can female security guards be posted near maternity or female wards?",
        a: "Yes. Female security officers are available for sensitive wards, reception desks, and visitor screening posts.",
      },
      {
        q: "How do guards handle crowded OPD hours?",
        a: "Personnel assist with orderly queue movement, wheelchair access, and keeping main corridors clear for medical staff.",
      },
      {
        q: "Do guards follow patient confidentiality rules?",
        a: "Yes. Personnel are instructed not to photograph, discuss, or share any patient or clinical information.",
      },
    ],
    relatedSlugs: ["female-security-personnel", "cctv-monitoring", "reception-front-desk"],
    relatedIndustries: [{ slug: "healthcare", label: "Healthcare" }],
  },
  "industrial-factory-security": {
    slug: "industrial-factory-security",
    title: "Industrial & Factory Security",
    overview:
      "Gate control, contractor verification, safety awareness and perimeter guarding for manufacturing plants and industrial estates.",
    imageUrl: PUBLIC_IMAGES.services.industrial,
    imageAlt: "Uniformed industrial security officer conducting gate verification at a manufacturing facility",
    paragraphs: [
      "Manufacturing plants and industrial units operate with continuous shift changes, heavy vehicle traffic, raw material deliveries, and third-party contractors. Disciplined gate and perimeter control is essential to safe, orderly plant operations.",
      "RajCommando industrial security teams verify worker and contractor IDs, inspect authorized material gate passes, enforce PPE and safety-zone entry rules at checkpoints, and conduct regular boundary rounds.",
      "Supervisors work closely with plant HR, EHS, and operations leads to maintain strict shift discipline and documented incident reporting.",
    ],
    customerRequirements: [
      "Managing rapid shift-change footfall for hundreds of plant workers without gate bottlenecks",
      "Reconciling inward raw-material and outward finished-goods challans accurately",
      "Enforcing helmet, safety-shoe, and visitor-permit rules at plant entry gates",
      "Patrolling large industrial boundaries, utility yards, and scrap storage overnight",
    ],
    includes: [
      "Main factory gate and weighbridge checkpoint control",
      "Employee shift-change ID verification and orderly entry management",
      "Contractor, transporter, and visitor safety-induction checks",
      "Inward/outward material challan and returnable gate-pass verification",
      "Plant perimeter, utility-yard, and night-shift boundary patrols",
    ],
    whoItIsFor: [
      "Manufacturing plants, foundries, and engineering workshops",
      "Automotive, textile, packaging, and FMCG production units",
      "Industrial parks and captive utility facilities",
    ],
    benefits: [
      "Structured material and vehicle movement documentation",
      "Consistent enforcement of plant PPE and restricted-zone rules",
      "Orderly shift transitions across 3-shift factory schedules",
      "Dedicated supervisor audits and replacement coordination",
    ],
    deploymentConsiderations: [
      "3-shift 24-hour factories require shift overlap planning so gates are never left unstaffed during shift change.",
      "Material-gate guards must be briefed on your specific ERP/manual challan formats.",
      "EHS safety orientation and emergency assembly-point procedures are covered during site induction.",
    ],
    supervisionNote:
      "Plant deployments include daily supervisor roll-call checks, material-register audits, and direct coordination with your plant security or EHS lead.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Do industrial guards verify inward and outward material challans?",
        a: "Yes. Gate personnel verify authorized gate passes and record vehicle and material details according to your plant's SOP.",
      },
      {
        q: "Can RajCommando staff 3-shift 24-hour factory operations?",
        a: "Yes. We structure 3-shift rosters aligned to your plant's shift-change timings with clean handover discipline.",
      },
      {
        q: "Are guards briefed on industrial PPE and safety protocols?",
        a: "Personnel receive site-specific safety briefings covering restricted areas, PPE entry rules, and emergency assembly points prior to posting.",
      },
      {
        q: "How are incidents or unauthorized entries escalated?",
        a: "Guards immediately log the event, alert the site supervisor, and notify your designated plant manager.",
      },
    ],
    relatedSlugs: ["warehouse-logistics-security", "cctv-monitoring", "security-supervisors"],
    relatedIndustries: [{ slug: "industrial-estates", label: "Industrial Estates" }],
  },
  "warehouse-logistics-security": {
    slug: "warehouse-logistics-security",
    title: "Warehouse & Logistics Security",
    overview:
      "Loading bay supervision, vehicle gate administration, seal checks and inventory perimeter security for fulfillment centers and hubs.",
    imageUrl: PUBLIC_IMAGES.services.warehouse,
    imageAlt: "Uniformed RajCommando security guard inspecting gate logs at a logistics warehouse loading bay",
    paragraphs: [
      "Distribution centers, cold-storage hubs, and e-commerce warehouses handle continuous fleet movement and high-value inventory across multiple loading bays. Unverified dock access or incomplete dispatch logs create avoidable operational risk.",
      "RajCommando warehouse security personnel manage truck entry/exit registers, verify driver credentials, check container seal numbers, monitor loading-bay doors during dispatch windows, and patrol storage yards around the clock.",
      "Every post operates under clear documentation standards so logistics managers have reliable records of gate activity and shift coverage.",
    ],
    customerRequirements: [
      "Logging high-volume truck arrivals, driver IDs, and weighbridge entries 24x7",
      "Inspecting container seals and matching dispatch gate passes against vehicle numbers",
      "Monitoring loading docks during night dispatch windows and shift handovers",
      "Preventing unauthorized access to high-value storage zones and open container yards",
    ],
    includes: [
      "Truck gate entry/exit logging and driver credential verification",
      "Loading-bay and dock-door observation during loading and unloading",
      "Container seal-number checks and vehicle-inspection checklists",
      "Authorized staff bag and exit-point screening",
      "Yard and boundary perimeter rounds across night and weekend shifts",
    ],
    whoItIsFor: [
      "E-commerce fulfillment centers and 3PL logistics hubs",
      "FMCG, pharmaceutical, and cold-chain storage warehouses",
      "Container yards, ICDs, and regional distribution depots",
    ],
    benefits: [
      "Accurate vehicle, seal-integrity, and dispatch-bay documentation",
      "Stronger perimeter vigilance around high-value inventory bays",
      "24x7 shift coverage aligned to peak dispatch schedules",
      "Supervisor oversight and verified digital shift attendance",
    ],
    deploymentConsiderations: [
      "Dock-intensive hubs benefit from dedicated bay observers separate from the main truck gate.",
      "Seasonal sales peaks can be supported with scheduled temporary manpower additions.",
      "Gate guards can coordinate directly with site CCTV operators to verify yard alerts.",
    ],
    supervisionNote:
      "Field supervisors audit dock-gate registers and conduct unscheduled night-shift checks across yard and perimeter posts.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can guards maintain truck seal and inward/outward dispatch registers?",
        a: "Yes. Recording vehicle numbers, driver IDs, seal integrity, and timestamps is standard practice at our warehouse gate posts.",
      },
      {
        q: "Do you support seasonal peak-volume warehouse staffing?",
        a: "Yes. Additional temporary posts can be scheduled in coordination with your operations manager during peak dispatch periods.",
      },
      {
        q: "How do warehouse guards coordinate with CCTV monitoring operators?",
        a: "Gate and dock personnel maintain direct communication with control-room operators to verify perimeter alerts or dock activity.",
      },
      {
        q: "Are night yard patrols documented?",
        a: "Yes. Supervisors and assigned guards log patrol rounds and observations during each shift.",
      },
    ],
    relatedSlugs: ["industrial-factory-security", "cctv-monitoring", "security-risk-assessments"],
    relatedIndustries: [{ slug: "warehousing", label: "Warehouses & Logistics" }],
  },
  "retail-shopping-mall-security": {
    slug: "retail-shopping-mall-security",
    title: "Retail & Shopping Mall Security",
    overview:
      "Customer-friendly uniformed personnel for mall concourses, retail showrooms, entry screening and coordination with store management.",
    imageUrl: PUBLIC_IMAGES.services.retail,
    imageAlt: "Uniformed RajCommando security personnel trained for public-facing commercial duties",
    paragraphs: [
      "Shopping malls, high-street showrooms, and retail chains welcome steady customer footfall alongside continuous stock deliveries and late-night closing routines. Security personnel must remain alert while maintaining a welcoming, helpful attitude toward shoppers.",
      "RajCommando retail security officers support main-entrance screening, concourse visibility, weekend crowd guidance, back-of-house delivery checks, and late-evening lock-up verification with store managers.",
      "Supervisors monitor grooming, alertness, and customer-service etiquette across every shift.",
    ],
    customerRequirements: [
      "Maintaining visible entrance deterrence without intimidating retail shoppers",
      "Securing back-of-house receiving corridors, stockrooms, and service elevators",
      "Handling weekend, festive, and promotional sale crowd spikes smoothly",
      "Enforcing disciplined opening/closing lock-ups and mall parking awareness",
    ],
    includes: [
      "Main entrance screening and polite shopper assistance",
      "Concourse, atrium, and parking-level visibility rounds",
      "Back-of-house service corridor and vendor delivery verification",
      "Weekend, sale-event, and festive crowd coordination",
      "Lost-and-found and incident documentation with the mall help desk",
    ],
    whoItIsFor: [
      "Shopping malls, lifestyle centers, and entertainment complexes",
      "Standalone retail showrooms, jewellery, apparel, and electronics stores",
      "Hypermarkets, supermarkets, and multiplex venues",
    ],
    benefits: [
      "Approachable, well-groomed uniformed presence suited to retail brands",
      "Tighter control over service corridors and stockroom deliveries",
      "Smooth staffing support during high-footfall weekend and festive events",
      "Clear daily handover reporting to store and mall operations teams",
    ],
    deploymentConsiderations: [
      "Mall and showroom entrances often require both male and female screening staff.",
      "Retail shift timings typically extend past store closing for inventory and lock-up checks.",
      "Service-corridor posts should be separated from customer-facing concourse posts.",
    ],
    supervisionNote:
      "Retail supervisors align shift coverage around weekend peak hours and conduct regular floor checks with store managers.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can RajCommando support high-footfall weekend or festive mall events?",
        a: "Yes. Additional uniformed personnel can be scheduled for festive seasons, sales, and special promotional events.",
      },
      {
        q: "How are retail guards briefed on customer interaction?",
        a: "Personnel are briefed to greet shoppers politely, provide directions, and escalate any issues calmly to store or mall management.",
      },
      {
        q: "Do you provide both male and female screening staff?",
        a: "Yes. Both male and female security personnel are available for mall entrances and bag-check points.",
      },
      {
        q: "Can guards cover back-of-house loading corridors too?",
        a: "Yes. Service-elevator and vendor-dock posts are routinely included in retail and mall rosters.",
      },
    ],
    relatedSlugs: ["female-security-personnel", "cctv-monitoring", "event-security"],
    relatedIndustries: [{ slug: "retail-malls", label: "Retail & Shopping Malls" }],
  },
  "construction-site-security": {
    slug: "construction-site-security",
    title: "Construction Site Security",
    overview:
      "24-hour perimeter protection, building-material gate checks, labor entry logs, and equipment watch for active construction sites.",
    imageUrl: PUBLIC_IMAGES.services.industrial,
    imageAlt: "RajCommando security guard monitoring a commercial construction site perimeter",
    paragraphs: [
      "Active construction and infrastructure sites store high-value steel, cement, copper cabling, tools, and heavy machinery across open or semi-fenced boundaries. Without strict gate control and overnight perimeter vigilance, sites face material shrinkage and unauthorized entry hazards.",
      "RajCommando provides rugged, attentive construction site security guards who verify contractor labor rosters, inspect material delivery vehicles and outward scrap/tool permits, and patrol site boundaries around the clock.",
      "Our field supervisors adapt post locations as construction progresses from excavation to finishing stages.",
    ],
    customerRequirements: [
      "Protecting stored construction materials, electrical fittings, and heavy tools overnight",
      "Logging daily contractor labor counts and preventing unauthorized site entry",
      "Checking inward aggregate/steel deliveries and outward empty or scrap vehicles",
      "Maintaining basic safety-helmet and visitor check-in compliance at site gates",
    ],
    includes: [
      "24x7 main construction gate access and vehicle checking",
      "Inward material challan and outward tool/scrap gate-pass verification",
      "Contractor labor and visitor entry register maintenance",
      "Nighttime perimeter, store-yard, and basement-slab patrol rounds",
      "Incident escalation to project engineers and site safety officers",
    ],
    whoItIsFor: [
      "Commercial and residential real-estate construction projects",
      "Infrastructure, road-yard, and industrial civil works",
      "Renovation and fit-out sites with active material storage",
    ],
    benefits: [
      "Consistent day-and-night watch over open material yards and equipment",
      "Documented inward and outward vehicle movement logs",
      "Post flexibility as project phases expand or move toward handover",
      "Regular supervisor site inspections across remote or developing locations",
    ],
    deploymentConsiderations: [
      "Temporary guard cabins, lighting around gates, and perimeter visibility should be reviewed during the site survey.",
      "Guard counts often increase once electrical/plumbing fit-out materials arrive on site.",
      "Coordination rules with your site storekeeper and safety officer are established before start.",
    ],
    supervisionNote:
      "Field supervisors conduct unscheduled night checks on perimeter lighting, store-yard locks, and gate registers.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can construction site guard posts be moved as the project progresses?",
        a: "Yes. Post locations and staffing levels can be updated as your site transitions from civil works to interior fit-out.",
      },
      {
        q: "Do guards check outward vehicles leaving construction sites?",
        a: "Yes. Per your site SOP, guards inspect outward vehicle trunks/beds and verify signed gate passes for tools or scrap.",
      },
      {
        q: "Can RajCommando transition a site from construction security to residential/commercial security upon completion?",
        a: "Yes. We can plan a phased transition from construction guarding to permanent facility or society security.",
      },
      {
        q: "What site facilities are needed for construction gate posts?",
        a: "Basic shelter, drinking water, lighting, and lockable register storage at the gate are reviewed during the initial site survey.",
      },
    ],
    relatedSlugs: ["industrial-factory-security", "warehouse-logistics-security", "security-supervisors"],
    relatedIndustries: [{ slug: "industrial-estates", label: "Industrial Estates" }],
  },
  "event-security": {
    slug: "event-security",
    title: "Event Security Services",
    overview:
      "Trained event security personnel and supervisors for guest entry screening, pass verification, crowd coordination, and venue perimeter control.",
    imageUrl: PUBLIC_IMAGES.professionalGuard.src,
    imageAlt: "Uniformed RajCommando event security personnel prepared for venue entry and crowd management",
    paragraphs: [
      "Corporate conferences, exhibitions, college festivals, residential community gatherings, and private functions require organized entry flow, clear VIP/backstage access separation, and calm crowd coordination.",
      "RajCommando provides short-term event security deployments led by experienced field supervisors. Our teams manage invitation/ticket verification, bag-check lanes (with male and female staff), stage/backstage access restriction, parking guidance, and emergency exit readiness.",
      "We coordinate closely with event organizers and venue managers ahead of the event date to map shift timings, entry gates, and contingency escalation.",
    ],
    customerRequirements: [
      "Managing high-volume guest arrivals smoothly without long entry queues",
      "Separating general guest zones from VIP, speaker, or backstage areas",
      "Providing courteous male and female personnel for screening checkpoints",
      "Keeping venue emergency exits unobstructed and coordinating parking flow",
    ],
    includes: [
      "Main gate invitation, badge, or ticket verification support",
      "Male and female personnel for bag and entry screening lanes",
      "VIP lounge, green-room, and backstage access control",
      "Crowd movement guidance and emergency-exit monitoring",
      "On-site supervisor coordination with event planners and venue teams",
    ],
    whoItIsFor: [
      "Corporate conferences, product launches, and trade exhibitions",
      "University convocations, annual functions, and cultural programs",
      "Residential community celebrations and private venues",
    ],
    benefits: [
      "Polite, well-presented personnel suited to guest-facing event environments",
      "Single-point supervisor coordination during live event hours",
      "Short-term flexible deployment aligned to pre-event setup and teardown",
      "Clear briefing on venue exits and emergency escalation procedures",
    ],
    deploymentConsiderations: [
      "Share event date, venue layout, expected guest count, and gate count early for accurate planning.",
      "Pre-event walkthroughs with organizers help finalize pass types and restricted-zone lists.",
      "Coverage typically spans setup, live event hours, and post-event clearance.",
    ],
    supervisionNote:
      "An assigned event supervisor conducts pre-event post briefings and remains on-site or on direct coordination throughout the event.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can we book security guards for a single-day or weekend event?",
        a: "Yes. Both short-term event arrangements and recurring institutional event support are available subject to advance scheduling.",
      },
      {
        q: "What information should we share when requesting event security?",
        a: "Share the venue address, event date(s), expected attendance, number of entry gates, shift hours, and whether female screening staff or VIP zone guards are needed.",
      },
      {
        q: "Do you provide female security personnel for event bag and entry checks?",
        a: "Yes. Female security personnel can be included in event rosters for guest screening and hospitality zones.",
      },
      {
        q: "How far in advance should event security be requested?",
        a: "Sharing requirements at least 7–14 days prior helps our team complete a venue walkthrough, finalize post plans, and allocate personnel.",
      },
    ],
    relatedSlugs: ["female-security-personnel", "security-supervisors", "retail-shopping-mall-security"],
    relatedIndustries: [
      { slug: "corporate-offices", label: "Corporate Offices" },
      { slug: "education-campuses", label: "Education Campuses" },
    ],
  },
  "female-security-personnel": {
    slug: "female-security-personnel",
    title: "Female Security Personnel",
    overview:
      "Trained female security guards for corporate receptions, residential societies, malls, schools, hostels, events, and healthcare wards.",
    imageUrl: PUBLIC_IMAGES.professionalGuard.src,
    imageAlt: "RajCommando security personnel trained for courteous screening and facility protection",
    paragraphs: [
      "Many modern workplaces, educational institutions, hospitals, retail malls, and residential societies require trained female security personnel for respectful visitor screening, girls' hostel entrances, maternity wings, and corporate front desks.",
      "RajCommando recruits, verifies, and trains female security guards who combine firm post discipline with courteous communication. They perform access verification, bag and visitor screening, front-desk coordination, and campus or ward rounds.",
      "Deployments are structured with safe shift scheduling, clear post orders, and active field supervisor support.",
    ],
    customerRequirements: [
      "Conducting respectful bag and entry screening for female visitors, students, and shoppers",
      "Staffing girls' hostels, maternity wards, and school primary wings appropriately",
      "Maintaining poised, welcoming front-desk security at corporate offices",
      "Ensuring safe shift schedules and dedicated supervisor support for deployed staff",
    ],
    includes: [
      "Female visitor and bag screening at commercial, mall, and event entrances",
      "Girls' hostel and educational campus gate and corridor supervision",
      "Hospital maternity, gynecology, and female-ward visitor pass enforcement",
      "Corporate reception and residential clubhouse access management",
      "Shift handover logging and supervisor coordination",
    ],
    whoItIsFor: [
      "Corporate offices, IT parks, and hospitality receptions",
      "Schools, colleges, and girls' residential hostels",
      "Hospitals, shopping malls, events, and housing societies",
    ],
    benefits: [
      "Comfortable, compliant visitor screening for female guests and employees",
      "Polite, disciplined presence across sensitive institutional environments",
      "Seamless integration into mixed-gender site rosters",
      "Screened and site-inducted personnel backed by supervisor oversight",
    ],
    deploymentConsiderations: [
      "Shift timings and safe post facilities (restrooms, sheltered desks) are reviewed during site surveys.",
      "Night-shift female postings should align with applicable local labour rules and safe transport/escort arrangements.",
      "Female guards can be deployed standalone at reception/hostels or alongside male gate teams.",
    ],
    supervisionNote:
      "Field supervisors check post welfare, shift transitions, and clear escalation protocols across all deployments.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Where are female security personnel most commonly deployed?",
        a: "They are commonly posted at corporate reception desks, girls' hostels, schools, hospitals, retail mall entrances, residential clubhouses, and event screening lanes.",
      },
      {
        q: "Can we request a mixed team of male and female guards for one site?",
        a: "Yes. Most corporate, mall, school, and society sites combine male and female personnel under one coordinated site roster.",
      },
      {
        q: "Are female security guards trained on visitor etiquette and screening SOPs?",
        a: "Yes. Personnel receive induction covering polite communication, pass verification, screening etiquette, and emergency escalation.",
      },
      {
        q: "Are night-shift female guards available for hospitals or hostels?",
        a: "Availability for overnight shifts depends on site facilities, statutory compliance requirements, and location; confirm specifics during consultation.",
      },
    ],
    relatedSlugs: ["hostel-security", "hospital-security", "reception-front-desk"],
    relatedIndustries: [
      { slug: "healthcare", label: "Healthcare" },
      { slug: "education-campuses", label: "Education Campuses" },
    ],
  },
  "security-supervisors": {
    slug: "security-supervisors",
    title: "Security Supervisors",
    overview:
      "Dedicated field and site security supervisors managing shift inspections, post discipline, patrol audits, and replacement coordination.",
    imageUrl: PUBLIC_IMAGES.aboutBriefing.src,
    imageAlt: "RajCommando field supervisor conducting a daily shift briefing with uniformed security guards",
    paragraphs: [
      "Even well-trained security guards perform best when supported by active, structured supervision. Multi-post sites, industrial plants, large campuses, and multi-gate townships benefit significantly from dedicated site or roving field supervisors.",
      "RajCommando security supervisors act as the operational bridge between on-site guards and your management team. They verify shift handovers, audit visitor and material registers, monitor attendance, coordinate leave replacements, and lead daily parade briefings.",
      "When incidents occur, supervisors manage on-ground documentation and escalate verified facts promptly to client stakeholders.",
    ],
    customerRequirements: [
      "Relieving facility and HR managers from supervising individual guard shifts daily",
      "Ensuring uniform standards, post alertness, and register accuracy across night shifts",
      "Coordinating timely replacement guards when unplanned absences occur",
      "Having an experienced point of contact for incident investigation and client reviews",
    ],
    includes: [
      "Daily shift roll-call, uniform inspection, and post-order briefing",
      "Audit of visitor logs, material gate passes, and night patrol records",
      "Attendance monitoring and timely replacement coordination",
      "On-site incident verification, escalation, and written reporting",
      "Regular operational review coordination with client site managers",
    ],
    whoItIsFor: [
      "Multi-gate corporate parks, industrial plants, and logistics hubs",
      "Large housing societies and university campuses",
      "Organizations seeking single-point accountability across multiple posts",
    ],
    benefits: [
      "Consistent post quality across both daytime and overnight shifts",
      "Faster resolution of roster changes, leave coverage, and site feedback",
      "Reduced administrative burden on client facility teams",
      "Structured documentation of patrols, inspections, and incidents",
    ],
    deploymentConsiderations: [
      "Sites with 6+ posts per shift often benefit from a dedicated on-site shift supervisor.",
      "Smaller sites receive scheduled and surprise visits from shared area field supervisors.",
      "Supervisor reporting cadence (daily summaries or weekly reviews) is agreed at onboarding.",
    ],
    supervisionNote:
      "Site supervisors report directly to branch operations managers, ensuring multi-tier accountability.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "What is the difference between a dedicated site supervisor and a visiting field supervisor?",
        a: "A dedicated site supervisor is stationed at your premises for full shifts to oversee larger teams, while a visiting field supervisor conducts scheduled and surprise inspections across smaller sites in a zone.",
      },
      {
        q: "Can a supervisor manage guard replacements on short notice?",
        a: "Yes. Coordinating standby replacements for planned leave or unexpected absences is a core supervisor responsibility.",
      },
      {
        q: "Do supervisors inspect night shifts too?",
        a: "Yes. Supervisors conduct unscheduled night-shift checks to verify guard alertness and perimeter patrol completion.",
      },
      {
        q: "Will our facility manager receive a single supervisor contact?",
        a: "Yes. Your assigned site or area supervisor serves as your primary operational liaison.",
      },
    ],
    relatedSlugs: ["corporate-office-security", "industrial-factory-security", "security-risk-assessments"],
    relatedIndustries: [
      { slug: "industrial-estates", label: "Industrial Estates" },
      { slug: "corporate-offices", label: "Corporate Offices" },
    ],
  },
  "reception-front-desk": {
    slug: "reception-front-desk",
    title: "Reception & Front Desk Personnel",
    overview:
      "Presentable, courteous front-desk security and visitor management personnel for corporate offices, business towers, and clinics.",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    imageAlt: "RajCommando front-desk security officer managing corporate visitor registration",
    paragraphs: [
      "The reception desk sets the first impression for visiting clients, candidates, partners, and patients. Organizations increasingly prefer front-desk security personnel who combine polished interpersonal etiquette with alert access-control discipline.",
      "RajCommando reception and front-desk personnel manage visitor check-in workflows, host notifications, temporary badge issuance, courier receipt logging, and lobby observation without creating an intimidating environment.",
      "Every front-desk officer is briefed on your organization's hospitality tone, dress expectations, and restricted-zone rules.",
    ],
    customerRequirements: [
      "Presenting a courteous, articulate first point of contact at corporate lobbies",
      "Verifying visitor appointments and notifying internal hosts smoothly",
      "Controlling access badges, visitor passes, and courier deliveries at reception",
      "Maintaining clear emergency and VIP visitor protocols at the front desk",
    ],
    includes: [
      "Lobby reception greeting and visitor appointment verification",
      "Digital or register-based visitor check-in and badge issuance",
      "Courier, parcel, and vendor reception logging",
      "Contractor permit-to-work sign-in coordination",
      "Lobby observation and after-hours reception handover",
    ],
    whoItIsFor: [
      "Corporate offices, consulting firms, and IT/software companies",
      "Multi-tenant commercial towers and co-working spaces",
      "Diagnostic centers, clinics, and educational administrative blocks",
    ],
    benefits: [
      "Hospitality-oriented demeanor paired with dependable access control",
      "Accurate visitor records supporting workplace safety and compliance",
      "Smooth coordination with internal admin, HR, and facility teams",
      "Consistent coverage during daytime business and extended office hours",
    ],
    deploymentConsiderations: [
      "Language fluency and computer-familiarity needs (for digital visitor tablets) are matched during selection.",
      "Uniform options (blazer/formal corporate attire vs standard security uniform) can be discussed in quotation.",
      "Reliever planning ensures reception desks remain staffed during lunch breaks.",
    ],
    supervisionNote:
      "Supervisors verify grooming standards, visitor-log completeness, and courteous front-desk conduct during routine site visits.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can front-desk personnel operate our digital visitor management tablet or software?",
        a: "Yes. During selection and site induction, personnel are briefed on using your visitor sign-in application or desktop log.",
      },
      {
        q: "Are corporate blazer or formal-attire options available for front-desk staff?",
        a: "Uniform preferences for corporate lobbies can be discussed and finalized during proposal preparation.",
      },
      {
        q: "Can female front-desk security personnel be requested?",
        a: "Yes. Both female and male front-desk personnel are available depending on your lobby requirements.",
      },
      {
        q: "How are courier deliveries handled at reception?",
        a: "Staff verify recipient details, log parcel receipts per your office SOP, and coordinate collection at the lobby desk.",
      },
    ],
    relatedSlugs: ["corporate-office-security", "female-security-personnel", "facility-management"],
    relatedIndustries: [{ slug: "corporate-offices", label: "Corporate Offices" }],
  },
  "facility-management": {
    slug: "facility-management",
    title: "Facility Management Support",
    overview:
      "Integrated site support and supervised facility manpower aligned to commercial offices, residential societies, and institutional schedules.",
    imageUrl: PUBLIC_IMAGES.managementMeeting.src,
    imageAlt: "RajCommando operations team coordinating integrated facility management deployments",
    paragraphs: [
      "Managing separate vendors for physical guarding, front-desk coordination, and day-to-day housekeeping support creates extra vendor-management overhead for property and office administrators.",
      "RajCommando offers coordinated facility management support manpower alongside physical security services, enabling unified attendance oversight, supervisor inspections, and single-point coordination for your site's daily operational needs.",
      "Scope is tailored transparently to the non-technical manpower support functions confirmed in your site agreement.",
    ],
    customerRequirements: [
      "Consolidating security and routine site-support manpower under structured supervision",
      "Maintaining clean, presentable common areas, lobbies, and shared amenities",
      "Ensuring reliable daily shift attendance and leave relief across support teams",
      "Receiving unified reporting and billing coordination from one service partner",
    ],
    includes: [
      "Coordinated deployment of security guards and facility support staff",
      "Daily common-area readiness checks and shift roster administration",
      "Field supervisor oversight across both guarding and support manpower",
      "Attendance verification and replacement coordination",
      "Transparent escalation and client portal visibility",
    ],
    whoItIsFor: [
      "Commercial office buildings and co-working facilities",
      "Residential housing societies and gated townships",
      "Educational campuses, clinics, and institutional buildings",
    ],
    benefits: [
      "Single-point supervisor and account coordination across site support teams",
      "Consistent onboarding, verification, and attendance accountability",
      "Reduced vendor coordination effort for facility managers",
      "Scalable manpower aligned to building occupancy and operating hours",
    ],
    deploymentConsiderations: [
      "Clearly define which functions are included (e.g., guarding, front-desk, housekeeping manpower) vs specialized MEP/engineering contractors.",
      "Consumable and equipment supply responsibilities are clarified in the commercial quotation.",
      "Unified site walk-throughs map both security posts and facility support zones.",
    ],
    supervisionNote:
      "Field supervisors oversee daily attendance, duty checklists, and quality feedback across all deployed facility support staff.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can RajCommando bundle security guards and housekeeping manpower under one contract?",
        a: "Yes. We can prepare a combined proposal covering physical security personnel and supervised housekeeping/facility support manpower.",
      },
      {
        q: "Does facility management include electrical or HVAC engineering repairs?",
        a: "Our core capability focuses on supervised physical security and housekeeping/facility support manpower; confirm any specialized technical requirements during consultation.",
      },
      {
        q: "How is attendance tracked for facility support staff?",
        a: "Support staff follow verified shift check-in workflows overseen by supervisors and visible in authorized client summaries.",
      },
      {
        q: "Can we start with security services and add facility support later?",
        a: "Yes. Existing clients can request additional support manpower anytime through their portal or account contact.",
      },
    ],
    relatedSlugs: ["housekeeping-manpower", "corporate-office-security", "reception-front-desk"],
    relatedIndustries: [
      { slug: "corporate-offices", label: "Corporate Offices" },
      { slug: "residential-societies", label: "Residential Societies" },
    ],
  },
  "housekeeping-manpower": {
    slug: "housekeeping-manpower",
    title: "Housekeeping Manpower Services",
    overview:
      "Screened and supervised housekeeping manpower for corporate offices, residential communities, hospitals, and educational campuses.",
    imageUrl: PUBLIC_IMAGES.managementMeeting.src,
    imageAlt: "RajCommando management reviewing supervised housekeeping and site manpower rosters",
    paragraphs: [
      "Clean, orderly workplaces, lobbies, corridors, and residential common areas directly impact daily hygiene, safety, and visitor impressions. Consistent housekeeping depends on verified staffing, clear area checklists, and dependable shift supervision.",
      "RajCommando provides screened housekeeping manpower for corporate offices, residential societies, clinics, and campuses. Staff follow structured cleaning schedules for workstations, lobbies, washrooms, pantry areas, and common corridors.",
      "Backed by attendance verification and supervisor checks, your facility gains predictable daily manpower coverage.",
    ],
    customerRequirements: [
      "Ensuring verified, punctual housekeeping staff across morning and daytime shifts",
      "Maintaining hygienic washrooms, lobbies, meeting rooms, and common corridors",
      "Covering unplanned staff absences promptly without disrupting office cleanliness",
      "Coordinating cleaning schedules around office hours or patient/student movement",
    ],
    includes: [
      "Screened housekeeping staff aligned to your site shift schedule",
      "Daily lobby, workstation, washroom, and common-area cleaning routines",
      "Pantry support and meeting-room turnaround assistance where specified",
      "Waste-segregation movement to designated building collection points",
      "Supervisor attendance checks and replacement coordination",
    ],
    whoItIsFor: [
      "Corporate offices, IT workspaces, and commercial complexes",
      "Housing societies and residential apartment common areas",
      "Schools, colleges, clinics, and retail spaces",
    ],
    benefits: [
      "Verified workforce onboarding and uniform standards",
      "Predictable shift coverage with supervisor-managed relief",
      "Clear area-wise checklists coordinated with your admin team",
      "Convenient pairing with on-site RajCommando security teams",
    ],
    deploymentConsiderations: [
      "Clarify during quotation whether cleaning chemicals, tools, and consumables are client-supplied or vendor-supplied.",
      "Staggered early-morning shifts help complete deep cleaning before staff arrive.",
      "Hospital and food-area sites require heightened hygiene briefing during induction.",
    ],
    supervisionNote:
      "Field supervisors check daily attendance, uniform cleanliness, and area-checklist completion during site visits.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Are housekeeping staff background-verified like security guards?",
        a: "Yes. All deployed personnel complete identity and document verification during onboarding prior to site placement.",
      },
      {
        q: "Who supplies cleaning chemicals and equipment?",
        a: "Material supply arrangements (client-provided vs agency-provided consumables) are specified transparently in your commercial quotation.",
      },
      {
        q: "Can we request morning-shift housekeeping before office hours start?",
        a: "Yes. Shift timings can be configured around pre-opening cleaning or full-day upkeep.",
      },
      {
        q: "Can housekeeping staff be managed alongside our security guard deployment?",
        a: "Yes. Unified supervision simplifies daily attendance tracking and communication for your facility team.",
      },
    ],
    relatedSlugs: ["facility-management", "corporate-office-security", "housing-society-apartment-security"],
    relatedIndustries: [
      { slug: "corporate-offices", label: "Corporate Offices" },
      { slug: "residential-societies", label: "Residential Societies" },
    ],
  },
  "security-risk-assessments": {
    slug: "security-risk-assessments",
    title: "Security Risk Assessments",
    overview:
      "Structured on-site walkthroughs to map entry gates, blind spots, shift coverage, and post-wise security manpower plans.",
    imageUrl: PUBLIC_IMAGES.clientMeeting.src,
    imageAlt: "RajCommando operations specialists reviewing site security risk assessments with a client",
    paragraphs: [
      "Deploying guards without studying a property's physical layout often leads to overstaffing at low-risk doors while leaving loading bays, perimeter gaps, or blind corridors uncovered.",
      "RajCommando conducts practical on-site security assessments as part of deployment planning. Our operations specialists walk your perimeter, inspect gates, lighting, visitor flow, CCTV coverage, and shift patterns, and recommend a clear post-wise staffing and SOP plan.",
      "Assessments give property owners and facility managers factual visibility into site vulnerabilities and practical mitigation steps before committing to a roster.",
    ],
    customerRequirements: [
      "Determining exact guard and supervisor counts before requesting a formal budget",
      "Identifying perimeter blind spots, unmonitored side gates, and lighting gaps",
      "Designing practical post instructions and escalation trees for new facilities",
      "Reviewing existing guard rosters to improve shift coverage efficiency",
    ],
    includes: [
      "Physical walkthrough of entry gates, lobbies, loading docks, and boundaries",
      "Review of daytime vs nighttime footfall and vehicle traffic patterns",
      "Identification of blind spots, lighting gaps, and CCTV placement needs",
      "Post-wise manpower recommendation (guards, female staff, supervisors)",
      "Draft post responsibilities and escalation checklist for site readiness",
    ],
    whoItIsFor: [
      "Organizations opening new offices, warehouses, factories, or campuses",
      "Housing societies and commercial buildings reviewing existing guard setups",
      "Event organizers planning multi-gate temporary venue protection",
    ],
    benefits: [
      "Right-sized guard deployment aligned to actual property risks",
      "Clear post-by-post responsibility mapping prior to contract start",
      "Practical recommendations on physical access, lighting, and CCTV pairing",
      "Transparent basis for commercial quotation comparison",
    ],
    deploymentConsiderations: [
      "An authorized site representative should accompany the walkthrough to share operating hours and restricted zones.",
      "Complex industrial or multi-building campuses may require both daytime and evening walkthrough observations.",
      "Assessments are practical operational reviews and do not replace specialized cyber or statutory fire-safety audits.",
    ],
    supervisionNote:
      "Findings are reviewed directly by operations leads to translate site observations into clear post orders for field supervisors.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Do I need to know the exact number of guards before requesting a quote?",
        a: "No. You can request a site assessment during enquiry, and our operations team will recommend post-wise guard and supervisor counts after reviewing your premises.",
      },
      {
        q: "What does a typical site security assessment examine?",
        a: "We inspect perimeter fencing, main and service gates, visitor/delivery flow, basement/yard lighting, existing camera blind spots, and shift timings.",
      },
      {
        q: "Does an assessment help optimize security costs?",
        a: "Yes. Matching static posts and roving patrol beats to actual operating hours helps avoid unnecessary posts while strengthening weak points.",
      },
      {
        q: "Does RajCommando conduct cyber or fire-engineering certifications?",
        a: "Our assessments focus on physical guarding, access control, patrol coverage, and CCTV observation workflows rather than IT penetration testing or statutory fire certification.",
      },
    ],
    relatedSlugs: ["security-supervisors", "cctv-monitoring", "industrial-factory-security"],
    relatedIndustries: [
      { slug: "warehousing", label: "Warehouses & Logistics" },
      { slug: "industrial-estates", label: "Industrial Estates" },
    ],
  },
  "cctv-monitoring": {
    slug: "cctv-monitoring",
    title: "CCTV Monitoring & Control Room Support",
    overview:
      "Dedicated control-room operators for continuous camera observation, anomaly logging and coordinated escalation with on-site guards.",
    imageUrl: PUBLIC_IMAGES.services.monitoring,
    imageAlt: "Trained RajCommando operator monitoring CCTV surveillance screens in a security control room",
    paragraphs: [
      "Surveillance cameras are only effective when actively monitored by attentive, disciplined personnel. Unmonitored NVR setups record events after the fact rather than alerting ground teams while activity is unfolding.",
      "RajCommando provides trained control-room operators who observe your existing camera feeds, log unusual perimeter or gate activity, monitor camera health, and coordinate immediately via radio or phone with on-site guards.",
      "Operators follow strict confidentiality and data-handling rules, ensuring footage access and incident clips remain strictly controlled by your authorized representatives.",
    ],
    customerRequirements: [
      "Having trained operators actively watch multi-camera screens across 24-hour shifts",
      "Connecting control-room sightings immediately to roving night guards on the ground",
      "Tracking offline cameras, blind spots, and timestamped incident logs daily",
      "Enforcing strict privacy and non-disclosure around surveillance footage",
    ],
    includes: [
      "Dedicated shift-wise CCTV console observation at your site control room",
      "Real-time radio or phone coordination with on-ground gate and patrol guards",
      "Daily camera-health, uptime, and blind-spot status logging",
      "Timestamped incident observation and escalation reports",
      "Strict access control and confidentiality around surveillance feeds",
    ],
    whoItIsFor: [
      "Corporate campuses, IT parks, and multi-gate townships",
      "Warehouses, industrial plants, and container yards",
      "Hospitals, universities, and retail shopping malls",
    ],
    benefits: [
      "Faster ground verification of perimeter alerts and gate congestion",
      "Documented timestamp logs supporting operational incident reviews",
      "Responsible handling of surveillance privacy and authorized clip access",
      "Seamless operation on your existing NVR/VMS camera infrastructure",
    ],
    deploymentConsiderations: [
      "Control-room monitoring operates on your existing site CCTV hardware and recording infrastructure.",
      "Personal mobile phone restrictions and authorized-viewer lists should be set in the control-room SOP.",
      "Combining CCTV operators with roving night guards expands coverage across large perimeters.",
    ],
    supervisionNote:
      "Control-room logs, camera downtime checklists, and escalation response records are audited regularly by field supervisors.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Does RajCommando operate on our existing CCTV setup?",
        a: "Yes. Our trained operators work with your existing NVR/VMS console and camera network inside your site control room.",
      },
      {
        q: "How is surveillance footage privacy protected?",
        a: "Operators follow strict non-disclosure protocols; personal phones are restricted in monitoring rooms and footage is accessed or exported only by authorized client contacts.",
      },
      {
        q: "Can control-room operators coordinate with night-shift guards?",
        a: "Yes. Operators stay in direct communication with gate and patrol personnel to verify perimeter alerts immediately.",
      },
      {
        q: "Are camera downtime issues reported?",
        a: "Yes. Operators log offline cameras, blurred lenses, or blind spots in the daily shift handover report for maintenance follow-up.",
      },
    ],
    relatedSlugs: ["warehouse-logistics-security", "corporate-office-security", "security-risk-assessments"],
    relatedIndustries: [
      { slug: "warehousing", label: "Warehouses & Logistics" },
      { slug: "corporate-offices", label: "Corporate Offices" },
    ],
  },
};

// Assign corporate-office-security cleanly (already defined first in object literal above; guard against placeholder)
export function getServiceContentProfile(slug: string): ServiceContentProfile {
  const key = slug as ServiceSlug;
  if (PUBLIC_SERVICE_CATALOG[key]) {
    return PUBLIC_SERVICE_CATALOG[key];
  }

  const normalizedTitle = slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  const isResidential = /society|hostel|residential/.test(slug);
  const isIndustrial = /industrial|construction|warehouse/.test(slug);
  const isMonitoring = /cctv|risk|assessment/.test(slug);

  const imageUrl = isMonitoring
    ? PUBLIC_IMAGES.services.monitoring
    : isResidential
      ? PUBLIC_IMAGES.services.residential
      : isIndustrial
        ? PUBLIC_IMAGES.services.industrial
        : PUBLIC_IMAGES.professionalGuard.src;

  return {
    slug,
    title: normalizedTitle,
    overview: `Structured ${normalizedTitle.toLowerCase()} delivered by screened, site-inducted RajCommando personnel with dedicated field supervision.`,
    imageUrl,
    imageAlt: `RajCommando ${normalizedTitle.toLowerCase()} operations`,
    paragraphs: [
      `RajCommando Security Services delivers structured ${normalizedTitle.toLowerCase()} tailored to your site's operating hours, visitor footfall, and access-control requirements.`,
      "Every assignment is backed by screened personnel, documented post instructions, supervisor-led inspections, and transparent attendance coordination.",
    ],
    customerRequirements: [
      "Consistent entry/exit access verification aligned to site operating hours",
      "Reliable shift handovers and timely replacement coordination",
      "Clear incident documentation and escalation to authorized site contacts",
    ],
    includes: [
      "Screened and site-inducted uniformed personnel",
      "Access verification and visitor assistance",
      "Documented shift handovers and post registers",
      "Field supervisor oversight and replacement support",
    ],
    whoItIsFor: [
      "Commercial organizations and institutions",
      "Residential communities and campuses",
      "Industrial, logistics, and event venues",
    ],
    benefits: [
      "Dependable shift coverage with supervisor accountability",
      "Courteous, disciplined personnel trained for site etiquette",
      "Transparent communication and escalation workflows",
    ],
    deploymentConsiderations: [
      "Post locations, shift timings, and access rules are finalized during site assessment.",
      "Dedicated or visiting field supervision is structured according to site size.",
    ],
    supervisionNote:
      "Assigned field supervisors conduct regular site checks and coordinate directly with your site representative.",
    process: DEFAULT_PROCESS,
    faqs: PUBLIC_SERVICE_CATALOG["corporate-office-security"].faqs,
    relatedSlugs: ["corporate-office-security", "residential-security", "industrial-factory-security"],
    relatedIndustries: [{ slug: "corporate-offices", label: "Corporate Offices" }],
  };
}
