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

  ensureColumn("site_surveys", "survey_code", "TEXT");
  ensureColumn("site_surveys", "surveyor_id", "TEXT");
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

  // Stage 3: Recruitment & Employees extensions
  ensureColumn("employees", "email", "TEXT");
  ensureColumn("employees", "date_of_birth", "TEXT");
  ensureColumn("employees", "preferred_language", "TEXT DEFAULT 'en'");
  ensureColumn("employees", "department_id", "TEXT");
  ensureColumn("employees", "employment_type", "TEXT DEFAULT 'full_time'");
  ensureColumn("employees", "availability_status", "TEXT DEFAULT 'available'");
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
};
