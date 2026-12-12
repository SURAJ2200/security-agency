import { PUBLIC_IMAGES } from "@/components/public/PublicUI";

export type ServiceContentProfile = {
  slug: string;
  title: string;
  overview: string;
  imageUrl: string;
  imageAlt: string;
  paragraphs: string[];
  includes: string[];
  whoItIsFor: string[];
  benefits: string[];
  supervisionNote: string;
  process: string[];
  faqs: Array<{ q: string; a: string }>;
  relatedSlugs: string[];
};

const DEFAULT_PROCESS = [
  "Initial requirement consultation covering site type, shift hours and staffing needs.",
  "Site assessment and post-wise responsibility mapping with your operations contact.",
  "Deployment plan and formal commercial quotation.",
  "Screened, inducted personnel assignment with documented post instructions.",
  "Supervisor-led shift verification, attendance monitoring and ongoing client review.",
];

export const PUBLIC_SERVICE_CATALOG: Record<string, ServiceContentProfile> = {
  "corporate-office-security": {
    slug: "corporate-office-security",
    title: "Corporate Office Security",
    overview:
      "Front-desk security officers, visitor verification, access management and lobby coordination for corporate workplaces and IT parks.",
    imageUrl: PUBLIC_IMAGES.services.corporate,
    imageAlt: "Uniformed Indian corporate security officer managing visitor reception at an office lobby",
    paragraphs: [
      "Modern corporate offices and commercial towers balance open hospitality for clients and employees with disciplined access control. RajForce assigns trained, presentable security personnel who represent your organization professionally at every entry point.",
      "Our officers manage visitor registration, badge issuance, vendor check-in, material movement logs and lobby perimeter awareness while coordinating directly with your facility and administration teams.",
      "Every corporate deployment is supported by documented post orders, verified shift handovers and regular field supervisor checks so daily coverage remains consistent across all shifts.",
    ],
    includes: [
      "Reception and main-lobby security desk staffing",
      "Visitor verification, pass issuance and escort coordination",
      "Employee access-card and turnstile monitoring",
      "Vendor, courier and material gate-pass documentation",
      "After-hours floor checks and lock-up verification",
      "Incident escalation and daily shift handover reporting",
    ],
    whoItIsFor: [
      "Corporate headquarters and multi-tenant office towers",
      "IT parks, technology campuses and BPO facilities",
      "Co-working spaces, financial offices and consulting firms",
    ],
    benefits: [
      "Courteous, disciplined front-desk presence aligned with corporate etiquette",
      "Structured visitor and contractor logs for workplace accountability",
      "Supervisor-led shift continuity and timely leave replacement coordination",
      "Clear communication channels with your facility management team",
    ],
    supervisionNote:
      "Field supervisors conduct scheduled and surprise inspections to verify uniform standards, post register accuracy and shift handover compliance.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can RajForce provide both lobby reception guards and perimeter personnel?",
        a: "Yes. Deployments can combine front-desk security officers with basement parking, loading bay and perimeter gate personnel under one unified roster.",
      },
      {
        q: "How do guards coordinate with our office administration team?",
        a: "Post instructions are finalized with your admin or facility lead before deployment, and supervisors act as a single point of contact for daily coordination.",
      },
      {
        q: "Are night-shift and weekend coverage options available?",
        a: "Yes. We staff 8-hour or 12-hour rotational shifts depending on your building's operating hours and regulatory requirements.",
      },
      {
        q: "How is guard attendance verified?",
        a: "Assigned personnel record shift attendance through verified check-in workflows visible to supervisors and authorized client portal users.",
      },
    ],
    relatedSlugs: ["cctv-monitoring", "industrial-factory-security", "residential-security"],
  },
  "residential-security": {
    slug: "residential-security",
    title: "Residential & Society Security",
    overview:
      "24-hour gate management, visitor verification, perimeter patrols and courteous resident support for housing societies and gated communities.",
    imageUrl: PUBLIC_IMAGES.services.residential,
    imageAlt: "Uniformed RajForce security guard verifying entry at a residential society gate",
    paragraphs: [
      "Residential societies, apartment complexes and gated townships rely on attentive, approachable security teams who protect community boundaries while assisting residents, families and guests politely.",
      "RajForce gate personnel verify visitor entries, domestic help and delivery movement, manage barrier gates and maintain clear communication with Managing Committees and estate managers.",
      "Our field supervisors monitor shift discipline, night-patrol alertness and handover records so residents experience dependable day-and-night coverage.",
    ],
    includes: [
      "Main-gate and boom-barrier access management",
      "Guest, delivery and service-staff entry verification",
      "Night perimeter rounds and common-area checks",
      "Parking discipline and club-house entry support",
      "Emergency escalation to society management and local authorities",
    ],
    whoItIsFor: [
      "Co-operative housing societies and RWA-managed townships",
      "High-rise residential apartments and villa communities",
      "Serviced residential enclaves and senior-living campuses",
    ],
    benefits: [
      "Polite, resident-friendly conduct paired with firm gate discipline",
      "Accurate visitor and domestic-staff movement records",
      "Dependable 24×7 rotational shift coverage with supervisor oversight",
      "Transparent attendance and incident visibility for committee members",
    ],
    supervisionNote:
      "Assigned field supervisors conduct regular society visits and review night-shift patrol and gate logs with the RWA or estate office.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can female security guards be included for residential societies?",
        a: "Yes. Female security personnel can be assigned for main gates, clubhouses and visitor screening posts based on your society's requirement.",
      },
      {
        q: "How are delivery riders and contractors managed at the gate?",
        a: "Personnel follow your society's intercom or app-based approval rules and record entry/exit details before granting access.",
      },
      {
        q: "What happens if a guard is on leave?",
        a: "Supervisors coordinate trained replacement personnel from standby rosters to maintain uninterrupted gate coverage.",
      },
      {
        q: "Do guards assist during medical or fire emergencies?",
        a: "Yes. Personnel are briefed on emergency escalation procedures, gate clearance for ambulances/fire tenders and immediate resident notification.",
      },
    ],
    relatedSlugs: ["corporate-office-security", "cctv-monitoring", "hospital-security"],
  },
  "industrial-factory-security": {
    slug: "industrial-factory-security",
    title: "Industrial & Factory Security",
    overview:
      "Gate control, contractor verification, safety awareness and perimeter guarding for manufacturing plants and industrial estates.",
    imageUrl: PUBLIC_IMAGES.services.industrial,
    imageAlt: "Uniformed industrial security officer conducting gate verification at a manufacturing facility",
    paragraphs: [
      "Manufacturing plants and industrial units operate with continuous shift changes, heavy vehicle traffic, raw material deliveries and visiting contractors. Disciplined gate and perimeter control is essential to safe, orderly plant operations.",
      "RajForce industrial security teams verify employee and contractor IDs, inspect authorized material gate passes, enforce PPE/safety entry rules at designated checkpoints and conduct regular boundary rounds.",
      "Supervisors work closely with plant HR, EHS and operations heads to maintain strict shift discipline and documented incident reporting.",
    ],
    includes: [
      "Main factory gate and weighbridge checkpoint control",
      "Employee shift-change crowd and ID verification",
      "Contractor, vendor and visitor safety induction checks",
      "Inward/outward material challan and gate-pass verification",
      "Plant perimeter, scrap-yard and utility-area patrols",
    ],
    whoItIsFor: [
      "Manufacturing plants and engineering workshops",
      "Automotive, textile, chemical and FMCG production units",
      "Industrial parks and captive power/utility facilities",
    ],
    benefits: [
      "Structured material and vehicle movement documentation",
      "Support for plant safety rules and restricted-zone access",
      "Experienced shift-change management for large workforces",
      "Dedicated supervisor audits and replacement coordination",
    ],
    supervisionNote:
      "Plant deployments include daily supervisor roll-call checks, register audits and direct coordination with your plant security or EHS lead.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Do industrial guards check inward and outward material challans?",
        a: "Yes. Gate personnel verify authorized gate passes and record vehicle/material details according to your plant's SOP.",
      },
      {
        q: "Can RajForce staff 3-shift 24-hour factory operations?",
        a: "Yes. We structure 3-shift rosters aligned to your plant's shift-change timings with overlap for clean handovers.",
      },
      {
        q: "Are guards briefed on industrial safety protocols?",
        a: "Personnel receive site-specific safety briefings covering restricted areas, PPE zones and emergency assembly points prior to posting.",
      },
      {
        q: "How are incidents or unauthorized entries escalated?",
        a: "Guards immediately log the event, alert the site supervisor and notify your designated plant manager.",
      },
    ],
    relatedSlugs: ["warehouse-logistics-security", "cctv-monitoring", "corporate-office-security"],
  },
  "warehouse-logistics-security": {
    slug: "warehouse-logistics-security",
    title: "Warehouse & Logistics Security",
    overview:
      "Loading bay supervision, vehicle gate administration, seal checks and inventory perimeter security for fulfillment centers and hubs.",
    imageUrl: PUBLIC_IMAGES.services.warehouse,
    imageAlt: "Uniformed RajForce security guard inspecting gate logs at a logistics warehouse loading bay",
    paragraphs: [
      "Distribution centers, cold-storage hubs and e-commerce warehouses depend on fast yet accountable vehicle and cargo movement. Unverified dock access or incomplete dispatch logs create avoidable operational risk.",
      "RajForce warehouse security personnel manage truck entry/exit registers, verify driver credentials, monitor loading-bay doors during dispatch windows and patrol storage perimeters around the clock.",
      "Every post operates under clear documentation standards so logistics managers have reliable records of gate activity and shift coverage.",
    ],
    includes: [
      "Truck gate entry/exit logging and driver verification",
      "Loading-bay and dock-door observation during dispatch",
      "Seal-number checks and vehicle-inspection checklists",
      "Staff bag/exit-point screening where authorized",
      "Yard and perimeter rounds across night and weekend shifts",
    ],
    whoItIsFor: [
      "E-commerce fulfillment centers and 3PL logistics hubs",
      "FMCG, pharma and cold-chain storage warehouses",
      "Container yards and regional distribution depots",
    ],
    benefits: [
      "Accurate vehicle, seal and dispatch-bay documentation",
      "Reduced unauthorized access near high-value storage racks",
      "24×7 shift coverage aligned to peak loading schedules",
      "Supervisor oversight and digital attendance tracking",
    ],
    supervisionNote:
      "Field supervisors audit dock-gate registers and conduct unscheduled night-shift checks across yard and perimeter posts.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can guards maintain truck seal and inward/outward registers?",
        a: "Yes. Recording vehicle numbers, driver IDs, seal integrity and timestamps is standard practice at our warehouse gate posts.",
      },
      {
        q: "Do you support seasonal peak-volume staffing?",
        a: "Yes. Additional temporary posts can be scheduled in coordination with your operations manager during peak dispatch periods.",
      },
      {
        q: "How do warehouse guards coordinate with CCTV operators?",
        a: "Gate and dock personnel work alongside monitoring teams to verify perimeter alerts or loading-bay activity.",
      },
      {
        q: "Are night patrols documented?",
        a: "Yes. Supervisors and assigned guards log patrol rounds and any observations during each shift.",
      },
    ],
    relatedSlugs: ["industrial-factory-security", "cctv-monitoring", "corporate-office-security"],
  },
  "hospital-security": {
    slug: "hospital-security",
    title: "Healthcare & Hospital Security",
    overview:
      "Calm, empathetic security personnel for hospital lobbies, emergency bays, visitor regulation and coordination with medical staff.",
    imageUrl: PUBLIC_IMAGES.services.healthcare,
    imageAlt: "Uniformed RajForce security officer ready for courteous visitor and facility assistance",
    paragraphs: [
      "Hospitals and diagnostic centers require a calm, reassuring security presence. Personnel must regulate visiting hours, keep emergency corridors clear and protect staff and patients without creating tension.",
      "RajForce healthcare security officers are briefed on patient-sensitive communication, emergency-bay traffic clearance, ICU/ward visitor pass discipline and respectful coordination with nursing and hospital administration teams.",
      "We prioritize steady demeanor, clear communication and strict respect for patient privacy.",
    ],
    includes: [
      "OPD lobby and reception queue assistance",
      "Emergency/ambulance bay clearance and traffic coordination",
      "ICU, maternity and restricted-ward visitor pass enforcement",
      "Night-shift staff safety escorts and campus rounds",
      "Respectful de-escalation and coordination with hospital administration",
    ],
    whoItIsFor: [
      "Multi-specialty hospitals and trauma centers",
      "Maternity clinics, nursing homes and diagnostic chains",
      "Medical colleges and pharmaceutical research campuses",
    ],
    benefits: [
      "Calm, empathetic communication with patients and families",
      "Unobstructed ambulance and emergency-corridor movement",
      "Support for medical staff during peak OPD and visiting hours",
      "Strict adherence to healthcare privacy and confidentiality",
    ],
    supervisionNote:
      "Supervisors coordinate directly with the hospital Medical Superintendent or Facility Officer to align shift posts with OPD and visiting-hour peaks.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Are hospital security guards trained in polite visitor communication?",
        a: "Yes. Healthcare deployments emphasize calm, respectful communication and clear guidance for patients and attendants.",
      },
      {
        q: "Can female security guards be posted near maternity or female wards?",
        a: "Yes. Female security officers are available for sensitive wards, reception desks and visitor screening posts.",
      },
      {
        q: "How do guards handle crowded OPD hours?",
        a: "Personnel assist with orderly queue movement, wheelchair access and keeping main corridors clear for medical staff.",
      },
      {
        q: "Do guards respect patient confidentiality?",
        a: "Yes. Personnel are instructed not to photograph, discuss or share any patient or clinical information.",
      },
    ],
    relatedSlugs: ["corporate-office-security", "residential-security", "cctv-monitoring"],
  },
  "retail-shopping-mall-security": {
    slug: "retail-shopping-mall-security",
    title: "Retail & Shopping Mall Security",
    overview:
      "Customer-friendly uniformed personnel for mall concourses, retail showrooms, entry screening and coordination with store management.",
    imageUrl: PUBLIC_IMAGES.services.retail,
    imageAlt: "Uniformed RajForce security personnel trained for public-facing commercial duties",
    paragraphs: [
      "Shopping malls, high-street showrooms and retail chains welcome high daily footfall. Security personnel must remain vigilant while maintaining a welcoming, helpful attitude toward shoppers and tenants.",
      "RajForce retail security officers support entrance screening, concourse visibility, crowd guidance during weekend or festive peaks, delivery-corridor checks and prompt coordination with mall management.",
      "Supervisors monitor grooming, alertness and customer-service etiquette across every shift.",
    ],
    includes: [
      "Main entrance screening and shopper guidance",
      "Concourse, atrium and parking-level visibility rounds",
      "Service-corridor and tenant delivery verification",
      "Weekend, sale-event and festive crowd coordination",
      "Lost-and-found and incident documentation with mall desk",
    ],
    whoItIsFor: [
      "Shopping malls and entertainment complexes",
      "Standalone retail showrooms, jewellery and electronics stores",
      "Hypermarkets, supermarkets and multiplexes",
    ],
    benefits: [
      "Approachable, well-groomed uniformed presence for shoppers",
      "Steady floor visibility that deters disorderly conduct",
      "Smooth coordination during high-footfall promotional events",
      "Clear daily reporting to store and mall operations teams",
    ],
    supervisionNote:
      "Retail supervisors review shift rosters around weekend peak hours and conduct regular floor checks with store managers.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Can RajForce support high-footfall weekend or festive mall events?",
        a: "Yes. Additional uniformed personnel can be scheduled for festive seasons, sales and special mall events.",
      },
      {
        q: "How are retail guards briefed on customer interaction?",
        a: "Personnel are trained to greet visitors politely, offer directions and escalate issues calmly to mall management.",
      },
      {
        q: "Do you provide both male and female screening staff?",
        a: "Yes. Both male and female personnel are available for mall entrances and bag-check points.",
      },
      {
        q: "Can guards cover back-of-house loading corridors too?",
        a: "Yes. Service-elevator and vendor-dock posts are included in comprehensive mall rosters.",
      },
    ],
    relatedSlugs: ["corporate-office-security", "cctv-monitoring", "warehouse-logistics-security"],
  },
  "cctv-monitoring": {
    slug: "cctv-monitoring",
    title: "CCTV Monitoring & Control Room Support",
    overview:
      "Dedicated control-room operators for continuous camera observation, anomaly logging and coordinated escalation with on-site guards.",
    imageUrl: PUBLIC_IMAGES.services.monitoring,
    imageAlt: "Trained RajForce operator monitoring CCTV surveillance screens in a security control room",
    paragraphs: [
      "Surveillance cameras are only effective when actively monitored by attentive, disciplined personnel. RajForce provides trained control-room operators who observe authorized camera feeds, log unusual activity and coordinate directly with on-site guards and facility managers.",
      "Operators follow strict confidentiality and data-handling protocols, ensuring footage access and incident clips are shared only with authorized client representatives.",
      "When paired with on-ground guarding, control-room monitoring strengthens perimeter awareness across large campuses, warehouses and residential townships.",
    ],
    includes: [
      "Dedicated shift-wise CCTV console observation",
      "Real-time radio/phone coordination with on-ground guards",
      "Camera health and blind-spot status logging",
      "Timestamped incident observation and escalation reports",
      "Strict access control and confidentiality around surveillance feeds",
    ],
    whoItIsFor: [
      "Corporate campuses, IT parks and multi-gate townships",
      "Warehouses, industrial plants and logistics yards",
      "Hospitals, educational campuses and retail malls",
    ],
    benefits: [
      "Faster coordination between control room and ground patrol posts",
      "Documented timestamp logs for operational reviews",
      "Responsible handling of surveillance privacy and authorized access",
      "Seamless integration with existing client camera infrastructure",
    ],
    supervisionNote:
      "Control-room logs and escalation response records are audited regularly by field supervisors and operations leads.",
    process: DEFAULT_PROCESS,
    faqs: [
      {
        q: "Does RajForce operate on our existing CCTV setup?",
        a: "Yes. Our trained operators work with your existing NVR/VMS console and camera network at your site control room.",
      },
      {
        q: "How is footage privacy protected?",
        a: "Operators follow strict non-disclosure rules; personal phones are restricted in monitoring rooms and clips are shared only with authorized client contacts.",
      },
      {
        q: "Can control-room operators coordinate with night-shift guards?",
        a: "Yes. Operators maintain direct communication with gate and patrol personnel to verify perimeter alerts immediately.",
      },
      {
        q: "Are camera downtime issues reported?",
        a: "Yes. Operators log any offline cameras or blind spots in the daily shift handover report for maintenance follow-up.",
      },
    ],
    relatedSlugs: ["corporate-office-security", "warehouse-logistics-security", "industrial-factory-security"],
  },
};

export function getServiceContentProfile(slug: string): ServiceContentProfile {
  if (PUBLIC_SERVICE_CATALOG[slug]) {
    return PUBLIC_SERVICE_CATALOG[slug];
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
    overview: `Professional ${normalizedTitle.toLowerCase()} delivered by trained, verified RajForce personnel with dedicated field supervision.`,
    imageUrl,
    imageAlt: `RajForce ${normalizedTitle.toLowerCase()} operations`,
    paragraphs: [
      `RajForce Security Services delivers structured ${normalizedTitle.toLowerCase()} tailored to your site's operating hours, visitor footfall and access-control requirements.`,
      "Every assignment is backed by screened personnel, clear post instructions, supervisor-led inspections and transparent attendance coordination.",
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
      "Industrial, logistics and event venues",
    ],
    benefits: [
      "Dependable shift coverage with supervisor accountability",
      "Courteous, disciplined personnel trained for site etiquette",
      "Transparent communication and escalation workflows",
    ],
    supervisionNote:
      "Assigned field supervisors conduct regular site checks and coordinate directly with your site representative.",
    process: DEFAULT_PROCESS,
    faqs: PUBLIC_SERVICE_CATALOG["corporate-office-security"].faqs,
    relatedSlugs: ["corporate-office-security", "residential-security", "industrial-factory-security"],
  };
}
