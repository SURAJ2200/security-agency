import { DEFAULT_ROLE_PERMISSIONS, ROLE_LABELS, type Role } from "@sentricore/shared";
import { db, hashPassword, id, nowIso } from "./index.js";

export async function seedFoundationData() {
  const allowDemoSeed = process.env.SENTRICORE_ALLOW_DEMO_SEED === "1";
  const org = (await db.prepare(`SELECT id, name, legal_name FROM organizations LIMIT 1`).get()) as
    | { id: string; name: string; legal_name: string | null }
    | undefined;
  if (!org) return;

  // 1. Populate demo organization metadata only when demo seeding is explicitly enabled
  if (allowDemoSeed && !org.legal_name) {
    await db.prepare(
      `UPDATE organizations SET
         legal_name = ?,
         display_name = ?,
         tagline = 'Smarter Security. Stronger Protection.',
         registration_number = 'CIN-U74999DL2020PTC000001 (Demo)',
         email = 'info@sentricore.local',
         phone = '+91-11-4000-0000',
         website = 'https://sentricore.local',
         registered_office = 'Tower B, Sector 62, Noida (Demo)',
         city = 'Noida',
         state = 'Uttar Pradesh',
         pin_code = '201301',
         gstin = '09DEMOS1234F1Z5',
         pan = 'DEMOS1234F',
         financial_year = '2026-27',
         currency = 'INR',
         timezone = 'Asia/Kolkata',
         updated_at = ?
       WHERE id = ?`,
    ).run(org.name, org.name, nowIso(), org.id);
  }

  // 2. Ensure branches reference existing organization records; only seed demo second branch/user in demo mode
  const branches = (await db.prepare(`SELECT id, code, name FROM branches WHERE organization_id = ?`).all(org.id)) as Array<{
    id: string;
    code: string | null;
    name: string;
  }>;
  if (allowDemoSeed && branches[0] && !branches[0].code) {
    await db.prepare(
      `UPDATE branches SET code = 'DEL-HQ', operating_region = 'North India', status = 'active' WHERE id = ?`,
    ).run(branches[0].id);
  }

  const primaryBranchId = branches[0]?.id ?? null;

  if (allowDemoSeed) {
    let secondBranch = branches.find((b) => b.code === "MUM-01");
    if (!secondBranch && branches.length < 2) {
      const mumId = id("br_");
      await db.prepare(
        `INSERT INTO branches (id, organization_id, code, name, address, city, state, pin_code, phone, email, operating_region, status)
         VALUES (?, ?, 'MUM-01', 'Demo Branch — Mumbai West', 'Andheri East, MIDC (Demo)', 'Mumbai', 'Maharashtra', '400093', '+91-22-4000-0002', 'mumbai@demo.sentricore.local', 'West India', 'active')`,
      ).run(mumId, org.id);
      secondBranch = { id: mumId, code: "MUM-01", name: "Demo Branch — Mumbai West" };
    }

    // 3. Ensure branch@demo.sentricore.local exists only in demo mode
    const branchUser = (await db
      .prepare(`SELECT id FROM users WHERE email = 'branch@demo.sentricore.local'`)
      .get()) as { id: string } | undefined;
    if (!branchUser && primaryBranchId) {
      await db.prepare(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role, organization_id, branch_id, locale, is_active, is_demo)
         VALUES (?, 'branch@demo.sentricore.local', ?, 'Vikramaditya Rao', '+91-9000000009', 'branch_admin', ?, ?, 'en', 1, 1)
         ON CONFLICT (email) DO NOTHING`,
      ).run(id("usr_"), hashPassword("Demo@12345"), org.id, primaryBranchId);
    }
    await db.prepare(`UPDATE users SET is_demo = 1 WHERE email LIKE '%@demo.sentricore.local'`).run();
  }

  // 4. Seed system roles & permissions
  const systemRoles: Array<{ code: Role; scope: string; desc: string }> = [
    { code: "super_admin", scope: "organization", desc: "Full organization-wide administrative control" },
    { code: "branch_admin", scope: "branch", desc: "Assigned branch management and delegated approvals" },
    { code: "sales_manager", scope: "branch", desc: "Leads, surveys, quotations, contracts and renewals" },
    { code: "operations_manager", scope: "branch", desc: "Deployments, rosters, attendance, replacements and field ops" },
    { code: "hr_manager", scope: "branch", desc: "Recruitment, onboarding, verification, leave and payroll prep" },
    { code: "finance_manager", scope: "organization", desc: "Salary structures, payroll approval, invoices and reconciliation" },
  ];

  const insertRoleSql = `INSERT INTO roles (id, code, name, description, scope, is_system, permissions_json)
     VALUES (?, ?, ?, ?, ?, 1, ?) ON CONFLICT (code) DO NOTHING`;
  for (const r of systemRoles) {
    await db.prepare(insertRoleSql).run(
      id("role_"),
      r.code,
      ROLE_LABELS[r.code],
      r.desc,
      r.scope,
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS[r.code] ?? {}),
    );
  }

  // 5. Seed departments & designations
  const deptCount = ((await db.prepare(`SELECT COUNT(*) as c FROM departments WHERE organization_id = ?`).get(org.id)) as { c: number }).c;
  if (deptCount === 0) {
    const opsDeptId = id("dept_");
    const hrDeptId = id("dept_");
    const finDeptId = id("dept_");
    const salesDeptId = id("dept_");
    const insertDeptSql = `INSERT INTO departments (id, organization_id, branch_id, code, name, description, status)
       VALUES (?, ?, ?, ?, ?, ?, 'active')`;
    await db.prepare(insertDeptSql).run(opsDeptId, org.id, primaryBranchId, "OPS", "Field Operations", "Guarding, patrol and site supervision");
    await db.prepare(insertDeptSql).run(hrDeptId, org.id, primaryBranchId, "HR", "Human Resources", "Recruitment, onboarding, verification and leave");
    await db.prepare(insertDeptSql).run(finDeptId, org.id, primaryBranchId, "FIN", "Finance & Payroll", "Billing, collections, payroll and compliance");
    await db.prepare(insertDeptSql).run(salesDeptId, org.id, primaryBranchId, "SLS", "Sales & Client Relations", "Lead acquisition, surveys and contracts");

    const insertDesigSql = `INSERT INTO designations (id, organization_id, department_id, code, name, grade, description, required_qualifications, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`;
    await db.prepare(insertDesigSql).run(id("des_"), org.id, opsDeptId, "SG", "Security Guard", "L1", "Uniformed site security personnel", "PSARA basic training, Police verification");
    await db.prepare(insertDesigSql).run(id("des_"), org.id, opsDeptId, "HG", "Head Guard", "L2", "Shift lead and post commander", "2+ years guarding experience");
    await db.prepare(insertDesigSql).run(id("des_"), org.id, opsDeptId, "FS", "Field Supervisor", "L3", "Multi-site patrol and inspection supervisor", "Supervisor certification, valid DL");
    await db.prepare(insertDesigSql).run(id("des_"), org.id, opsDeptId, "SO", "Security Officer", "L4", "Site security officer for enterprise campuses", "Graduate, security management training");
    await db.prepare(insertDesigSql).run(id("des_"), org.id, opsDeptId, "HK", "Housekeeping Staff", "L1", "Facility and housekeeping support staff", "Basic facility training");
    await db.prepare(insertDesigSql).run(id("des_"), org.id, opsDeptId, "OM", "Operations Manager", "L5", "Branch/regional operations head", "5+ years security operations");
  }

  // 6. Seed typed system settings & security policy
  const defaultSettings: Record<string, unknown> = {
    "system.config": {
      company_timezone: "Asia/Kolkata",
      currency: "INR",
      default_language: "en",
      date_format: "DD/MM/YYYY",
      financial_year_start_month: 4,
      invoice_prefix: "SC-INV-",
      quotation_prefix: "SC-QT-",
      employee_prefix: "SC-EMP-",
      max_upload_mb: 10,
      attendance_geofence_default_m: 150,
      attendance_grace_minutes: 15,
      require_maker_checker_payroll: true,
      require_maker_checker_finance: true,
    },
    "security.policy": {
      enforce_mfa_admins: false,
      session_timeout_minutes: 720,
      password_min_length: 8,
      max_failed_logins: 5,
      lockout_minutes: 30,
    },
  };
  const insertSettingSql = `INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING`;
  for (const [k, v] of Object.entries(defaultSettings)) {
    await db.prepare(insertSettingSql).run(k, JSON.stringify(v));
  }

  // 7. Seed initial backup verification record
  const bkpCount = ((await db.prepare(`SELECT COUNT(*) as c FROM backup_history WHERE organization_id = ?`).get(org.id)) as { c: number }).c;
  if (bkpCount === 0) {
    await db.prepare(
      `INSERT INTO backup_history (id, organization_id, backup_type, status, notes, verified_at)
       VALUES (?, ?, 'postgresql_snapshot', 'verified', 'Initial PostgreSQL schema and database verification', ?)`,
    ).run(id("bkp_"), org.id, nowIso());
  }
}
