import { BRAND, SERVICE_SLUGS } from "@sentricore/shared";
import { db, hashPassword, id, initSchema, nowIso, pool } from "./index.js";

export async function seedIfEmpty() {
  if (process.env.SENTRICORE_ALLOW_DEMO_SEED !== "1") {
    return { seeded: false, demoDisabled: true };
  }

  const count = (await db.prepare("SELECT COUNT(*) as c FROM users").get()) as { c: number };
  if (count.c > 0) return { seeded: false };

  const orgId = id("org_");
  const branchId = id("br_");
  const clientId = id("cli_");
  const siteId = id("site_");
  const leaveCasual = id("lt_");
  const leaveSick = id("lt_");

  await db.prepare(
    `INSERT INTO organizations (id, name, type) VALUES (?, ?, 'agency')`,
  ).run(orgId, BRAND.name);

  await db.prepare(
    `INSERT INTO branches (id, organization_id, name, city, state) VALUES (?, ?, ?, ?, ?)`,
  ).run(branchId, orgId, "Demo HQ — Delhi NCR", "Noida", "Uttar Pradesh");

  const password = hashPassword("Demo@12345");

  const users = [
    {
      id: id("usr_"),
      email: "admin@demo.sentricore.local",
      full_name: "Asha Mehra",
      role: "super_admin",
      client_id: null as string | null,
      employee_id: null as string | null,
    },
    {
      id: id("usr_"),
      email: "sales@demo.sentricore.local",
      full_name: "Rohan Kapoor",
      role: "sales_manager",
      client_id: null,
      employee_id: null,
    },
    {
      id: id("usr_"),
      email: "ops@demo.sentricore.local",
      full_name: "Neha Verma",
      role: "operations_manager",
      client_id: null,
      employee_id: null,
    },
    {
      id: id("usr_"),
      email: "finance@demo.sentricore.local",
      full_name: "Imran Qureshi",
      role: "finance_manager",
      client_id: null,
      employee_id: null,
    },
    {
      id: id("usr_"),
      email: "hr@demo.sentricore.local",
      full_name: "Priya Nair",
      role: "hr_manager",
      client_id: null,
      employee_id: null,
    },
  ];

  const insertUserSql = `
    INSERT INTO users (id, email, password_hash, full_name, phone, role, organization_id, branch_id, client_id, employee_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  for (const u of users) {
    await db.prepare(insertUserSql).run(
      u.id,
      u.email,
      password,
      u.full_name,
      "+91-9000000001",
      u.role,
      orgId,
      branchId,
      u.client_id,
      u.employee_id,
    );
  }

  await db.prepare(
    `INSERT INTO clients (id, organization_id, name, industry, gstin, status)
     VALUES (?, ?, ?, ?, ?, 'active')`,
  ).run(
    clientId,
    orgId,
    "Demo Client — Horizon Tech Parks (Demo Data)",
    "Corporate Office",
    "29DEMOGST1234Z5",
  );

  await db.prepare(
    `INSERT INTO client_contacts (id, client_id, name, email, phone, title, is_primary)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
  ).run(
    id("cc_"),
    clientId,
    "Kavita Sharma",
    "client@demo.sentricore.local",
    "+91-9000000010",
    "Facilities Head",
  );

  await db.prepare(
    `INSERT INTO client_sites (id, client_id, name, address, city, state, pincode, latitude, longitude, geofence_radius_m, qr_token)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    siteId,
    clientId,
    "Horizon Tower A (Demo Site)",
    "Plot 12, Sector 62",
    "Noida",
    "Uttar Pradesh",
    "201301",
    28.6271,
    77.3649,
    200,
    "SITE-DEMO-QR-001",
  );

  const guardEmpId = id("emp_");
  const supervisorEmpId = id("emp_");
  const guardUserId = id("usr_");
  const supervisorUserId = id("usr_");
  const clientUserId = id("usr_");

  await db.prepare(
    `INSERT INTO employees (id, organization_id, branch_id, user_id, employee_code, full_name, designation, gender, phone, status, training_status, verification_status, hire_date)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'active', 'completed', 'verified', ?)`,
  ).run(
    guardEmpId,
    orgId,
    branchId,
    "SC-G-1001",
    "Suresh Yadav",
    "Security Guard",
    "male",
    "+91-9000000020",
    "2024-01-15",
  );

  await db.prepare(
    `INSERT INTO employees (id, organization_id, branch_id, user_id, employee_code, full_name, designation, gender, phone, status, training_status, verification_status, hire_date)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'active', 'completed', 'verified', ?)`,
  ).run(
    supervisorEmpId,
    orgId,
    branchId,
    "SC-S-2001",
    "Anita Joshi",
    "Field Supervisor",
    "female",
    "+91-9000000021",
    "2023-06-01",
  );

  await db.prepare(insertUserSql).run(
    clientUserId,
    "client@demo.sentricore.local",
    password,
    "Kavita Sharma",
    "+91-9000000010",
    "client_org_admin",
    orgId,
    null,
    clientId,
    null,
  );

  await db.prepare(insertUserSql).run(
    supervisorUserId,
    "supervisor@demo.sentricore.local",
    password,
    "Anita Joshi",
    "+91-9000000021",
    "field_supervisor",
    orgId,
    branchId,
    null,
    supervisorEmpId,
  );

  await db.prepare(insertUserSql).run(
    guardUserId,
    "guard@demo.sentricore.local",
    password,
    "Suresh Yadav",
    "+91-9000000020",
    "security_guard",
    orgId,
    branchId,
    null,
    guardEmpId,
  );

  await db.prepare(`UPDATE employees SET user_id = ? WHERE id = ?`).run(guardUserId, guardEmpId);
  await db.prepare(`UPDATE employees SET user_id = ? WHERE id = ?`).run(supervisorUserId, supervisorEmpId);

  await db.prepare(
    `INSERT INTO leave_types (id, organization_id, name, code, paid, annual_allowance) VALUES (?, ?, ?, ?, 1, 12)`,
  ).run(leaveCasual, orgId, "Casual Leave", "CL");
  await db.prepare(
    `INSERT INTO leave_types (id, organization_id, name, code, paid, annual_allowance) VALUES (?, ?, ?, ?, 1, 8)`,
  ).run(leaveSick, orgId, "Sick Leave", "SL");

  for (const emp of [guardEmpId, supervisorEmpId]) {
    await db.prepare(
      `INSERT INTO leave_balances (id, employee_id, leave_type_id, balance_days) VALUES (?, ?, ?, ?)`,
    ).run(id("lb_"), emp, leaveCasual, 10);
    await db.prepare(
      `INSERT INTO leave_balances (id, employee_id, leave_type_id, balance_days) VALUES (?, ?, ?, ?)`,
    ).run(id("lb_"), emp, leaveSick, 6);
  }

  const contractId = id("ctr_");
  await db.prepare(
    `INSERT INTO contracts (id, client_id, contract_code, start_date, end_date, amount, status)
     VALUES (?, ?, ?, ?, ?, ?, 'approved')`,
  ).run(contractId, clientId, "CTR-DEMO-001", "2025-01-01", "2025-12-31", 480000);

  const deploymentId = id("dep_");
  await db.prepare(
    `INSERT INTO deployments (id, contract_id, client_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
  ).run(
    deploymentId,
    contractId,
    clientId,
    siteId,
    guardEmpId,
    supervisorEmpId,
    "Security Guard",
    "08:00",
    "20:00",
    "2025-01-01",
  );

  await db.prepare(
    `INSERT INTO supervisor_site_assignments (id, supervisor_employee_id, site_id, effective_from, status)
     VALUES (?, ?, ?, '2025-01-01', 'active')
     ON CONFLICT (supervisor_employee_id, site_id) DO NOTHING`,
  ).run(id("ssa_"), supervisorEmpId, siteId);

  const today = new Date().toISOString().slice(0, 10);
  await db.prepare(
    `INSERT INTO shifts (id, deployment_id, site_id, employee_id, shift_date, start_time, end_time, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
  ).run(id("sh_"), deploymentId, siteId, guardEmpId, today, "08:00", "20:00");

  await db.prepare(
    `INSERT INTO patrol_checkpoints (id, site_id, name, sequence_no, qr_token) VALUES (?, ?, ?, 1, ?)`,
  ).run(id("pc_"), siteId, "Main Gate", "PATROL-DEMO-1");
  await db.prepare(
    `INSERT INTO patrol_checkpoints (id, site_id, name, sequence_no, qr_token) VALUES (?, ?, ?, 2, ?)`,
  ).run(id("pc_"), siteId, "Basement Parking", "PATROL-DEMO-2");

  const serviceTitles: Record<string, string> = {
    "residential-security": "Residential Security",
    "housing-society-apartment-security": "Housing Society & Apartment Security",
    "corporate-office-security": "Corporate Office Security",
    "school-security": "School Security",
    "college-university-security": "College & University Security",
    "hostel-security": "Hostel Security",
    "hospital-security": "Hospital Security",
    "industrial-factory-security": "Industrial & Factory Security",
    "warehouse-logistics-security": "Warehouse & Logistics Security",
    "retail-shopping-mall-security": "Retail & Shopping Mall Security",
    "construction-site-security": "Construction Site Security",
    "event-security": "Event Security",
    "female-security-personnel": "Female Security Personnel",
    "security-supervisors": "Security Supervisors",
    "reception-front-desk": "Reception & Front Desk Personnel",
    "facility-management": "Facility Management",
    "housekeeping-manpower": "Housekeeping & Manpower Services",
    "security-risk-assessments": "Security Risk Assessments",
    "cctv-monitoring": "CCTV Monitoring Services",
  };

  for (const slug of SERVICE_SLUGS) {
    const pageId = id("cms_");
    await db.prepare(
      `INSERT INTO cms_pages (id, slug, title, seo_title, seo_description, published)
       VALUES (?, ?, ?, ?, ?, 1)`,
    ).run(
      pageId,
      `services/${slug}`,
      serviceTitles[slug],
      `${serviceTitles[slug]} | SentriCore`,
      `Demo content for ${serviceTitles[slug]}. Replace with approved marketing copy.`,
    );
    await db.prepare(
      `INSERT INTO cms_blocks (id, page_id, key, content, published) VALUES (?, ?, ?, ?, 1)`,
    ).run(
      id("blk_"),
      pageId,
      `service:${slug}`,
      JSON.stringify({
        demo: true,
        title: serviceTitles[slug],
        overview: `Demonstration overview for ${serviceTitles[slug]}. SentriCore deploys trained personnel with transparent attendance and incident workflows.`,
        benefits: [
          "Trained and verified personnel (demo claim)",
          "Shift coverage visibility",
          "Incident reporting with audit trail",
          "Client portal attendance reports",
        ],
        responsibilities: [
          "Access control as per site SOP",
          "Visitor logging",
          "Patrol and checkpoint compliance",
          "Escalate incidents through SentriCore workflows",
        ],
        process: [
          "Requirement assessment",
          "Site survey",
          "Quotation & contract",
          "Workforce deployment",
          "Ongoing monitoring",
        ],
        faqs: [
          {
            q: "Is this live client data?",
            a: "No. This is clearly labeled demonstration content until genuine information is provided.",
          },
        ],
      }),
    );
  }

  const homeBlocks = [
    {
      key: "home.hero",
      content: {
        demo: true,
        headline: BRAND.heroHeadline,
        support: BRAND.heroSupport,
        primaryCta: "Request Security Services",
        secondaryCta: "Explore Our Solutions",
      },
    },
    {
      key: "home.stats",
      content: {
        demo: true,
        label: "Demonstration statistics — replace with approved figures",
        items: [
          { label: "Cities Covered (Demo)", value: 12 },
          { label: "Active Deployments (Demo)", value: 86 },
          { label: "Trained Personnel (Demo)", value: 1400 },
          { label: "Client Satisfaction (Demo)", value: "98%" },
        ],
      },
    },
    {
      key: "home.testimonials",
      content: {
        demo: true,
        items: [
          {
            name: "Demo Facilities Director",
            org: "Demo Manufacturing Co.",
            quote:
              "Attendance visibility and incident tracking improved our site governance. (Demonstration testimonial)",
          },
          {
            name: "Demo Campus Admin",
            org: "Demo Education Trust",
            quote:
              "Supervisor inspections and replacement workflows reduced uncovered shifts. (Demonstration testimonial)",
          },
        ],
      },
    },
    {
      key: "home.faqs",
      content: {
        demo: true,
        items: [
          {
            q: "How quickly can SentriCore deploy?",
            a: "Deployment timelines depend on site survey, compliance checks and contract approval. Demo FAQ — replace with policy.",
          },
          {
            q: "Can clients track attendance?",
            a: "Yes. Authorized client users can view non-sensitive attendance summaries in the client portal.",
          },
          {
            q: "Do you guarantee emergency response times?",
            a: "Emergency alerts notify designated staff. The platform does not automatically contact public emergency services unless an authorized integration exists.",
          },
        ],
      },
    },
    {
      key: "company.about",
      content: {
        demo: true,
        title: "About SentriCore",
        body: "SentriCore Security & Integrated Services combines professional security operations with modern workforce management technology. This about copy is demonstration content.",
      },
    },
    {
      key: "company.certifications",
      content: {
        demo: true,
        note: "Demonstration certifications only — not real licenses or awards",
        items: [
          { name: "PSARA Registration Tracking (Demo)", status: "Configured per state" },
          { name: "ISO Process Framework (Demo)", status: "Internal playbook" },
        ],
      },
    },
  ];

  for (const block of homeBlocks) {
    await db.prepare(
      `INSERT INTO cms_blocks (id, page_id, key, content, published) VALUES (?, NULL, ?, ?, 1)`,
    ).run(id("blk_"), block.key, JSON.stringify(block.content));
  }

  await db.prepare(
    `INSERT INTO inventory_items (id, organization_id, name, sku, quantity, category) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id("inv_"), orgId, "Guard Uniform Set", "UNI-001", 120, "uniform");
  await db.prepare(
    `INSERT INTO inventory_items (id, organization_id, name, sku, quantity, category) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id("inv_"), orgId, "Digital ID Card", "ID-001", 200, "id_card");

  await db.prepare(
    `INSERT INTO job_listings (id, organization_id, title, location, description, status)
     VALUES (?, ?, ?, ?, ?, 'open')`,
  ).run(
    id("job_"),
    orgId,
    "Security Guard — Noida (Demo Listing)",
    "Noida, UP",
    "Demonstration job listing for trained security guards. Replace with real openings.",
  );

  await db.prepare(
    `INSERT INTO compliance_records (id, organization_id, title, category, state_code, expires_at, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id("cmp_"),
    orgId,
    "Agency License Tracker (Demo)",
    "licensing",
    "UP",
    "2026-12-31",
    "Software tracks expiry dates. Compliance is not automatically guaranteed.",
  );

  await db.prepare(
    `INSERT INTO invoices (id, client_id, invoice_code, amount, gst_amount, status, due_date, period_month)
     VALUES (?, ?, ?, ?, ?, 'issued', ?, ?)`,
  ).run(id("invc_"), clientId, "INV-DEMO-001", 40000, 7200, "2026-04-15", "2026-03");

  await db.prepare(
    `INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING`,
  ).run(
    "branding",
    JSON.stringify({
      name: BRAND.name,
      tagline: BRAND.tagline,
      whatsappInquiry: "+910000000000",
      demoMode: true,
    }),
  );

  await db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, meta)
     VALUES (?, ?, 'seed', 'system', 'bootstrap', ?)`,
  ).run(id("aud_"), users[0].id, JSON.stringify({ at: nowIso(), note: "Demo seed" }));

  return {
    seeded: true,
    demoPassword: "Demo@12345",
    accounts: [
      "admin@demo.sentricore.local",
      "sales@demo.sentricore.local",
      "ops@demo.sentricore.local",
      "client@demo.sentricore.local",
      "supervisor@demo.sentricore.local",
      "guard@demo.sentricore.local",
    ],
  };
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  initSchema()
    .then(async () => {
      console.log(await seedIfEmpty());
      await pool.end();
    })
    .catch(async (err) => {
      console.error(err);
      await pool.end().catch(() => undefined);
      process.exit(1);
    });
}
