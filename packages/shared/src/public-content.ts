export type ContentSectionBlock = {
  heading: string;
  body: string;
  bullets?: string[];
  linkTo?: string;
  linkLabel?: string;
};

export type FaqCategory = {
  category: string;
  items: Array<{ q: string; a: string; linkTo?: string; linkLabel?: string }>;
};

export type LegalSection = {
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
};

export const WHY_CHOOSE_US_SECTIONS: ContentSectionBlock[] = [
  {
    heading: "Professionalism and Uniform Standards",
    body: "Security personnel are often the first representatives visitors, residents, and employees interact with on your premises. RajCommando emphasizes neat uniform standards, punctual shift readiness, and calm, courteous conduct across every post.",
  },
  {
    heading: "Structured Personnel Selection",
    body: "Candidates undergo application screening, identity and address document collection, and role-fit evaluation before onboarding so personnel match the communication and physical demands of your site.",
  },
  {
    heading: "Pre-Deployment Orientation and Training",
    body: "Before assignment, personnel receive classroom orientation covering visitor handling, gate documentation, emergency escalation, and post discipline, followed by site-specific induction on your property rules.",
  },
  {
    heading: "Clear Client and Site Communication",
    body: "Each deployment maintains clear post instructions and named operational contacts so facility managers, housing committees, and plant leads know exactly whom to reach for daily coordination.",
  },
  {
    heading: "Dedicated Field Supervision",
    body: "Field supervisors conduct scheduled and unscheduled site inspections across day and night shifts to audit registers, verify uniform compliance, and support on-site guards.",
    linkTo: "/services/security-supervisors",
    linkLabel: "Learn about Security Supervisors",
  },
  {
    heading: "Verified Attendance Management",
    body: "Shift check-ins are recorded through structured verification workflows—supporting geofence and QR verification where configured—reducing manual register errors and improving attendance visibility.",
    linkTo: "/technology",
    linkLabel: "Explore Our Operations Platform",
  },
  {
    heading: "Replacement and Roster Coordination",
    body: "Planned leave and unexpected absences are managed through supervisor-coordinated standby replacements and digital shift rosters to help sustain continuous post coverage.",
  },
  {
    heading: "Documented Incident Reporting",
    body: "Site irregularities, access breaches, and safety hazards are recorded factually in shift logs and escalated through structured incident workflows with audit trails.",
  },
  {
    heading: "Responsive Customer Support",
    body: "Authorized clients can raise service requests, submit feedback, or communicate with operations teams through both direct account contacts and the client portal.",
  },
  {
    heading: "Structured Service Planning",
    body: "Before deployment, our team reviews your entry gates, operating hours, and shift requirements so staffing recommendations align with actual property needs rather than guesswork.",
    linkTo: "/services/security-risk-assessments",
    linkLabel: "View Security Risk Assessments",
  },
  {
    heading: "Operational Accountability",
    body: "Authorized client stakeholders gain transparent visibility into active site deployments, attendance summaries, and service status without chasing paper timesheets.",
  },
  {
    heading: "Continuous Improvement",
    body: "Supervisor inspection notes, client feedback, and shift-handover reviews help refine post orders and refresher briefings over the life of an engagement.",
  },
];

export const TECHNOLOGY_SECTIONS: ContentSectionBlock[] = [
  {
    heading: "Digital Attendance Management",
    body: "Assigned security personnel record shift check-in and check-out events through mobile-friendly workflows supporting site geofence checks and QR checkpoint verification where enabled. Offline check-ins are queued locally and remain unverified until validated by the server.",
  },
  {
    heading: "Personnel Management and Onboarding Records",
    body: "Employee profiles, role assignments, verification statuses, training records, and document expiry tracking are maintained centrally for authorized HR and operations personnel.",
  },
  {
    heading: "Shift and Roster Management",
    body: "Operations teams configure shift templates, assign guards and supervisors to specific client sites, identify uncovered shifts early, and track approved leave and replacement deployments.",
  },
  {
    heading: "Security Deployment Management",
    body: "Each client site links contracts, post assignments, patrol checkpoints, and supervisor responsibilities into a structured operational record from pre-deployment survey through active service.",
  },
  {
    heading: "Structured Incident Reporting",
    body: "Field personnel and supervisors log incidents with severity levels and status progression (reported, acknowledged, investigating, resolved, closed) so client and operations teams maintain clear factual documentation.",
  },
  {
    heading: "Role-Based Operational Dashboards",
    body: "Dedicated portals serve Admins, Field Supervisors, Clients, and Employees—giving each user visibility tailored to their responsibilities without clutter.",
  },
  {
    heading: "Communication and Coordination",
    body: "Platform notifications, announcements, support tickets, and service-request status updates help keep clients, supervisors, and management aligned across active deployments.",
  },
  {
    heading: "Administrative and Attendance Reporting",
    body: "Authorized managers review daily and monthly attendance summaries, deployment coverage, and operational reports driven by live database records rather than manual spreadsheets.",
  },
  {
    heading: "Data Protection and Role-Based Access Control (RBAC)",
    body: "Access across portals is governed by authenticated sessions and role-based module permissions. Client portals expose operational workforce and attendance summaries only—sensitive employee identity documents and payroll details remain restricted to authorized internal roles.",
    linkTo: "/privacy",
    linkLabel: "Read our Privacy Policy",
  },
];

export const TRAINING_RECRUITMENT_SECTIONS: ContentSectionBlock[] = [
  {
    heading: "Candidate Eligibility and Screening",
    body: "Prospective security guards, female security personnel, and field supervisors are evaluated against role requirements, physical readiness for shift duties, communication clarity, and willingness to follow post discipline.",
  },
  {
    heading: "Application Process",
    body: "Candidates can view active openings and submit applications online through our Careers page or connect with our recruitment desk via the Contact page. Applications are reviewed by HR and recruitment coordinators prior to interviews.",
    linkTo: "/careers",
    linkLabel: "View Careers & Application Process",
  },
  {
    heading: "Document and Background Verification",
    body: "Selected candidates submit identity, address, and prior work documentation for verification during onboarding. Where required by client agreements or applicable regulations, background verification records are tracked before final site placement.",
  },
  {
    heading: "Professional Conduct and Demeanor",
    body: "Orientation reinforces punctuality, uniform neatness, respectful behavior toward residents, employees, patients, and visitors, and adherence to post instructions without overstepping authority.",
  },
  {
    heading: "Communication Skills and Customer Interaction",
    body: "Personnel practice polite greeting, clear direction-giving, calm questioning during visitor verification, and composed de-escalation in high-footfall commercial, hospital, and residential environments.",
  },
  {
    heading: "Access Control and Gate Documentation",
    body: "Training covers maintaining accurate visitor, vehicle, contractor, and material inward/outward registers, verifying passes or app approvals, and following shift-handover checklists.",
  },
  {
    heading: "Incident Reporting and Emergency Awareness",
    body: "Guards learn how to observe factual details, preserve safety boundaries, notify field supervisors and designated client contacts immediately, and keep emergency vehicle routes unobstructed.",
  },
  {
    heading: "Workplace Safety and Site Induction",
    body: "Before starting at a specific client property, personnel receive site induction covering entry gates, restricted zones, PPE rules (at industrial sites), fire-exit locations, and assembly points.",
  },
  {
    heading: "Supervision and Ongoing Refresher Briefings",
    body: "Daily parade briefings and field supervisor inspections reinforce post awareness, uniform standards, and continuous improvement on the job.",
  },
];

export const COMPLIANCE_SECTIONS: ContentSectionBlock[] = [
  {
    heading: "Regulatory Framework (PSARA 2005 and State Rules)",
    body: "Private security operations in India are governed by the Private Security Agencies (Regulation) Act, 2005 (PSARA) and applicable state-level Private Security Agencies Rules. Where state licensing and compliance tracking apply, details of verified agency licences are published only after direct verification. Customers requiring state-specific licence copies for vendor onboarding may request them during commercial review.",
  },
  {
    heading: "Personnel Documentation and Verification Tracking",
    body: "RajCommando tracks employee onboarding records, identity/address verification status, and document expiry dates inside restricted administrative workflows so compliance teams can review readiness before deployment.",
  },
  {
    heading: "Employment and Statutory Responsibilities",
    body: "Where applicable under Indian labour laws, statutory payroll and employment compliance components are administered within internal HR and finance workflows. Specific statutory structures applicable to a client contract are confirmed transparently during commercial quotation and agreement execution.",
  },
  {
    heading: "Workplace Safety and Post Standards",
    body: "Assigned personnel are briefed on site-specific safety protocols, restricted areas, PPE rules, and emergency escalation paths. Software tracking and briefings support operational discipline but do not replace physical site safety engineering or statutory audits.",
  },
  {
    heading: "Professional Conduct and Escalation Boundaries",
    body: "Personnel are instructed to perform access verification, observation, and reporting within lawful private security boundaries, escalating emergencies promptly to designated client contacts and public emergency services where required.",
  },
  {
    heading: "Customer Confidentiality and Surveillance Privacy",
    body: "Personnel assigned to corporate lobbies, hospitals, and CCTV monitoring rooms are instructed to treat visitor records, patient/employee privacy, and surveillance feeds strictly confidentially.",
  },
  {
    heading: "Data Protection and Digital Personal Data Protection Act, 2023",
    body: "Personal data collected through website enquiries, job applications, and portal accounts is restricted by role-based access controls and processed in line with our Privacy Policy, considering applicable provisions of India's Digital Personal Data Protection Act, 2023 as rules take effect.",
    linkTo: "/privacy",
    linkLabel: "Review our Privacy Policy",
  },
  {
    heading: "Responsible Incident Documentation",
    body: "Incidents logged across client sites follow structured audit trails recording timestamps, factual descriptions, and acknowledgment/resolution updates rather than unverified claims.",
  },
];

export const FAQ_CATEGORIES: FaqCategory[] = [
  {
    category: "General Security Services",
    items: [
      {
        q: "What services does RajCommando Security Services provide?",
        a: "RajCommando provides uniformed security guards, residential and housing society security, corporate office and front-desk personnel, industrial and warehouse guarding, school/college/hostel security, healthcare security, retail security, construction site guarding, event security, female security personnel, security supervisors, facility management/housekeeping manpower, security risk assessments, and CCTV control-room monitoring.",
        linkTo: "/services",
        linkLabel: "Explore all security services",
      },
      {
        q: "Which industries does the agency serve?",
        a: "We serve Corporate Offices, Residential Societies & Gated Communities, Healthcare & Hospitals, Retail & Shopping Malls, Warehouses & Logistics Hubs, Industrial & Manufacturing Estates, and Educational Institutions.",
        linkTo: "/industries",
        linkLabel: "View industries served",
      },
      {
        q: "What types of properties can request security services?",
        a: "Commercial office towers, IT parks, housing societies, apartments, hospitals, clinics, retail stores, malls, warehouses, factories, construction sites, schools, colleges, hostels, and event venues can all request a tailored site assessment and deployment proposal.",
      },
      {
        q: "How can customers contact RajCommando Security Services?",
        a: "You can reach our sales, operations, or recruitment teams through the Contact page enquiry form or submit detailed site staffing needs via our Request a Quote workflow.",
        linkTo: "/contact",
        linkLabel: "Go to Contact page",
      },
      {
        q: "Which locations does the agency serve?",
        a: "Verified office locations and active service areas are displayed in our website footer and Contact page whenever configured by our operations team. Please contact us with your site city and PIN code to confirm operational coverage in your locality.",
      },
    ],
  },
  {
    category: "Security Personnel",
    items: [
      {
        q: "What are the core responsibilities of security guards?",
        a: "Depending on site post orders, guards manage entry/exit access control, verify visitors and vehicles, maintain material gate-pass and courier logs, conduct scheduled perimeter patrols, monitor assigned gates or CCTV consoles, and escalate incidents promptly.",
      },
      {
        q: "How are security personnel selected?",
        a: "Candidates are screened through application review, interviews, and identity/address document checks during onboarding to verify suitability for guarding, front-desk, or supervisory posts.",
        linkTo: "/training-recruitment",
        linkLabel: "Read about Training & Recruitment",
      },
      {
        q: "Are personnel trained before deployment?",
        a: "Yes. Selected personnel complete classroom orientation covering visitor etiquette, register maintenance, emergency escalation, and uniform discipline, followed by site-specific induction on your property rules.",
      },
      {
        q: "How are security personnel supervised?",
        a: "Deployments are supported by visiting field supervisors or dedicated on-site supervisors who verify shift attendance, audit site logs, conduct inspections, and coordinate leave replacements.",
      },
      {
        q: "Can customers request female security personnel?",
        a: "Yes. Trained female security personnel can be requested for corporate lobbies, malls, schools, girls' hostels, healthcare wards, residential clubhouses, and event screening posts.",
        linkTo: "/services/female-security-personnel",
        linkLabel: "Female Security Personnel details",
      },
      {
        q: "Can customers request dedicated security supervisors?",
        a: "Yes. Multi-post or multi-shift sites can include dedicated on-site supervisors alongside field supervisor oversight.",
        linkTo: "/services/security-supervisors",
        linkLabel: "Security Supervisors details",
      },
    ],
  },
  {
    category: "Service Deployment",
    items: [
      {
        q: "How can customers request security services?",
        a: "Submit a quick enquiry on the Homepage or Contact page, or sign in to submit a full multi-step site specification through the Request a Quote portal workflow.",
        linkTo: "/contact",
        linkLabel: "Contact our team",
      },
      {
        q: "What information is required before deployment?",
        a: "Our operations team reviews your complete site address, property type, number of entry gates or posts, shift timings, staffing roles, and any special access or safety instructions before finalizing post orders.",
      },
      {
        q: "How are security requirements assessed?",
        a: "Our team conducts a structured site walkthrough and requirement review to evaluate perimeter points, visitor/vehicle traffic, blind spots, and shift overlap needs before preparing a proposal.",
      },
      {
        q: "Can customers request different shift arrangements?",
        a: "Yes. Deployments can be configured for daytime-only coverage, night-only coverage, or 24x7 rotational shifts (8-hour or 12-hour schedules subject to applicable norms).",
      },
      {
        q: "How are site-specific requirements communicated to guards?",
        a: "All property rules, visitor approval steps, and escalation contacts are documented in site post instructions and briefed to assigned personnel by field supervisors prior to duty start.",
      },
      {
        q: "How are changes in personnel requirements handled?",
        a: "Authorized clients can request additional guards, post adjustments, or replacement coordination through their client portal or assigned operations contact.",
      },
    ],
  },
  {
    category: "Pricing and Quotations",
    items: [
      {
        q: "How are security service charges determined?",
        a: "Charges are quoted based on your confirmed site location, shift duration, guard/supervisor role count, statutory requirements applicable to the deployment, and any specialized responsibilities.",
      },
      {
        q: "What factors influence the cost of security services?",
        a: "Key factors include total headcount, shift hours (8-hour vs 12-hour), daytime vs 24x7 rotational coverage, site city/state minimum wage and statutory norms, supervision model, and specialized roles such as CCTV operators or front-desk officers.",
      },
      {
        q: "How can customers request a quotation?",
        a: "Submit your requirements via our Contact form or Request a Quote page. Our sales and operations team will review your inputs, schedule an assessment if needed, and share a formal written quotation.",
      },
      {
        q: "What information should customers provide for an accurate quotation?",
        a: "Share your property type, full site address (city and PIN code), number of gates or posts, preferred shift timings, estimated guard/supervisor count (or request consultation), and expected start date.",
      },
      {
        q: "Are short-term or long-term arrangements available?",
        a: "Yes. Both ongoing multi-month commercial/residential contracts and short-term deployments (such as events or temporary coverage) can be discussed during quotation review.",
      },
    ],
  },
  {
    category: "Residential and Corporate Security",
    items: [
      {
        q: "What do residential security personnel typically do?",
        a: "Residential guards operate main boom barriers, verify guests, delivery riders, and domestic staff per society rules, maintain entry logs, and perform scheduled night patrols across towers, basements, and perimeters.",
        linkTo: "/services/residential-security",
        linkLabel: "Residential Security details",
      },
      {
        q: "How can security personnel assist with visitor management?",
        a: "Guards confirm host or resident approval (via intercom, visitor app, or register), verify IDs where required, issue visitor passes, and log entry/exit timestamps.",
      },
      {
        q: "What are the security requirements of corporate offices?",
        a: "Corporate sites typically need courteous front-desk reception officers, access-card and turnstile monitoring, vendor/IT-asset gate-pass tracking, basement parking checks, and after-hours floor lock-ups.",
        linkTo: "/services/corporate-office-security",
        linkLabel: "Corporate Office Security details",
      },
      {
        q: "How are access control procedures managed?",
        a: "Access procedures follow written post orders signed off with your facility or committee lead, covering employee badges, visitor passes, contractor permits, and restricted-zone rules.",
      },
    ],
  },
  {
    category: "Industrial and Event Security",
    items: [
      {
        q: "What are common industrial security requirements?",
        a: "Factories and industrial units require shift-change worker ID checks, contractor safety/PPE entry compliance, inward/outward material challan reconciliation, weighbridge oversight, and 24-hour perimeter patrols.",
        linkTo: "/services/industrial-factory-security",
        linkLabel: "Industrial Security details",
      },
      {
        q: "How can security personnel assist with warehouse operations?",
        a: "Warehouse gate guards log truck arrivals and driver IDs, inspect container seals, monitor loading-bay dispatches, check authorized gate passes, and patrol yards overnight.",
        linkTo: "/services/warehouse-logistics-security",
        linkLabel: "Warehouse Security details",
      },
      {
        q: "What information is required when requesting event security?",
        a: "Provide the venue address, event dates, expected attendance, number of entry/exit gates, VIP or backstage zones, required shift hours, and whether female screening personnel are needed.",
        linkTo: "/services/event-security",
        linkLabel: "Event Security details",
      },
      {
        q: "How are event-specific security requirements assessed?",
        a: "Our operations team conducts a pre-event venue walkthrough with organizers to map entry queues, screening lanes, emergency exits, and supervisor coordination points.",
      },
    ],
  },
  {
    category: "Recruitment and Careers",
    items: [
      {
        q: "How can candidates apply for security jobs?",
        a: "Visit the Careers page to review currently published openings and submit your name, email, and mobile number directly, or contact our recruitment desk via the Contact page.",
        linkTo: "/careers",
        linkLabel: "Open Careers page",
      },
      {
        q: "What documents may be required during recruitment?",
        a: "Candidates selected for interview and onboarding are typically asked to provide government identity proof, address verification, photographs, and prior employment or training records where applicable; exact documents are confirmed by HR during screening.",
      },
      {
        q: "How can candidates check available opportunities?",
        a: "All currently active public openings are listed directly on our Careers page and updated dynamically from our recruitment system.",
      },
      {
        q: "What training or eligibility requirements apply?",
        a: "Eligibility depends on the specific role (security guard, head guard, field supervisor, or housekeeping staff). Selected candidates complete onboarding verification and orientation prior to site assignment.",
      },
    ],
  },
  {
    category: "Privacy and Customer Information",
    items: [
      {
        q: "What information is collected through enquiry forms?",
        a: "Public contact and quotation enquiry forms collect your name, email address, phone number, optional organization name, and your message or site requirements.",
      },
      {
        q: "How is customer information used?",
        a: "Enquiry details are recorded in our CRM and used by authorized sales and operations staff to respond to your request, schedule site assessments, and prepare quotations.",
      },
      {
        q: "How can customers raise privacy-related concerns?",
        a: "You may reach out through our official email address or Contact page to ask questions about how your personal data is handled.",
        linkTo: "/privacy",
        linkLabel: "View full Privacy Policy",
      },
      {
        q: "How can users request correction or deletion of their personal information?",
        a: "Contact us using your registered or submitted email address via our Contact page or published support email, and our team will review and verify your request in accordance with applicable law.",
      },
    ],
  },
];

export const PRIVACY_POLICY_META = {
  effectiveDate: "Pending business-owner confirmation",
  lastUpdated: "2026-12-13",
  reviewNotice:
    "Draft policy audited against current website functionality. Business-owner and legal counsel review is required before finalizing entity contact details, retention periods, and effective dates.",
};

export const PRIVACY_POLICY_SECTIONS: LegalSection[] = [
  {
    number: "1",
    title: "Introduction and Scope",
    paragraphs: [
      "This Privacy Policy explains how RajCommando Security Services collects, uses, stores, and protects personal information across our public website, enquiry forms, career application forms, and authenticated operational portals (Client, Supervisor, Employee, and Admin workspaces).",
      "By browsing this website or submitting information through our forms, you acknowledge the practices described in this policy.",
    ],
  },
  {
    number: "2",
    title: "Identity of the Website Operator",
    paragraphs: [
      "This website is operated by RajCommando Security Services. Verified registered office address, official contact email, and telephone numbers (where configured by the organization administrator) are published in the website footer and Contact page. Where a dedicated Grievance or Privacy Officer contact is required, please confirm the designated officer details with RajCommando management.",
    ],
  },
  {
    number: "3",
    title: "Types of Personal Information Collected",
    paragraphs: [
      "Depending on how you interact with RajCommando Security Services, we collect only information relevant to responding to enquiries, evaluating job applications, or operating authorized security workforce services:",
    ],
    bullets: [
      "Contact and business enquiry data (name, email, phone, organization, and site requirement notes).",
      "Job application data (applicant name, email, phone, and optional application notes).",
      "Portal account and authentication data (full name, email, phone, role, and encrypted password credentials).",
      "Operational portal records for authorized users (shift attendance logs, optional site check-in location/QR validation where enabled, leave requests, and uploaded verification documents).",
    ],
  },
  {
    number: "4",
    title: "Contact and Enquiry Information",
    paragraphs: [
      "When you submit the Homepage quotation form, Contact Us form, or authenticated Request a Quote / Deployment Request workflow, we collect your name, work email, phone number, organization name (if provided), site address/city/state/PIN code (in deployment requests), staffing counts, and requirement notes. This data is stored in our PostgreSQL database to route notifications to authorized sales and operations staff.",
    ],
  },
  {
    number: "5",
    title: "Recruitment and Employment-Related Information",
    paragraphs: [
      "When you apply to a published opening on our Careers page, we collect your full name, email address, mobile number, and optional notes. For candidates who progress to onboarding inside internal HR workflows, identity/address verification status and employment records are maintained strictly within role-restricted administrative systems.",
    ],
  },
  {
    number: "6",
    title: "Account and Authentication Information",
    paragraphs: [
      "Users who register on `/signup`, accept an invitation, reset a password, or sign in to Client, Supervisor, Employee, or Admin portals provide their name, email, mobile number, account type, and password. Passwords are stored as salted cryptographic `scrypt` hashes—plaintext passwords are never stored. Active session tokens are hashed with SHA-256 on the server.",
    ],
  },
  {
    number: "7",
    title: "Technical, Device, and Operational Information",
    paragraphs: [
      "When authenticated employees mark shift attendance or scan patrol checkpoints inside operational portals, the application may process timestamps, QR checkpoint tokens, or GPS coordinates solely where geofence verification is enabled for an assigned client site. Standard web server request logs (IP address, browser user agent, request path, and rate-limiting counters) are processed to protect API security and prevent abuse.",
    ],
  },
  {
    number: "8",
    title: "Methods of Collecting Information",
    paragraphs: [
      "We collect information directly when you fill out public forms, register or use authenticated portals, or communicate with our team by phone or email, as well as automatically via essential browser storage and (only if enabled and consented) optional Google Analytics 4 measurement.",
    ],
  },
  {
    number: "9",
    title: "Purposes of Data Processing",
    paragraphs: ["Collected information is used strictly for legitimate operational and business purposes:"],
    bullets: [
      "Responding to security service enquiries, scheduling site assessments, and preparing quotations.",
      "Reviewing job applications and coordinating candidate interviews and onboarding.",
      "Authenticating portal users and enforcing role-based access control.",
      "Managing shift rosters, verified attendance, incident escalation, and client service reporting.",
      "Maintaining system security, rate-limiting protection, and operational audit logs.",
    ],
  },
  {
    number: "10",
    title: "Legal Basis and Consent Considerations (DPDP Act, 2023)",
    paragraphs: [
      "Where applicable under India's Digital Personal Data Protection Act, 2023 (and rules as notified and commenced), personal data is processed on the basis of your consent when submitting enquiries, applications, or analytics preferences, or for legitimate employment and contractual service purposes.",
      "Whether specific statutory consent notices or designated Data Protection Officer disclosures are required for your organization's operating scope should be confirmed with legal counsel.",
    ],
  },
  {
    number: "11",
    title: "Cookies and Browser Storage",
    paragraphs: [
      "This website does not set advertising cookies or third-party cross-site tracking cookies by default. The web application uses essential browser storage strictly for functionality and your privacy choices:",
    ],
    bullets: [
      "`localStorage` (`sentricore_token`): stores your authenticated portal bearer token when signed in.",
      "`localStorage` (`rf_analytics_consent`): stores your explicit Accept or Decline preference for optional Google Analytics.",
      "`localStorage` (`sentricore_pwa_install_dismissed_at`): remembers for 7 days if you dismiss the install-app banner.",
      "`sessionStorage` (`sc_offline_duty_v1`): temporarily caches active employee duty site state (up to 8 hours, bound to a token hash) to support offline attendance recovery.",
      "Progressive Web App (PWA) Service Worker (`sw.js`): caches static UI assets locally for faster loading and offline shell access; API responses are not cached in the service worker.",
    ],
  },
  {
    number: "12",
    title: "Google Analytics (Optional, Consent-Based)",
    paragraphs: [
      "Google Analytics 4 (`gtag.js`) is disabled by default unless a measurement ID is explicitly configured by the site administrator. Even when configured, analytics scripts are never loaded on preview deployments, never loaded when your browser sends Do Not Track (`DNT=1`) or Global Privacy Control (`GPC`), and never loaded until you click 'Accept Analytics' in the consent banner. When enabled, IP anonymization is requested and advertising/ad-personalization storage signals remain denied.",
    ],
  },
  {
    number: "13",
    title: "Hosting and Infrastructure Providers",
    paragraphs: [
      "The website and serverless backend API are hosted on Vercel. Application data is stored in PostgreSQL (hosted via Supabase connection pooling in production deployments). File uploads, when configured in production, use private signed URLs via Supabase Storage or Cloudinary.",
    ],
  },
  {
    number: "14",
    title: "Third-Party Service Providers",
    paragraphs: [
      "Depending on administrator configuration, optional notification or mapping adapters (such as email delivery, SMS/WhatsApp providers, or map integrations) may be connected to deliver operational alerts. We do not sell personal information to third-party data brokers or advertisers.",
    ],
  },
  {
    number: "15",
    title: "Information Sharing and Disclosure",
    paragraphs: [
      "Information is accessible only to authorized internal personnel based on strict role permissions. Authorized client portal users see non-sensitive workforce deployment and attendance summaries for their assigned sites—salary details and private employee identity documents are never exposed to client accounts. Data may be disclosed where required by applicable law, court order, or statutory authority.",
    ],
  },
  {
    number: "16",
    title: "Data Retention",
    paragraphs: [
      "Specific statutory and commercial retention durations (for enquiry leads, rejected job applications, operational logs, and former employee records) must be confirmed by business management in line with Indian labour, tax, and data protection requirements. Session tokens expire automatically, and client-side offline duty snapshots expire after 8 hours.",
    ],
  },
  {
    number: "17",
    title: "Data Security Practices",
    paragraphs: [
      "Technical safeguards implemented in the codebase include HTTPS transport on Vercel, salted `scrypt` password hashing, SHA-256 hashed session tokens, deny-by-default API authentication, role-based access control (RBAC), rate limiting, XSS input sanitization in CMS endpoints, and signed URL validation for private document uploads. No internet system can guarantee absolute security.",
    ],
  },
  {
    number: "18",
    title: "User Privacy Rights",
    paragraphs: [
      "Subject to applicable law, users may request access to a summary of personal data submitted through this website, request correction of inaccurate information, request erasure where data is no longer needed for lawful or contractual purposes, or withdraw consent for optional analytics.",
    ],
  },
  {
    number: "19",
    title: "Correction and Deletion Requests",
    paragraphs: [
      "To request correction or deletion of your enquiry, job application, or account data, please submit a request via our Contact page or published official email from the email address associated with your submission so we can verify your identity before acting.",
    ],
  },
  {
    number: "20",
    title: "Withdrawal of Consent",
    paragraphs: [
      "You may withdraw analytics consent at any time by clearing site storage (`rf_analytics_consent`) in your browser settings or enabling Global Privacy Control / Do Not Track. Withdrawal does not affect prior lawful processing or ongoing contractual obligations.",
    ],
  },
  {
    number: "21",
    title: "Children's Privacy",
    paragraphs: [
      "This website and its service enquiry, portal, and recruitment forms are intended for adult business representatives, property managers, and eligible job applicants. We do not knowingly collect personal data from children under 18 years of age.",
    ],
  },
  {
    number: "22",
    title: "International Data Processing",
    paragraphs: [
      "While RajCommando Security Services focuses on domestic operations, cloud hosting providers (such as Vercel and Supabase infrastructure regions) may process or route requests across global edge networks. Confirm specific data-residency requirements with management prior to executing commercial contracts.",
    ],
  },
  {
    number: "23",
    title: "External Website Links",
    paragraphs: [
      "Our website may link to external resources such as Google Maps or official social media profiles when configured. We are not responsible for the privacy practices or content of third-party websites.",
    ],
  },
  {
    number: "24",
    title: "Changes to This Privacy Policy",
    paragraphs: [
      "We may update this Privacy Policy from time to time to reflect operational, technical, or regulatory changes. The updated version will be published on this page with a revised 'Last Updated' date.",
    ],
  },
  {
    number: "25",
    title: "Privacy Contact Information",
    paragraphs: [
      "Questions, correction requests, or privacy-related concerns can be directed through our Contact page or to the official email address published in our website footer once confirmed by management.",
    ],
  },
  {
    number: "26",
    title: "Effective Date and Last Updated Date",
    paragraphs: [
      `Last Updated: ${PRIVACY_POLICY_META.lastUpdated}. Effective Date: ${PRIVACY_POLICY_META.effectiveDate}.`,
    ],
  },
];

export const TERMS_META = {
  effectiveDate: "Pending legal and business-owner confirmation",
  lastUpdated: "2026-12-13",
  reviewNotice:
    "Standard website terms drafted to reflect actual website and portal behavior. Business-owner and legal review is required before finalizing governing jurisdiction and commercial contract terms.",
};

export const TERMS_SECTIONS: LegalSection[] = [
  {
    number: "1",
    title: "Website Usage and Acceptance",
    paragraphs: [
      "These Terms and Conditions govern your access to and use of the RajCommando Security Services public website, enquiry forms, career application forms, and portal access pages. By accessing this website, you agree to use it lawfully and in accordance with these terms.",
    ],
  },
  {
    number: "2",
    title: "Distinction Between Website Terms and Commercial Service Contracts",
    paragraphs: [
      "Information published on this website—including service descriptions, industry overviews, operational technology summaries, and blog guides—is provided for general informational purposes only. Website usage terms are separate from formal commercial security service agreements. Actual security guard deployments, pricing, SLAs, staffing counts, and statutory obligations take effect only upon execution of a written commercial contract and quotation acceptance between RajCommando Security Services and the client.",
    ],
  },
  {
    number: "3",
    title: "Eligibility and Account Responsibilities",
    paragraphs: [
      "Portal accounts (Client, Field Supervisor, Employee, and Admin) are restricted to authorized individuals. Account holders must maintain the confidentiality of their login credentials, avoid sharing access tokens, and notify an administrator promptly if unauthorized account activity is suspected. Admin accounts cannot be created through public registration.",
    ],
  },
  {
    number: "4",
    title: "Acceptable Use",
    paragraphs: ["When using this website or its portals, you agree not to:"],
    bullets: [
      "Submit false, misleading, or unauthorized enquiries, deployment requests, or job applications.",
      "Attempt to bypass authentication, rate limits, role permissions, or upload restrictions.",
      "Introduce malicious scripts, automated scraping, or disruptive traffic.",
      "Use any portal data outside your authorized organizational scope.",
    ],
  },
  {
    number: "5",
    title: "Intellectual Property",
    paragraphs: [
      "The RajCommando name, logo, branding assets, website text, structured guides, and software interface are the property of RajCommando Security Services or its licensors. You may view and print pages for internal business evaluation or job application purposes, but may not copy, republish, or redistribute website content commercially without prior written consent.",
    ],
  },
  {
    number: "6",
    title: "Service Enquiries and Quotation Requests",
    paragraphs: [
      "Submitting a contact form, quotation form, or deployment request does not create a binding service contract or guarantee personnel availability on a requested date. Quotations are prepared following requirement review and site assessment where applicable.",
    ],
  },
  {
    number: "7",
    title: "Recruitment Applications",
    paragraphs: [
      "Submitting an application through our Careers page expresses interest in an open position and does not constitute an offer or guarantee of employment. Selection remains subject to document verification, interviews, eligibility criteria, and operational staffing needs.",
    ],
  },
  {
    number: "8",
    title: "Accuracy of Submitted Information",
    paragraphs: [
      "You are responsible for ensuring that contact details, site locations, staffing requirements, and candidate details you submit are accurate and complete. RajCommando is not responsible for delays resulting from incomplete or inaccurate contact information.",
    ],
  },
  {
    number: "9",
    title: "Website Availability and Operational Disclaimers",
    paragraphs: [
      "While we aim to keep the website and portals reliably available, uninterrupted access is not guaranteed due to maintenance, hosting updates, or connectivity issues. Emergency portal alerts notify designated internal staff and supervisors and do not automatically contact public police, fire, or ambulance services unless an authorized integration is explicitly configured.",
    ],
  },
  {
    number: "10",
    title: "Third-Party Links",
    paragraphs: [
      "Links to external services (such as map links or social media profiles, where published) are provided for convenience. RajCommando does not control and is not responsible for third-party websites or their policies.",
    ],
  },
  {
    number: "11",
    title: "Confidentiality and Privacy",
    paragraphs: [
      "Personal and operational information submitted via this website is handled in accordance with our Privacy Policy. Separate commercial contracts may include additional mutual confidentiality clauses.",
    ],
  },
  {
    number: "12",
    title: "Limitation of Liability",
    paragraphs: [
      "To the extent permitted by applicable law, RajCommando Security Services is not liable for indirect, incidental, or consequential losses arising solely from website browsing or temporary unavailability. Liability relating to contracted physical security services is governed exclusively by the terms of the executed client service agreement.",
    ],
  },
  {
    number: "13",
    title: "Governing Law and Dispute Resolution",
    paragraphs: [
      "Specific governing jurisdiction, court venue, and dispute resolution procedures (such as arbitration) are to be confirmed by the business owner and legal counsel for both website terms and individual commercial service contracts.",
    ],
  },
  {
    number: "14",
    title: "Changes to These Terms",
    paragraphs: [
      "We may revise these Terms and Conditions periodically. Continued use of the website after changes are published indicates acceptance of the updated terms.",
    ],
  },
  {
    number: "15",
    title: "Contact Information and Effective Date",
    paragraphs: [
      `For questions regarding these terms, reach out via our Contact page or published official email. Last Updated: ${TERMS_META.lastUpdated}. Effective Date: ${TERMS_META.effectiveDate}.`,
    ],
  },
];

export const CAREERS_EXPECTATIONS = [
  {
    title: "Guard & Head Guard Roles",
    body: "Gate access control, visitor and vehicle verification, shift-register accuracy, perimeter patrols, and courteous assistance at residential, corporate, industrial, or institutional sites.",
  },
  {
    title: "Female Security Personnel",
    body: "Respectful visitor screening, corporate lobby coordination, school/girls' hostel gate supervision, retail entrance presence, and healthcare ward access control.",
  },
  {
    title: "Field & Site Supervisors",
    body: "Multi-post shift inspections, daily parade briefings, logbook audits, emergency escalation coordination, replacement deployment, and client liaison.",
  },
  {
    title: "Facility & Support Manpower",
    body: "Front-desk reception support, CCTV control-room observation, and supervised housekeeping manpower across offices, campuses, and residential properties.",
  },
];

export const CAREERS_FAQS: Array<{ q: string; a: string }> = [
  {
    q: "How do I apply if no open positions match my preferred location right now?",
    a: "When no specific listing matches your city, submit an enquiry through our Contact page (selecting 'Careers / Recruitment') with your name, mobile number, and preferred location so our recruitment team can contact you for upcoming drives.",
  },
  {
    q: "What documents should candidates keep ready for screening?",
    a: "Candidates should keep government identity proof, current address proof, passport photographs, and any prior security experience or training certificates ready for verification during interview and onboarding.",
  },
  {
    q: "Does RajCommando charge candidates any registration or placement fee?",
    a: "RajCommando conducts recruitment directly through its published Careers page and official HR/recruitment contacts. Confirm any onboarding requirements directly with our official recruitment desk.",
  },
  {
    q: "Are shift rosters and attendance records transparent for deployed staff?",
    a: "Yes. Active employees receive portal access to view assigned shifts, mark verified attendance, request leave, and access salary/payslip summaries where enabled by HR.",
  },
];
