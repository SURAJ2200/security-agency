import Database from "better-sqlite3";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "../../data");
if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.SQLITE_PATH || join(dataDir, "sentricore.db");
export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const schema = readFileSync(join(__dirname, "schema.sql"), "utf8");
db.exec(schema);

function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function runStageMigrations() {
  // Stage 1: Organization extensions
  ensureColumn("organizations", "legal_name", "TEXT");
  ensureColumn("organizations", "display_name", "TEXT");
  ensureColumn("organizations", "tagline", "TEXT");
  ensureColumn("organizations", "registration_number", "TEXT");
  ensureColumn("organizations", "email", "TEXT");
  ensureColumn("organizations", "phone", "TEXT");
  ensureColumn("organizations", "website", "TEXT");
  ensureColumn("organizations", "registered_office", "TEXT");
  ensureColumn("organizations", "city", "TEXT");
  ensureColumn("organizations", "state", "TEXT");
  ensureColumn("organizations", "pin_code", "TEXT");
  ensureColumn("organizations", "gstin", "TEXT");
  ensureColumn("organizations", "pan", "TEXT");
  ensureColumn("organizations", "financial_year", "TEXT DEFAULT '2026-27'");
  ensureColumn("organizations", "currency", "TEXT DEFAULT 'INR'");
  ensureColumn("organizations", "timezone", "TEXT DEFAULT 'Asia/Kolkata'");
  ensureColumn("organizations", "logo_url", "TEXT");
  ensureColumn("organizations", "invoice_branding", "TEXT");
  ensureColumn("organizations", "letterhead_branding", "TEXT");
  ensureColumn("organizations", "updated_at", "TEXT");

  // Stage 1: Branch extensions
  ensureColumn("branches", "code", "TEXT");
  ensureColumn("branches", "address", "TEXT");
  ensureColumn("branches", "pin_code", "TEXT");
  ensureColumn("branches", "phone", "TEXT");
  ensureColumn("branches", "email", "TEXT");
  ensureColumn("branches", "manager_user_id", "TEXT");
  ensureColumn("branches", "operating_region", "TEXT");
  ensureColumn("branches", "status", "TEXT NOT NULL DEFAULT 'active'");
  ensureColumn("branches", "archived_at", "TEXT");

  // Stage 1: User extensions
  ensureColumn("users", "last_login_at", "TEXT");
  ensureColumn("users", "failed_login_attempts", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "locked_until", "TEXT");
  ensureColumn("users", "is_demo", "INTEGER NOT NULL DEFAULT 0");

  // Stage 1: Audit log extensions
  ensureColumn("audit_logs", "organization_id", "TEXT");
  ensureColumn("audit_logs", "branch_id", "TEXT");
  ensureColumn("audit_logs", "request_id", "TEXT");
  ensureColumn("audit_logs", "previous_value", "TEXT");
  ensureColumn("audit_logs", "new_value", "TEXT");
  ensureColumn("audit_logs", "reason", "TEXT");

  // Stage 2: Sales & CRM + Client Management extensions
  ensureColumn("leads", "lead_code", "TEXT");
  ensureColumn("leads", "industry", "TEXT");
  ensureColumn("leads", "service_requirement", "TEXT");
  ensureColumn("leads", "estimated_manpower", "INTEGER DEFAULT 0");
  ensureColumn("leads", "location", "TEXT");
  ensureColumn("leads", "priority", "TEXT NOT NULL DEFAULT 'medium'");
  ensureColumn("leads", "assigned_to", "TEXT");
  ensureColumn("leads", "next_follow_up", "TEXT");
  ensureColumn("leads", "lost_reason", "TEXT");
  ensureColumn("leads", "converted_request_id", "TEXT");
  ensureColumn("leads", "updated_at", "TEXT");

  ensureColumn("lead_followups", "conversation_notes", "TEXT");
  ensureColumn("lead_followups", "next_action", "TEXT");
  ensureColumn("lead_followups", "interaction_at", "TEXT");
  ensureColumn("lead_followups", "call_duration_minutes", "INTEGER");
  ensureColumn("lead_followups", "completed_by", "TEXT");
  ensureColumn("lead_followups", "updated_at", "TEXT");

  ensureColumn("site_surveys", "survey_code", "TEXT");
  ensureColumn("site_surveys", "surveyor_id", "TEXT");
  ensureColumn("site_surveys", "survey_instructions", "TEXT");
  ensureColumn("site_surveys", "completed_by", "TEXT");
  ensureColumn("site_surveys", "updated_at", "TEXT");
  ensureColumn("site_surveys", "entry_exit_observations", "TEXT");
  ensureColumn("site_surveys", "existing_arrangements", "TEXT");
  ensureColumn("site_surveys", "risk_observations", "TEXT");
  ensureColumn("site_surveys", "recommended_guards", "INTEGER DEFAULT 0");
  ensureColumn("site_surveys", "recommended_supervisors", "INTEGER DEFAULT 0");
  ensureColumn("site_surveys", "equipment_requirements", "TEXT");
  ensureColumn("site_surveys", "recommendations", "TEXT");
  ensureColumn("site_surveys", "review_status", "TEXT NOT NULL DEFAULT 'pending'");
  ensureColumn("site_surveys", "reviewed_by", "TEXT");
  ensureColumn("site_surveys", "reviewed_at", "TEXT");

  ensureColumn("quotations", "version_number", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("quotations", "subtotal", "REAL DEFAULT 0");
  ensureColumn("quotations", "discount_amount", "REAL DEFAULT 0");
  ensureColumn("quotations", "tax_rate", "REAL DEFAULT 18");
  ensureColumn("quotations", "tax_amount", "REAL DEFAULT 0");
  ensureColumn("quotations", "additional_charges", "REAL DEFAULT 0");
  ensureColumn("quotations", "payment_terms", "TEXT");
  ensureColumn("quotations", "service_terms", "TEXT");
  ensureColumn("quotations", "approval_status", "TEXT NOT NULL DEFAULT 'pending'");
  ensureColumn("quotations", "approved_by", "TEXT");
  ensureColumn("quotations", "approved_at", "TEXT");
  ensureColumn("quotations", "lead_id", "TEXT");
  ensureColumn("quotations", "site_survey_id", "TEXT");
  ensureColumn("quotations", "sales_executive_id", "TEXT");
  ensureColumn("quotations", "quotation_date", "TEXT");
  ensureColumn("quotations", "service_title", "TEXT");
  ensureColumn("quotations", "service_start_date", "TEXT");
  ensureColumn("quotations", "contract_months", "INTEGER DEFAULT 12");
  ensureColumn("quotations", "billing_cycle", "TEXT DEFAULT 'monthly'");
  ensureColumn("quotations", "discount_type", "TEXT DEFAULT 'fixed'");
  ensureColumn("quotations", "discount_value", "REAL DEFAULT 0");
  ensureColumn("quotations", "taxable_amount", "REAL DEFAULT 0");
  ensureColumn("quotations", "tax_treatment", "TEXT DEFAULT 'gst_18'");
  ensureColumn("quotations", "monthly_total", "REAL DEFAULT 0");
  ensureColumn("quotations", "contract_total", "REAL DEFAULT 0");
  ensureColumn("quotations", "internal_remarks", "TEXT");
  ensureColumn("quotations", "manpower_override_reason", "TEXT");
  ensureColumn("quotations", "customer_response_notes", "TEXT");
  ensureColumn("quotations", "parent_quote_id", "TEXT");
  ensureColumn("quotations", "updated_at", "TEXT");

  ensureColumn("clients", "client_code", "TEXT");
  ensureColumn("clients", "branch_id", "TEXT");
  ensureColumn("clients", "account_manager_id", "TEXT");
  ensureColumn("clients", "billing_address", "TEXT");
  ensureColumn("clients", "payment_terms", "TEXT DEFAULT 'Net 30'");

  ensureColumn("client_contacts", "contact_type", "TEXT DEFAULT 'primary'");
  ensureColumn("client_contacts", "billing_responsibility", "INTEGER DEFAULT 0");
  ensureColumn("client_contacts", "escalation_responsibility", "INTEGER DEFAULT 0");
  ensureColumn("client_contacts", "status", "TEXT NOT NULL DEFAULT 'active'");

  ensureColumn("client_sites", "site_code", "TEXT");
  ensureColumn("client_sites", "branch_id", "TEXT");
  ensureColumn("client_sites", "supervisor_id", "TEXT");
  ensureColumn("client_sites", "required_guards", "INTEGER DEFAULT 0");
  ensureColumn("client_sites", "required_supervisors", "INTEGER DEFAULT 0");
  ensureColumn("client_sites", "security_instructions", "TEXT");
  ensureColumn("client_sites", "emergency_contacts", "TEXT");
  ensureColumn("client_sites", "status", "TEXT NOT NULL DEFAULT 'active'");

  ensureColumn("contracts", "version_number", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("contracts", "payment_terms", "TEXT DEFAULT 'Net 30'");
  ensureColumn("contracts", "billing_frequency", "TEXT DEFAULT 'monthly'");
  ensureColumn("contracts", "service_obligations", "TEXT");
  ensureColumn("contracts", "signed_at", "TEXT");
  ensureColumn("contracts", "approved_by", "TEXT");
  ensureColumn("contracts", "approved_at", "TEXT");
  ensureColumn("contracts", "lead_id", "TEXT");
  ensureColumn("contracts", "site_survey_id", "TEXT");
  ensureColumn("contracts", "sales_executive_id", "TEXT");
  ensureColumn("contracts", "company_name", "TEXT");
  ensureColumn("contracts", "contact_person", "TEXT");
  ensureColumn("contracts", "contact_phone", "TEXT");
  ensureColumn("contracts", "contact_email", "TEXT");
  ensureColumn("contracts", "billing_address", "TEXT");
  ensureColumn("contracts", "service_location", "TEXT");
  ensureColumn("contracts", "quotation_code", "TEXT");
  ensureColumn("contracts", "quotation_version", "INTEGER DEFAULT 1");
  ensureColumn("contracts", "contract_title", "TEXT");
  ensureColumn("contracts", "contract_type", "TEXT DEFAULT 'Security Services Agreement'");
  ensureColumn("contracts", "contract_date", "TEXT");
  ensureColumn("contracts", "contract_months", "INTEGER DEFAULT 12");
  ensureColumn("contracts", "service_type", "TEXT");
  ensureColumn("contracts", "billing_cycle", "TEXT DEFAULT 'monthly'");
  ensureColumn("contracts", "notice_period_days", "INTEGER DEFAULT 30");
  ensureColumn("contracts", "renewal_terms", "TEXT");
  ensureColumn("contracts", "line_items", "TEXT DEFAULT '[]'");
  ensureColumn("contracts", "total_manpower", "INTEGER DEFAULT 0");
  ensureColumn("contracts", "guards_count", "INTEGER DEFAULT 0");
  ensureColumn("contracts", "supervisors_count", "INTEGER DEFAULT 0");
  ensureColumn("contracts", "subtotal", "REAL DEFAULT 0");
  ensureColumn("contracts", "discount_amount", "REAL DEFAULT 0");
  ensureColumn("contracts", "taxable_amount", "REAL DEFAULT 0");
  ensureColumn("contracts", "tax_rate", "REAL DEFAULT 18");
  ensureColumn("contracts", "tax_amount", "REAL DEFAULT 0");
  ensureColumn("contracts", "monthly_amount", "REAL DEFAULT 0");
  ensureColumn("contracts", "contract_value", "REAL DEFAULT 0");
  ensureColumn("contracts", "payment_due_days", "INTEGER DEFAULT 15");
  ensureColumn("contracts", "scope_of_services", "TEXT");
  ensureColumn("contracts", "duty_hours", "TEXT");
  ensureColumn("contracts", "attendance_requirements", "TEXT");
  ensureColumn("contracts", "replacement_policy", "TEXT");
  ensureColumn("contracts", "client_responsibilities", "TEXT");
  ensureColumn("contracts", "agency_responsibilities", "TEXT");
  ensureColumn("contracts", "sla_requirements", "TEXT");
  ensureColumn("contracts", "termination_conditions", "TEXT");
  ensureColumn("contracts", "renewal_conditions", "TEXT");
  ensureColumn("contracts", "additional_terms", "TEXT");
  ensureColumn("contracts", "internal_remarks", "TEXT");
  ensureColumn("contracts", "customer_rep_name", "TEXT");
  ensureColumn("contracts", "customer_rep_designation", "TEXT");
  ensureColumn("contracts", "company_rep_name", "TEXT");
  ensureColumn("contracts", "company_rep_designation", "TEXT");
  ensureColumn("contracts", "supporting_document", "TEXT");
  ensureColumn("contracts", "signed_document", "TEXT");
  ensureColumn("contracts", "customer_signed_at", "TEXT");
  ensureColumn("contracts", "company_signed_at", "TEXT");
  ensureColumn("contracts", "approval_status", "TEXT NOT NULL DEFAULT 'pending'");
  ensureColumn("contracts", "approval_remarks", "TEXT");
  ensureColumn("contracts", "rejection_reason", "TEXT");
  ensureColumn("contracts", "approval_history", "TEXT DEFAULT '[]'");
  ensureColumn("contracts", "signing_status", "TEXT NOT NULL DEFAULT 'pending'");
  ensureColumn("contracts", "created_by", "TEXT");
  ensureColumn("contracts", "updated_at", "TEXT");

  ensureColumn("deployment_change_requests", "client_id", "TEXT");
  ensureColumn("deployment_change_requests", "site_id", "TEXT");
  ensureColumn("deployment_change_requests", "requested_by", "TEXT");

  // Make contracts.client_id nullable on existing SQLite DBs so Draft/Pending contracts can exist before activation
  const ctrCols = db.prepare(`PRAGMA table_info(contracts)`).all() as Array<{ name: string; notnull: number }>;
  const clientCol = ctrCols.find((c) => c.name === "client_id");
  if (clientCol && clientCol.notnull === 1) {
    const colNames = ctrCols.map((c) => c.name).join(", ");
    db.pragma("foreign_keys = OFF");
    db.transaction(() => {
      db.exec(`CREATE TABLE contracts_new AS SELECT * FROM contracts WHERE 0`);
      // Rebuild contracts with nullable client_id preserving all columns
      const colDefs = (
        db.prepare(`PRAGMA table_info(contracts)`).all() as Array<{
          name: string;
          type: string;
          notnull: number;
          dflt_value: string | null;
          pk: number;
        }>
      )
        .map((c) => {
          const pk = c.pk ? " PRIMARY KEY" : "";
          const nn = c.notnull && c.name !== "client_id" ? " NOT NULL" : "";
          const dflt =
            c.dflt_value !== null
              ? ` DEFAULT ${c.dflt_value.includes("(") && !c.dflt_value.startsWith("(") ? `(${c.dflt_value})` : c.dflt_value}`
              : "";
          return `${c.name} ${c.type || "TEXT"}${pk}${nn}${dflt}`;
        })
        .join(", ");
      db.exec(`DROP TABLE contracts_new`);
      db.exec(`CREATE TABLE contracts_new (${colDefs})`);
      db.exec(`INSERT INTO contracts_new (${colNames}) SELECT ${colNames} FROM contracts`);
      db.exec(`DROP TABLE contracts`);
      db.exec(`ALTER TABLE contracts_new RENAME TO contracts`);
    })();
    db.pragma("foreign_keys = ON");
  }

  // Stage 3: Recruitment & Employees extensions
  ensureColumn("employees", "email", "TEXT");
  ensureColumn("employees", "date_of_birth", "TEXT");
  ensureColumn("employees", "preferred_language", "TEXT DEFAULT 'en'");
  ensureColumn("employees", "department_id", "TEXT");
  ensureColumn("employees", "employment_type", "TEXT DEFAULT 'full_time'");
  ensureColumn("employees", "availability_status", "TEXT DEFAULT 'available'");

  // Client Portal extensions
  ensureColumn("ticket_messages", "is_internal", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("incidents", "client_visible", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("export_history", "client_id", "TEXT");
  ensureColumn("export_history", "filters_json", "TEXT");
  ensureColumn("clients", "logo_url", "TEXT");
  ensureColumn("clients", "gstin", "TEXT");
  ensureColumn("clients", "email", "TEXT");
  ensureColumn("clients", "phone", "TEXT");
  ensureColumn("clients", "registered_address", "TEXT");
  ensureColumn("clients", "display_name", "TEXT");
  ensureColumn("clients", "legal_name", "TEXT");
  ensureColumn("users", "last_login_at", "TEXT");
  ensureColumn("employees", "source_application_id", "TEXT");

  ensureColumn("employee_documents", "review_status", "TEXT DEFAULT 'pending'");
  ensureColumn("employee_documents", "reviewer_id", "TEXT");
  ensureColumn("employee_documents", "issue_date", "TEXT");

  ensureColumn("job_listings", "job_code", "TEXT");
  ensureColumn("job_listings", "designation", "TEXT");
  ensureColumn("job_listings", "branch_id", "TEXT");
  ensureColumn("job_listings", "vacancies", "INTEGER DEFAULT 1");
  ensureColumn("job_listings", "qualifications", "TEXT");
  ensureColumn("job_listings", "salary_range", "TEXT");
  ensureColumn("job_listings", "closing_date", "TEXT");
  ensureColumn("job_listings", "published", "INTEGER DEFAULT 1");

  ensureColumn("job_applications", "applicant_code", "TEXT");
  ensureColumn("job_applications", "experience_years", "REAL DEFAULT 0");
  ensureColumn("job_applications", "qualifications", "TEXT");
  ensureColumn("job_applications", "source", "TEXT DEFAULT 'website'");
  ensureColumn("job_applications", "stage", "TEXT DEFAULT 'applied'");
  ensureColumn("job_applications", "converted_employee_id", "TEXT");

  // Stage 5: Attendance, HR & Replacements extensions
  ensureColumn("attendance", "source", "TEXT NOT NULL DEFAULT 'employee_gps_qr'");
  ensureColumn("attendance", "manual_reason", "TEXT");
  ensureColumn("attendance", "entered_by", "TEXT");
  ensureColumn("attendance", "overtime_minutes", "INTEGER DEFAULT 0");

  ensureColumn("attendance_corrections", "shift_date", "TEXT");
  ensureColumn("attendance_corrections", "original_status", "TEXT");
  ensureColumn("attendance_corrections", "proposed_status", "TEXT");
  ensureColumn("attendance_corrections", "reviewer_id", "TEXT");
  ensureColumn("attendance_corrections", "reviewed_at", "TEXT");

  // Stage 7: Payroll extensions
  ensureColumn("payroll_runs", "approved_by", "TEXT");
  ensureColumn("payroll_runs", "approved_at", "TEXT");

  // Stage 8: Inventory extensions
  ensureColumn("inventory_items", "reorder_level", "INTEGER NOT NULL DEFAULT 10");

  // Dynamic Centralized RBAC & Dashboard Management extensions
  ensureColumn("roles", "portal_access", "TEXT NOT NULL DEFAULT 'employee'");
  ensureColumn("roles", "is_active", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("roles", "data_scope", "TEXT NOT NULL DEFAULT 'own'");
  ensureColumn("roles", "dashboard_config_json", "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn("roles", "employee_modules_json", "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn("users", "department_id", "TEXT");
  ensureColumn("users", "designation_id", "TEXT");
  ensureColumn("users", "reporting_manager_id", "TEXT");
  ensureColumn("users", "portal_access", "TEXT");
  ensureColumn("employees", "department_id", "TEXT");
  ensureColumn("employees", "reporting_manager_id", "TEXT");

  // Simple Employee Portal extensions
  ensureColumn("users", "audio_assist", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("notifications", "acknowledged_at", "TEXT");
  ensureColumn("grievances", "is_sensitive", "INTEGER NOT NULL DEFAULT 0");

  // Supervisor Portal extensions on existing tables
  ensureColumn("attendance", "verification_remarks", "TEXT");
  ensureColumn("attendance", "flagged", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("attendance", "flag_reason", "TEXT");
  ensureColumn("attendance", "verified_by", "TEXT");
  ensureColumn("attendance", "verified_at", "TEXT");

  ensureColumn("attendance_corrections", "supervisor_recommendation", "TEXT");
  ensureColumn("attendance_corrections", "supervisor_notes", "TEXT");
  ensureColumn("attendance_corrections", "supervisor_recommended_by", "TEXT");
  ensureColumn("attendance_corrections", "supervisor_recommended_at", "TEXT");
  ensureColumn("attendance_corrections", "evidence_path", "TEXT");

  ensureColumn("leave_requests", "supervisor_recommendation", "TEXT");
  ensureColumn("leave_requests", "supervisor_notes", "TEXT");
  ensureColumn("leave_requests", "supervisor_recommended_by", "TEXT");
  ensureColumn("leave_requests", "supervisor_recommended_at", "TEXT");
  ensureColumn("leave_requests", "clarification_request", "TEXT");

  ensureColumn("shift_change_requests", "site_id", "TEXT");
  ensureColumn("shift_change_requests", "employee_id", "TEXT");
  ensureColumn("shift_change_requests", "requested_by", "TEXT");
  ensureColumn("shift_change_requests", "effective_date", "TEXT");
  ensureColumn("shift_change_requests", "requested_start_time", "TEXT");
  ensureColumn("shift_change_requests", "requested_end_time", "TEXT");
  ensureColumn("shift_change_requests", "additional_manpower", "INTEGER DEFAULT 0");
  ensureColumn("shift_change_requests", "reviewed_by", "TEXT");
  ensureColumn("shift_change_requests", "reviewed_at", "TEXT");
  ensureColumn("shift_change_requests", "review_notes", "TEXT");

  ensureColumn("replacement_requests", "shift_date", "TEXT");
  ensureColumn("replacement_requests", "shift_start", "TEXT");
  ensureColumn("replacement_requests", "shift_end", "TEXT");
  ensureColumn("replacement_requests", "required_designation", "TEXT");
  ensureColumn("replacement_requests", "original_employee_id", "TEXT");
  ensureColumn("replacement_requests", "priority", "TEXT DEFAULT 'medium'");
  ensureColumn("replacement_requests", "instructions", "TEXT");
  ensureColumn("replacement_requests", "requested_by", "TEXT");

  ensureColumn("site_inspections", "inspection_code", "TEXT");
  ensureColumn("site_inspections", "shift_id", "TEXT");
  ensureColumn("site_inspections", "inspection_date", "TEXT");
  ensureColumn("site_inspections", "inspection_type", "TEXT DEFAULT 'routine'");
  ensureColumn("site_inspections", "checklist_json", "TEXT DEFAULT '[]'");
  ensureColumn("site_inspections", "overall_result", "TEXT DEFAULT 'satisfactory'");
  ensureColumn("site_inspections", "status", "TEXT DEFAULT 'submitted'");
  ensureColumn("site_inspections", "client_visible", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("site_inspections", "reviewed_by", "TEXT");
  ensureColumn("site_inspections", "reviewed_at", "TEXT");
  ensureColumn("site_inspections", "review_notes", "TEXT");

  ensureColumn("employee_tasks", "shift_id", "TEXT");
  ensureColumn("employee_tasks", "assigned_by_user_id", "TEXT");
  ensureColumn("employee_tasks", "priority", "TEXT DEFAULT 'medium'");
  ensureColumn("employee_tasks", "required_evidence", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("employee_tasks", "evidence_path", "TEXT");

  ensureColumn("incidents", "occurrence_at", "TEXT");
  ensureColumn("incidents", "immediate_action", "TEXT");
  ensureColumn("incidents", "employee_id", "TEXT");
  ensureColumn("incidents", "evidence_paths", "TEXT DEFAULT '[]'");
  ensureColumn("incidents", "acknowledged_by", "TEXT");
  ensureColumn("incidents", "acknowledged_at", "TEXT");
  ensureColumn("incidents", "escalated_to_ops", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("incidents", "escalated_at", "TEXT");
  ensureColumn("incidents", "escalated_reason", "TEXT");

  // Ensure default 12-point inspection template exists
  const tplCount = (db.prepare(`SELECT COUNT(*) as c FROM inspection_templates`).get() as { c: number }).c;
  if (tplCount === 0) {
    const defaultChecklist = [
      { key: "required_guards_available", label: "Required guards available" },
      { key: "guards_at_posts", label: "Guards present at assigned posts" },
      { key: "uniform_condition", label: "Uniform condition" },
      { key: "id_cards_available", label: "Employee ID cards available" },
      { key: "required_equipment", label: "Required equipment available" },
      { key: "visitor_register", label: "Visitor register maintained" },
      { key: "entry_exit_procedures", label: "Entry and exit procedures followed" },
      { key: "patrol_completed", label: "Patrol responsibilities completed" },
      { key: "site_instructions_followed", label: "Site instructions followed" },
      { key: "emergency_contacts_available", label: "Relevant emergency contacts available" },
      { key: "outstanding_operational_issues", label: "No critical outstanding operational issues" },
      { key: "overall_inspection_result", label: "Overall inspection result" },
    ];
    db.prepare(
      `INSERT INTO inspection_templates (id, name, description, checklist_json, is_default)
       VALUES (?, ?, ?, ?, 1)`,
    ).run(
      "itpl_default_12",
      "Standard 12-Point Security Site Inspection",
      "Default SentriCore field inspection checklist covering staffing, uniform, ID, equipment, visitor logs, patrols and safety.",
      JSON.stringify(defaultChecklist),
    );
  }
}

runStageMigrations();

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const next = scryptSync(password, salt, 64);
  const prev = Buffer.from(hash, "hex");
  return prev.length === next.length && timingSafeEqual(prev, next);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function id(prefix = ""): string {
  return `${prefix}${randomBytes(8).toString("hex")}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export type DbUser = {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  role: string;
  organization_id: string | null;
  branch_id: string | null;
  client_id: string | null;
  employee_id: string | null;
  locale: string;
  mfa_enabled: number;
  is_active: number;
  department_id?: string | null;
  designation_id?: string | null;
  reporting_manager_id?: string | null;
  portal_access?: string | null;
};
