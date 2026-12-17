-- SentriCore PostgreSQL Schema (Local Postgres / DBeaver & Supabase Production)
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'agency',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL,
  organization_id TEXT REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  client_id TEXT,
  employee_id TEXT,
  locale TEXT NOT NULL DEFAULT 'en',
  mfa_enabled INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  industry TEXT,
  gstin TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS client_contacts (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  title TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS client_sites (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  geofence_radius_m INTEGER NOT NULL DEFAULT 150,
  qr_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  user_id TEXT REFERENCES users(id),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  designation TEXT NOT NULL,
  gender TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  photo_url TEXT,
  training_status TEXT NOT NULL DEFAULT 'pending',
  verification_status TEXT NOT NULL DEFAULT 'pending',
  hire_date TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employee_documents (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  doc_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  is_sensitive INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS training_records (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  title TEXT NOT NULL,
  completed_at TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  certificate_url TEXT
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  organization TEXT,
  message TEXT,
  source TEXT NOT NULL DEFAULT 'contact',
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS deployment_requests (
  id TEXT PRIMARY KEY,
  request_code TEXT NOT NULL UNIQUE,
  client_id TEXT REFERENCES clients(id),
  status TEXT NOT NULL DEFAULT 'submitted',
  industry_type TEXT NOT NULL,
  organization_name TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  location_address TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL,
  guards_required INTEGER NOT NULL DEFAULT 0,
  supervisors_required INTEGER NOT NULL DEFAULT 0,
  gender_preference TEXT NOT NULL DEFAULT 'any',
  shift_duration_hours INTEGER NOT NULL DEFAULT 8,
  shift_type TEXT NOT NULL,
  coverage_notes TEXT,
  start_date TEXT NOT NULL,
  contract_months INTEGER NOT NULL,
  training_requirements TEXT,
  additional_services TEXT NOT NULL DEFAULT '[]',
  site_requirements TEXT,
  access_instructions TEXT,
  created_by TEXT REFERENCES users(id),
  assigned_to TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS site_surveys (
  id TEXT PRIMARY KEY,
  survey_code TEXT,
  deployment_request_id TEXT NOT NULL REFERENCES deployment_requests(id),
  surveyor_id TEXT REFERENCES users(id),
  scheduled_at TEXT,
  survey_instructions TEXT,
  completed_at TEXT,
  completed_by TEXT REFERENCES users(id),
  findings TEXT,
  entry_exit_observations TEXT,
  existing_arrangements TEXT,
  risk_observations TEXT,
  recommended_guards INTEGER DEFAULT 0,
  recommended_supervisors INTEGER DEFAULT 0,
  equipment_requirements TEXT,
  recommendations TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  review_status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  deployment_request_id TEXT NOT NULL REFERENCES deployment_requests(id),
  lead_id TEXT REFERENCES leads(id),
  site_survey_id TEXT REFERENCES site_surveys(id),
  sales_executive_id TEXT REFERENCES users(id),
  quote_code TEXT NOT NULL UNIQUE,
  quotation_date TEXT,
  service_title TEXT,
  service_start_date TEXT,
  contract_months INTEGER DEFAULT 12,
  billing_cycle TEXT DEFAULT 'monthly',
  discount_type TEXT DEFAULT 'fixed',
  discount_value DOUBLE PRECISION DEFAULT 0,
  taxable_amount DOUBLE PRECISION DEFAULT 0,
  tax_treatment TEXT DEFAULT 'gst_18',
  monthly_total DOUBLE PRECISION DEFAULT 0,
  contract_total DOUBLE PRECISION DEFAULT 0,
  amount DOUBLE PRECISION NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  valid_until TEXT NOT NULL,
  notes TEXT,
  internal_remarks TEXT,
  manpower_override_reason TEXT,
  customer_response_notes TEXT,
  parent_quote_id TEXT,
  line_items TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'sent',
  created_by TEXT REFERENCES users(id),
  updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS contracts (
  id TEXT PRIMARY KEY,
  client_id TEXT REFERENCES clients(id),
  quotation_id TEXT REFERENCES quotations(id),
  deployment_request_id TEXT REFERENCES deployment_requests(id),
  lead_id TEXT REFERENCES leads(id),
  site_survey_id TEXT REFERENCES site_surveys(id),
  sales_executive_id TEXT REFERENCES users(id),
  contract_code TEXT NOT NULL UNIQUE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  document_path TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY,
  contract_id TEXT REFERENCES contracts(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  supervisor_id TEXT REFERENCES employees(id),
  designation TEXT NOT NULL,
  shift_start TEXT NOT NULL,
  shift_end TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL REFERENCES deployments(id),
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  employee_id TEXT REFERENCES employees(id),
  shift_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  uncovered INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  shift_id TEXT REFERENCES shifts(id),
  type TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  server_validated INTEGER NOT NULL DEFAULT 0,
  validation_status TEXT NOT NULL DEFAULT 'pending',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  accuracy_meters DOUBLE PRECISION,
  qr_verified INTEGER NOT NULL DEFAULT 0,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id TEXT PRIMARY KEY,
  attendance_id TEXT REFERENCES attendance(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  reason TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS leave_types (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  paid INTEGER NOT NULL DEFAULT 1,
  annual_allowance INTEGER NOT NULL DEFAULT 12
);

CREATE TABLE IF NOT EXISTS leave_balances (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  leave_type_id TEXT NOT NULL REFERENCES leave_types(id),
  balance_days DOUBLE PRECISION NOT NULL DEFAULT 0,
  UNIQUE(employee_id, leave_type_id)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  leave_type_id TEXT NOT NULL REFERENCES leave_types(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT REFERENCES users(id),
  review_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS replacement_requests (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  shift_id TEXT REFERENCES shifts(id),
  leave_request_id TEXT REFERENCES leave_requests(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  suggested_employee_id TEXT REFERENCES employees(id),
  assigned_employee_id TEXT REFERENCES employees(id),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS patrol_checkpoints (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  name TEXT NOT NULL,
  sequence_no INTEGER NOT NULL DEFAULT 1,
  qr_token TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS patrol_logs (
  id TEXT PRIMARY KEY,
  checkpoint_id TEXT NOT NULL REFERENCES patrol_checkpoints(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  scanned_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS site_inspections (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  supervisor_id TEXT NOT NULL REFERENCES employees(id),
  findings TEXT NOT NULL,
  uniform_compliant INTEGER NOT NULL DEFAULT 1,
  equipment_compliant INTEGER NOT NULL DEFAULT 1,
  photo_paths TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  incident_code TEXT NOT NULL UNIQUE,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  reporter_user_id TEXT REFERENCES users(id),
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reported',
  is_emergency INTEGER NOT NULL DEFAULT 0,
  assigned_responder TEXT REFERENCES users(id),
  resolution_notes TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'queued',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  site_id TEXT REFERENCES client_sites(id),
  raised_by TEXT REFERENCES users(id),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  client_id TEXT REFERENCES clients(id),
  raised_by TEXT REFERENCES users(id),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  read_at TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL REFERENCES notifications(id),
  channel TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  provider TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  period_month TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  reviewed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS payslips (
  id TEXT PRIMARY KEY,
  payroll_run_id TEXT NOT NULL REFERENCES payroll_runs(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  gross DOUBLE PRECISION NOT NULL,
  deductions DOUBLE PRECISION NOT NULL,
  net DOUBLE PRECISION NOT NULL,
  epf DOUBLE PRECISION NOT NULL DEFAULT 0,
  esi DOUBLE PRECISION NOT NULL DEFAULT 0,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  invoice_code TEXT NOT NULL UNIQUE,
  amount DOUBLE PRECISION NOT NULL,
  gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'issued',
  due_date TEXT NOT NULL,
  period_month TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  amount DOUBLE PRECISION NOT NULL,
  paid_at TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'bank_transfer',
  reference TEXT
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  sku TEXT NOT NULL UNIQUE,
  quantity INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS equipment_assignments (
  id TEXT PRIMARY KEY,
  inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  assigned_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  returned_at TEXT,
  status TEXT NOT NULL DEFAULT 'issued'
);

CREATE TABLE IF NOT EXISTS job_listings (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  title TEXT NOT NULL,
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS job_applications (
  id TEXT PRIMARY KEY,
  job_listing_id TEXT NOT NULL REFERENCES job_listings(id),
  applicant_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS compliance_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  state_code TEXT,
  document_path TEXT,
  expires_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS cms_pages (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  seo_title TEXT,
  seo_description TEXT,
  published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS cms_blocks (
  id TEXT PRIMARY KEY,
  page_id TEXT REFERENCES cms_pages(id),
  key TEXT NOT NULL UNIQUE,
  content TEXT NOT NULL DEFAULT '{}',
  published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  manager_user_id TEXT REFERENCES users(id),
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(organization_id, code)
);

CREATE TABLE IF NOT EXISTS designations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  department_id TEXT REFERENCES departments(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  grade TEXT,
  description TEXT,
  required_qualifications TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(organization_id, code)
);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  scope TEXT NOT NULL DEFAULT 'branch',
  is_system INTEGER NOT NULL DEFAULT 0,
  permissions_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS user_invitations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  invited_by TEXT REFERENCES users(id),
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id),
  user_id TEXT REFERENCES users(id),
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  ip_address TEXT,
  user_agent TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS backup_history (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  backup_type TEXT NOT NULL,
  status TEXT NOT NULL,
  notes TEXT,
  initiated_by TEXT REFERENCES users(id),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS lead_notes (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  author_id TEXT REFERENCES users(id),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS lead_followups (
  id TEXT PRIMARY KEY,
  lead_id TEXT REFERENCES leads(id),
  deployment_request_id TEXT REFERENCES deployment_requests(id),
  assigned_to TEXT REFERENCES users(id),
  followup_type TEXT NOT NULL DEFAULT 'call',
  scheduled_at TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  notes TEXT,
  conversation_notes TEXT,
  outcome TEXT,
  next_action TEXT,
  interaction_at TEXT,
  call_duration_minutes INTEGER,
  status TEXT NOT NULL DEFAULT 'scheduled',
  completed_by TEXT REFERENCES users(id),
  completed_at TEXT,
  updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS service_requests (
  id TEXT PRIMARY KEY,
  request_code TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL REFERENCES clients(id),
  site_id TEXT REFERENCES client_sites(id),
  request_type TEXT NOT NULL,
  description TEXT NOT NULL,
  effective_date TEXT,
  priority TEXT NOT NULL DEFAULT 'medium',
  assigned_to TEXT REFERENCES users(id),
  approval_status TEXT NOT NULL DEFAULT 'pending',
  resolution TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS contract_renewals (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  responsible_user_id TEXT REFERENCES users(id),
  renewal_status TEXT NOT NULL DEFAULT 'upcoming',
  proposed_amount DOUBLE PRECISION,
  notes TEXT,
  next_reminder_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employee_private_details (
  employee_id TEXT PRIMARY KEY REFERENCES employees(id),
  address TEXT,
  city TEXT,
  state TEXT,
  pin_code TEXT,
  emergency_contact_name TEXT,
  emergency_contact_relation TEXT,
  emergency_contact_phone TEXT,
  bank_name TEXT,
  account_number_masked TEXT,
  ifsc_code TEXT,
  uan_number TEXT,
  esic_number TEXT,
  uniform_size TEXT,
  shoe_size TEXT,
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employee_verifications (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  verification_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewer_id TEXT REFERENCES users(id),
  reviewed_at TEXT,
  evidence_notes TEXT,
  rejection_reason TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employee_id_cards (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  card_number TEXT NOT NULL UNIQUE,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  verification_ref TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  revoked_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employee_exit_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  exit_type TEXT NOT NULL,
  exit_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  notice_period_days INTEGER DEFAULT 30,
  clearance_status TEXT NOT NULL DEFAULT 'pending',
  equipment_returned INTEGER NOT NULL DEFAULT 0,
  settlement_ref TEXT,
  status TEXT NOT NULL DEFAULT 'initiated',
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES job_applications(id),
  interviewer_id TEXT REFERENCES users(id),
  scheduled_at TEXT NOT NULL,
  interview_type TEXT NOT NULL DEFAULT 'in_person',
  location TEXT,
  score INTEGER,
  feedback TEXT,
  result TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS deployment_plans (
  id TEXT PRIMARY KEY,
  plan_code TEXT NOT NULL UNIQUE,
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  required_guards INTEGER NOT NULL DEFAULT 1,
  required_supervisors INTEGER NOT NULL DEFAULT 0,
  supervisor_id TEXT REFERENCES employees(id),
  start_date TEXT NOT NULL,
  end_date TEXT,
  status TEXT NOT NULL DEFAULT 'partial_staffing',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS shift_templates (
  id TEXT PRIMARY KEY,
  site_id TEXT REFERENCES client_sites(id),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_overnight INTEGER NOT NULL DEFAULT 0,
  break_minutes INTEGER NOT NULL DEFAULT 30,
  grace_minutes INTEGER NOT NULL DEFAULT 15,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS deployment_change_requests (
  id TEXT PRIMARY KEY,
  deployment_plan_id TEXT REFERENCES deployment_plans(id),
  change_type TEXT NOT NULL,
  description TEXT NOT NULL,
  requested_guards INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS shift_change_requests (
  id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL REFERENCES shifts(id),
  change_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  new_employee_id TEXT REFERENCES employees(id),
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id TEXT PRIMARY KEY,
  attendance_id TEXT REFERENCES attendance(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  shift_date TEXT NOT NULL,
  original_status TEXT,
  proposed_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewer_id TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);


-- Compatibility with the original attendance corrections table.
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS shift_date TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS original_status TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS proposed_status TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS reviewer_id TEXT REFERENCES users(id);
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));

CREATE TABLE IF NOT EXISTS overtime_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  site_id TEXT REFERENCES client_sites(id),
  shift_date TEXT NOT NULL,
  recorded_hours DOUBLE PRECISION DEFAULT 0,
  requested_hours DOUBLE PRECISION NOT NULL,
  approved_hours DOUBLE PRECISION DEFAULT 0,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS attendance_periods (
  id TEXT PRIMARY KEY,
  period_month TEXT NOT NULL UNIQUE,
  branch_id TEXT REFERENCES branches(id),
  status TEXT NOT NULL DEFAULT 'open',
  finalized_by TEXT REFERENCES users(id),
  finalized_at TEXT,
  reopen_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS holidays (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  name TEXT NOT NULL,
  holiday_date TEXT NOT NULL,
  holiday_type TEXT NOT NULL DEFAULT 'national',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS grievances (
  id TEXT PRIMARY KEY,
  grievance_code TEXT NOT NULL UNIQUE,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  assigned_hr_id TEXT REFERENCES users(id),
  investigation_notes TEXT,
  resolution TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS corrective_actions (
  id TEXT PRIMARY KEY,
  action_code TEXT NOT NULL UNIQUE,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  site_id TEXT REFERENCES client_sites(id),
  issue TEXT NOT NULL,
  assigned_to TEXT REFERENCES employees(id),
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date TEXT,
  evidence_notes TEXT,
  resolution_notes TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  verified_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS escalation_rules (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  responsible_role TEXT NOT NULL,
  response_deadline_minutes INTEGER NOT NULL DEFAULT 30,
  escalation_target_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id),
  sender_user_id TEXT REFERENCES users(id),
  message TEXT NOT NULL,
  is_internal INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS salary_structures (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  designation TEXT NOT NULL,
  basic_salary DOUBLE PRECISION NOT NULL,
  hra DOUBLE PRECISION NOT NULL DEFAULT 0,
  conveyance DOUBLE PRECISION NOT NULL DEFAULT 0,
  special_allowance DOUBLE PRECISION NOT NULL DEFAULT 0,
  epf_rate DOUBLE PRECISION NOT NULL DEFAULT 12,
  esi_rate DOUBLE PRECISION NOT NULL DEFAULT 0.75,
  overtime_hourly_rate DOUBLE PRECISION NOT NULL DEFAULT 120,
  effective_from TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS salary_adjustments (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  period_month TEXT NOT NULL,
  adjustment_type TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS salary_payments (
  id TEXT PRIMARY KEY,
  payroll_run_id TEXT NOT NULL REFERENCES payroll_runs(id),
  payslip_id TEXT NOT NULL REFERENCES payslips(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  amount DOUBLE PRECISION NOT NULL,
  payment_date TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'bank_transfer',
  reference TEXT,
  status TEXT NOT NULL DEFAULT 'paid',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  allocated_amount DOUBLE PRECISION NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id TEXT PRIMARY KEY,
  credit_note_number TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  reason TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued',
  issued_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  branch_id TEXT REFERENCES branches(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  expense_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'recorded',
  recorded_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
  movement_type TEXT NOT NULL,
  quantity_delta INTEGER NOT NULL,
  employee_id TEXT REFERENCES employees(id),
  notes TEXT,
  actor_user_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS insurance_policies (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  policy_number TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  policy_type TEXT NOT NULL,
  covered_scope TEXT,
  start_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS cms_items (
  id TEXT PRIMARY KEY,
  section_type TEXT NOT NULL,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  body_json TEXT NOT NULL DEFAULT '{}',
  is_demo INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  version_number INTEGER NOT NULL DEFAULT 1,
  published_at TEXT,
  created_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(section_type, slug)
);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  audience_role TEXT DEFAULT 'all',
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'draft',
  published_at TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS message_templates (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL,
  name TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  task_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  related_module TEXT,
  related_record_id TEXT,
  assigned_to TEXT REFERENCES users(id),
  assigned_by TEXT REFERENCES users(id),
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  completion_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS export_history (
  id TEXT PRIMARY KEY,
  report_name TEXT NOT NULL,
  requested_by TEXT REFERENCES users(id),
  format TEXT NOT NULL DEFAULT 'csv',
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

-- Client Portal Supporting Tables
CREATE TABLE IF NOT EXISTS client_account_memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('client_org_admin', 'client_site_manager')),
  delegated_permissions TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(user_id, client_id)
);

CREATE TABLE IF NOT EXISTS user_site_scopes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(user_id, site_id)
);

CREATE TABLE IF NOT EXISTS client_site_requests (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  requested_by TEXT REFERENCES users(id),
  request_type TEXT NOT NULL DEFAULT 'new_site',
  site_id TEXT REFERENCES client_sites(id),
  site_name TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT,
  state TEXT,
  pincode TEXT,
  site_type TEXT,
  contact_person TEXT,
  contact_phone TEXT,
  required_service TEXT,
  estimated_guards INTEGER DEFAULT 0,
  estimated_supervisors INTEGER DEFAULT 0,
  required_start_date TEXT,
  special_instructions TEXT,
  requested_changes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted',
  admin_notes TEXT,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS client_payment_submissions (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  submitted_by TEXT REFERENCES users(id),
  amount DOUBLE PRECISION NOT NULL,
  payment_date TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'neft',
  utr_reference TEXT NOT NULL,
  receipt_document TEXT,
  notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  verified_by TEXT REFERENCES users(id),
  verified_at TEXT,
  admin_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS client_attendance_disputes (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  attendance_id TEXT REFERENCES attendance(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  shift_date TEXT NOT NULL,
  discrepancy_type TEXT NOT NULL,
  description TEXT NOT NULL,
  evidence_url TEXT,
  reported_by TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'open',
  resolution_notes TEXT,
  resolved_by TEXT REFERENCES users(id),
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS client_inspection_requests (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  requested_by TEXT REFERENCES users(id),
  reason TEXT NOT NULL,
  preferred_date TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted',
  inspection_id TEXT REFERENCES site_inspections(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS client_notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  in_app INTEGER NOT NULL DEFAULT 1,
  email INTEGER NOT NULL DEFAULT 1,
  sms INTEGER NOT NULL DEFAULT 0,
  whatsapp INTEGER NOT NULL DEFAULT 0,
  billing_reminders INTEGER NOT NULL DEFAULT 1,
  service_updates INTEGER NOT NULL DEFAULT 1,
  attendance_summaries INTEGER NOT NULL DEFAULT 1,
  operational_alerts INTEGER NOT NULL DEFAULT 1,
  date_format TEXT NOT NULL DEFAULT 'dd/MM/yyyy',
  theme TEXT NOT NULL DEFAULT 'system',
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS client_workforce_feedback (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  site_id TEXT REFERENCES client_sites(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  deployment_id TEXT REFERENCES deployments(id),
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comments TEXT NOT NULL,
  submitted_by TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'submitted',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_deployments_site ON deployments(site_id);
CREATE INDEX IF NOT EXISTS idx_attendance_employee ON attendance(employee_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_shifts_date ON shifts(shift_date, status);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_incidents_site ON incidents(site_id, status);

-- Dynamic Centralized RBAC & Dashboard Management
CREATE TABLE IF NOT EXISTS user_roles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0,
  assigned_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(user_id, role_code)
);

CREATE TABLE IF NOT EXISTS user_permission_overrides (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL,
  actions_json TEXT NOT NULL DEFAULT '[]',
  scope TEXT NOT NULL DEFAULT 'own',
  effect TEXT NOT NULL DEFAULT 'allow',
  reason TEXT,
  granted_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(user_id, module_key, effect)
);

CREATE TABLE IF NOT EXISTS role_dashboard_configs (
  id TEXT PRIMARY KEY,
  role_code TEXT NOT NULL UNIQUE,
  widgets_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

-- Simple Employee Portal Supporting Tables
CREATE TABLE IF NOT EXISTS employee_profile_change_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_fields_json TEXT NOT NULL DEFAULT '{}',
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employee_tasks (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id TEXT REFERENCES client_sites(id),
  title TEXT NOT NULL,
  instructions TEXT,
  due_time TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  evidence_notes TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS employee_attendance_sync (
  id TEXT PRIMARY KEY,
  client_sync_id TEXT NOT NULL UNIQUE,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  type TEXT NOT NULL,
  offline_recorded_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'needs_review',
  attendance_id TEXT REFERENCES attendance(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

-- Supervisor Portal Tables
CREATE TABLE IF NOT EXISTS supervisor_site_assignments (
  id TEXT PRIMARY KEY,
  supervisor_employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  effective_from TEXT NOT NULL DEFAULT (CURRENT_DATE::text),
  effective_to TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'revoked')),
  assigned_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(supervisor_employee_id, site_id)
);

CREATE TABLE IF NOT EXISTS site_issue_reports (
  id TEXT PRIMARY KEY,
  issue_code TEXT NOT NULL UNIQUE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  supervisor_user_id TEXT NOT NULL REFERENCES users(id),
  issue_type TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  ops_response TEXT,
  reviewed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS workforce_observations (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  supervisor_employee_id TEXT REFERENCES employees(id),
  supervisor_user_id TEXT REFERENCES users(id),
  category TEXT NOT NULL,
  observation_date TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  description TEXT NOT NULL,
  evidence_path TEXT,
  escalated_to_ops INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'recorded',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS attendance_verifications (
  id TEXT PRIMARY KEY,
  attendance_id TEXT NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  supervisor_user_id TEXT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK(decision IN ('verified', 'flagged', 'clarification_requested')),
  remarks TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS attendance_manual_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  shift_id TEXT REFERENCES shifts(id),
  requested_by TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK(type IN ('check_in', 'check_out')),
  reported_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  notes TEXT,
  evidence_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  review_notes TEXT,
  attendance_id TEXT REFERENCES attendance(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS patrol_flag_exceptions (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  shift_id TEXT REFERENCES shifts(id),
  employee_id TEXT REFERENCES employees(id),
  checkpoint_id TEXT REFERENCES patrol_checkpoints(id),
  supervisor_user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  escalated_to_ops INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'flagged',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS inspection_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  checklist_json TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS incident_updates (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  author_user_id TEXT NOT NULL REFERENCES users(id),
  update_type TEXT NOT NULL DEFAULT 'comment',
  notes TEXT NOT NULL,
  evidence_path TEXT,
  is_client_visible INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS emergency_acknowledgements (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  response_notes TEXT,
  acknowledged_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(incident_id, user_id)
);

CREATE TABLE IF NOT EXISTS daily_site_reports (
  id TEXT PRIMARY KEY,
  report_code TEXT NOT NULL UNIQUE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  supervisor_employee_id TEXT REFERENCES employees(id),
  supervisor_user_id TEXT NOT NULL REFERENCES users(id),
  report_date TEXT NOT NULL,
  metrics_json TEXT NOT NULL DEFAULT '{}',
  observations TEXT NOT NULL DEFAULT '',
  problems TEXT NOT NULL DEFAULT '',
  actions_taken TEXT NOT NULL DEFAULT '',
  equipment_issues TEXT NOT NULL DEFAULT '',
  manpower_requirements TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  recommendations TEXT NOT NULL DEFAULT '',
  pending_followup TEXT NOT NULL DEFAULT '',
  photo_paths TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'submitted', 'under_review', 'accepted', 'returned_for_correction')),
  submitted_at TEXT,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  review_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(site_id, supervisor_user_id, report_date)
);

CREATE TABLE IF NOT EXISTS daily_site_report_versions (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES daily_site_reports(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS supervisor_notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  in_app INTEGER NOT NULL DEFAULT 1,
  email INTEGER NOT NULL DEFAULT 1,
  sms INTEGER NOT NULL DEFAULT 0,
  push INTEGER NOT NULL DEFAULT 1,
  daily_report_reminder INTEGER NOT NULL DEFAULT 1,
  date_format TEXT NOT NULL DEFAULT 'dd/MM/yyyy',
  theme TEXT NOT NULL DEFAULT 'light',
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_sup_site_assign ON supervisor_site_assignments(supervisor_employee_id, site_id, status);
CREATE INDEX IF NOT EXISTS idx_daily_reports_site ON daily_site_reports(site_id, report_date);
CREATE INDEX IF NOT EXISTS idx_att_verif_att ON attendance_verifications(attendance_id);
CREATE INDEX IF NOT EXISTS idx_workforce_obs_emp ON workforce_observations(employee_id, site_id);

-- Schema column extensions (idempotent)
ALTER TABLE contracts ALTER COLUMN client_id DROP NOT NULL;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS legal_name TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS tagline TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS registration_number TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS website TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS registered_office TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS state TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS pin_code TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS gstin TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS pan TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS financial_year TEXT DEFAULT '2026-27';
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'INR';
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Asia/Kolkata';
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS invoice_branding TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS letterhead_branding TEXT;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS pin_code TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS manager_user_id TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS operating_region TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE branches ADD COLUMN IF NOT EXISTS archived_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_demo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS organization_id TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS branch_id TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS request_id TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS previous_value TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS new_value TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS reason TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS lead_code TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS industry TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS service_requirement TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS estimated_manpower INTEGER DEFAULT 0;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS location TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS assigned_to TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS next_follow_up TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS lost_reason TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS converted_request_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE lead_followups ADD COLUMN IF NOT EXISTS conversation_notes TEXT;
ALTER TABLE lead_followups ADD COLUMN IF NOT EXISTS next_action TEXT;
ALTER TABLE lead_followups ADD COLUMN IF NOT EXISTS interaction_at TEXT;
ALTER TABLE lead_followups ADD COLUMN IF NOT EXISTS call_duration_minutes INTEGER;
ALTER TABLE lead_followups ADD COLUMN IF NOT EXISTS completed_by TEXT;
ALTER TABLE lead_followups ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS survey_code TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS surveyor_id TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS survey_instructions TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS completed_by TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS entry_exit_observations TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS existing_arrangements TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS risk_observations TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS recommended_guards INTEGER DEFAULT 0;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS recommended_supervisors INTEGER DEFAULT 0;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS equipment_requirements TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS recommendations TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE site_surveys ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS version_number INTEGER NOT NULL DEFAULT 1;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS subtotal DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS discount_amount DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS tax_rate DOUBLE PRECISION DEFAULT 18;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS tax_amount DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS additional_charges DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS payment_terms TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS service_terms TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS approved_at TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS lead_id TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS site_survey_id TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS sales_executive_id TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS quotation_date TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS service_title TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS service_start_date TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS contract_months INTEGER DEFAULT 12;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS billing_cycle TEXT DEFAULT 'monthly';
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT 'fixed';
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS discount_value DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS taxable_amount DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS tax_treatment TEXT DEFAULT 'gst_18';
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS monthly_total DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS contract_total DOUBLE PRECISION DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS internal_remarks TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS manpower_override_reason TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS customer_response_notes TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS parent_quote_id TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS client_code TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS branch_id TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS account_manager_id TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS billing_address TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS payment_terms TEXT DEFAULT 'Net 30';
ALTER TABLE client_contacts ADD COLUMN IF NOT EXISTS contact_type TEXT DEFAULT 'primary';
ALTER TABLE client_contacts ADD COLUMN IF NOT EXISTS billing_responsibility INTEGER DEFAULT 0;
ALTER TABLE client_contacts ADD COLUMN IF NOT EXISTS escalation_responsibility INTEGER DEFAULT 0;
ALTER TABLE client_contacts ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS site_code TEXT;
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS branch_id TEXT;
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS supervisor_id TEXT;
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS required_guards INTEGER DEFAULT 0;
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS required_supervisors INTEGER DEFAULT 0;
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS security_instructions TEXT;
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS emergency_contacts TEXT;
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS version_number INTEGER NOT NULL DEFAULT 1;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS payment_terms TEXT DEFAULT 'Net 30';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS billing_frequency TEXT DEFAULT 'monthly';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS service_obligations TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signed_at TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS approved_at TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS lead_id TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS site_survey_id TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS sales_executive_id TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS company_name TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contact_person TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS billing_address TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS service_location TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS quotation_code TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS quotation_version INTEGER DEFAULT 1;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contract_title TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contract_type TEXT DEFAULT 'Security Services Agreement';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contract_date TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contract_months INTEGER DEFAULT 12;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS service_type TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS billing_cycle TEXT DEFAULT 'monthly';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS notice_period_days INTEGER DEFAULT 30;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS renewal_terms TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS line_items TEXT DEFAULT '[]';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS total_manpower INTEGER DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS guards_count INTEGER DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS supervisors_count INTEGER DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS subtotal DOUBLE PRECISION DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS discount_amount DOUBLE PRECISION DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS taxable_amount DOUBLE PRECISION DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS tax_rate DOUBLE PRECISION DEFAULT 18;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS tax_amount DOUBLE PRECISION DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS monthly_amount DOUBLE PRECISION DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS contract_value DOUBLE PRECISION DEFAULT 0;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS payment_due_days INTEGER DEFAULT 15;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS scope_of_services TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS duty_hours TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS attendance_requirements TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS replacement_policy TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS client_responsibilities TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS agency_responsibilities TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS sla_requirements TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS termination_conditions TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS renewal_conditions TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS additional_terms TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS internal_remarks TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS customer_rep_name TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS customer_rep_designation TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS company_rep_name TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS company_rep_designation TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS supporting_document TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signed_document TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS customer_signed_at TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS company_signed_at TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS approval_remarks TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS approval_history TEXT DEFAULT '[]';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signing_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE deployment_change_requests ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE deployment_change_requests ADD COLUMN IF NOT EXISTS site_id TEXT;
ALTER TABLE deployment_change_requests ADD COLUMN IF NOT EXISTS requested_by TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS date_of_birth TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'en';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS department_id TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS employment_type TEXT DEFAULT 'full_time';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS availability_status TEXT DEFAULT 'available';
ALTER TABLE ticket_messages ADD COLUMN IF NOT EXISTS is_internal INTEGER NOT NULL DEFAULT 0;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS client_visible INTEGER NOT NULL DEFAULT 1;
ALTER TABLE export_history ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE export_history ADD COLUMN IF NOT EXISTS filters_json TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS gstin TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS registered_address TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS legal_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS source_application_id TEXT;
ALTER TABLE employee_documents ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'pending';
ALTER TABLE employee_documents ADD COLUMN IF NOT EXISTS reviewer_id TEXT;
ALTER TABLE employee_documents ADD COLUMN IF NOT EXISTS issue_date TEXT;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS job_code TEXT;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS branch_id TEXT;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS vacancies INTEGER DEFAULT 1;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS qualifications TEXT;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS salary_range TEXT;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS closing_date TEXT;
ALTER TABLE job_listings ADD COLUMN IF NOT EXISTS published INTEGER DEFAULT 1;
ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS applicant_code TEXT;
ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS experience_years DOUBLE PRECISION DEFAULT 0;
ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS qualifications TEXT;
ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'website';
ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS stage TEXT DEFAULT 'applied';
ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS converted_employee_id TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'employee_gps_qr';
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS manual_reason TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS entered_by TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS overtime_minutes INTEGER DEFAULT 0;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS shift_date TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS original_status TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS proposed_status TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS reviewer_id TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS approved_at TEXT;
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS reorder_level INTEGER NOT NULL DEFAULT 10;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS portal_access TEXT NOT NULL DEFAULT 'employee';
ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'own';
ALTER TABLE roles ADD COLUMN IF NOT EXISTS dashboard_config_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE roles ADD COLUMN IF NOT EXISTS employee_modules_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS department_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS designation_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reporting_manager_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS portal_access TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS department_id TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS reporting_manager_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS audio_assist INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS acknowledged_at TEXT;
ALTER TABLE grievances ADD COLUMN IF NOT EXISTS is_sensitive INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS verification_remarks TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS flagged INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS flag_reason TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS verified_by TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS verified_at TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS supervisor_recommendation TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS supervisor_notes TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS supervisor_recommended_by TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS supervisor_recommended_at TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS evidence_path TEXT;
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS supervisor_recommendation TEXT;
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS supervisor_notes TEXT;
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS supervisor_recommended_by TEXT;
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS supervisor_recommended_at TEXT;
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS clarification_request TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS site_id TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS employee_id TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS requested_by TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS effective_date TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS requested_start_time TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS requested_end_time TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS additional_manpower INTEGER DEFAULT 0;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE shift_change_requests ADD COLUMN IF NOT EXISTS review_notes TEXT;
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS shift_date TEXT;
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS shift_start TEXT;
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS shift_end TEXT;
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS required_designation TEXT;
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS original_employee_id TEXT;
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'medium';
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS instructions TEXT;
ALTER TABLE replacement_requests ADD COLUMN IF NOT EXISTS requested_by TEXT;
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS inspection_code TEXT;
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS shift_id TEXT;
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS inspection_date TEXT;
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS inspection_type TEXT DEFAULT 'routine';
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS checklist_json TEXT DEFAULT '[]';
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS overall_result TEXT DEFAULT 'satisfactory';
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'submitted';
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS client_visible INTEGER NOT NULL DEFAULT 1;
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE site_inspections ADD COLUMN IF NOT EXISTS review_notes TEXT;
ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS shift_id TEXT;
ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS assigned_by_user_id TEXT;
ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'medium';
ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS required_evidence INTEGER NOT NULL DEFAULT 0;
ALTER TABLE employee_tasks ADD COLUMN IF NOT EXISTS evidence_path TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS occurrence_at TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS immediate_action TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS employee_id TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS evidence_paths TEXT DEFAULT '[]';
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS acknowledged_by TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS acknowledged_at TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS escalated_to_ops INTEGER NOT NULL DEFAULT 0;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS escalated_at TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS escalated_reason TEXT;

-- Client Portal Prospect & Service Request -> Sales/CRM Integration
ALTER TABLE service_requests ALTER COLUMN client_id DROP NOT NULL;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS lead_id TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS deployment_request_id TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS company_name TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS contact_name TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS service_type TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS industry_type TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS service_location TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS state TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS pincode TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS guards_required INTEGER DEFAULT 0;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS supervisors_required INTEGER DEFAULT 0;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS guards_not_sure INTEGER NOT NULL DEFAULT 0;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS shift_requirements TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS expected_start_date TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS expected_duration_months INTEGER DEFAULT 12;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS supporting_attachments TEXT NOT NULL DEFAULT '[]';
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS customer_status TEXT NOT NULL DEFAULT 'submitted';

ALTER TABLE leads ADD COLUMN IF NOT EXISTS service_request_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS customer_user_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS deployment_request_id TEXT;
CREATE INDEX IF NOT EXISTS idx_service_requests_user_id ON service_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_leads_service_request_id ON leads(service_request_id);
CREATE INDEX IF NOT EXISTS idx_leads_deployment_request_id ON leads(deployment_request_id);

-- Client Portal Deployment Request & Lead Qualification Integration
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS service_type TEXT;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS guards_not_sure INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS supporting_attachments TEXT NOT NULL DEFAULT '[]';
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS lead_id TEXT;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS customer_status TEXT NOT NULL DEFAULT 'submitted';
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS is_promoted INTEGER NOT NULL DEFAULT 1;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS tracking_token_hash TEXT;

ALTER TABLE announcements ADD COLUMN IF NOT EXISTS announcement_type TEXT NOT NULL DEFAULT 'notice';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS target_location TEXT NOT NULL DEFAULT 'all';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS cta_label TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS cta_url TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS starts_at TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS ends_at TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS is_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS updated_at TEXT;
CREATE INDEX IF NOT EXISTS idx_deployment_requests_created_by ON deployment_requests(created_by);
CREATE INDEX IF NOT EXISTS idx_deployment_requests_lead_id ON deployment_requests(lead_id);

-- Non-unique lookup index preserves historical attendance records.
-- Attendance submission concurrency is controlled by API transactions.
CREATE INDEX IF NOT EXISTS idx_attendance_employee_site_type_day
ON attendance (employee_id, site_id, type, substr(recorded_at, 1, 10));


-- Link each new checkout to its originating check-in.
ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS check_in_id TEXT REFERENCES attendance(id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_checkout_checkin
  ON attendance(check_in_id)
  WHERE type = 'check_out' AND check_in_id IS NOT NULL;


-- SentriCore performance indexes
CREATE INDEX IF NOT EXISTS idx_perf_employees_org_created
  ON employees (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_perf_employees_org_branch
  ON employees (organization_id, branch_id);

CREATE INDEX IF NOT EXISTS idx_perf_deployments_employee_status
  ON deployments (employee_id, status);

CREATE INDEX IF NOT EXISTS idx_perf_deployments_contract
  ON deployments (contract_id);

CREATE INDEX IF NOT EXISTS idx_perf_deployments_supervisor_site
  ON deployments (supervisor_id, site_id, status);

CREATE INDEX IF NOT EXISTS idx_perf_attendance_employee_site_time
  ON attendance (employee_id, site_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_perf_attendance_site_time
  ON attendance (site_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_perf_clients_org
  ON clients (organization_id);

CREATE INDEX IF NOT EXISTS idx_perf_client_sites_client_branch
  ON client_sites (client_id, branch_id);

CREATE INDEX IF NOT EXISTS idx_perf_contracts_client_status
  ON contracts (client_id, status);

CREATE INDEX IF NOT EXISTS idx_perf_sessions_user
  ON sessions (user_id);

-- Shared rate limiting across API instances.
CREATE TABLE IF NOT EXISTS api_rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  hits BIGINT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limit_expiry
  ON api_rate_limit_buckets (expires_at);

-- Cover employee attendance count aggregations.
CREATE INDEX IF NOT EXISTS idx_perf_attendance_employee_type
  ON attendance (employee_id, type);

-- Additive CMS ordering and editor tracking
ALTER TABLE cms_items ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cms_items ADD COLUMN IF NOT EXISTS updated_by TEXT;
CREATE INDEX IF NOT EXISTS idx_cms_items_section_status
  ON cms_items (section_type, status, display_order);

-- Range scan for daily check-in aggregates; no uniqueness or data changes.
CREATE INDEX IF NOT EXISTS idx_perf_attendance_checkin_time
  ON attendance (recorded_at, employee_id, site_id) WHERE type = 'check_in';

-- Supervisor dashboard targeted attendance indexes
CREATE INDEX IF NOT EXISTS idx_perf_supervisor_checkin_site_day
ON attendance (site_id, (substr(recorded_at, 1, 10)), employee_id)
WHERE type = 'check_in';

CREATE INDEX IF NOT EXISTS idx_perf_supervisor_checkout_site_employee
ON attendance (site_id, employee_id, recorded_at)
WHERE type = 'check_out';

CREATE TABLE IF NOT EXISTS lead_messages (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  sender_user_id TEXT REFERENCES users(id),
  sender_type TEXT NOT NULL CHECK (sender_type IN ('customer', 'admin')),
  message TEXT NOT NULL,
  idempotency_key TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_messages_idempotency
  ON lead_messages (lead_id, sender_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_lead_messages_lead_created
  ON lead_messages (lead_id, created_at DESC);

ALTER TABLE leads ADD COLUMN IF NOT EXISTS customer_user_id TEXT REFERENCES users(id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS responded_at TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS customer_unread INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS admin_unread INTEGER NOT NULL DEFAULT 0;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key
  ON notifications(dedupe_key) WHERE dedupe_key IS NOT NULL;

-- SentriCore Phase 1: Simplified Client, Manpower, Shift & Attendance Workflow (additive)
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS organization_id TEXT;
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS assignment_source TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS pending_shift_assignment INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS shift_delegated_to_supervisor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS replaced_by_deployment_id TEXT;
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS termination_reason TEXT;
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS updated_at TEXT;

ALTER TABLE shifts ADD COLUMN IF NOT EXISTS shift_group_id TEXT;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS supervisor_id TEXT;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS effective_start_date TEXT;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS effective_end_date TEXT;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS recurring INTEGER NOT NULL DEFAULT 1;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS working_days TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,0]';
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS break_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS instructions TEXT;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS updated_at TEXT;

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS deployment_id TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS supervisor_id TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS duty_date TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS scheduled_start_time TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS scheduled_end_time TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS scheduled_work_minutes INTEGER;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS actual_work_minutes INTEGER;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS short_minutes INTEGER;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS potential_overtime_minutes INTEGER;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS check_out_id TEXT;

CREATE TABLE IF NOT EXISTS operational_idempotency (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  actor_user_id TEXT,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(scope, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_operational_idempotency_lookup
  ON operational_idempotency(scope, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_shifts_employee_date_status
  ON shifts(employee_id, shift_date, status);
CREATE INDEX IF NOT EXISTS idx_shifts_site_date_status
  ON shifts(site_id, shift_date, status);
CREATE INDEX IF NOT EXISTS idx_shifts_group
  ON shifts(shift_group_id);
CREATE INDEX IF NOT EXISTS idx_attendance_duty_date
  ON attendance(employee_id, duty_date, type);

-- SentriCore Phase 2: Automated Attendance, Timesheets, Payroll, Finalization & Cron
ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_demo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE client_sites ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS exit_date TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS wage_eligibility_json TEXT DEFAULT '{}';
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS calculation_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS last_calculated_at TEXT;

ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES branches(id);
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS attendance_period_id TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS attendance_snapshot_json TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS calculation_version TEXT NOT NULL DEFAULT '2.0.0';
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS salary_policy_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS employee_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS gross_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS deductions_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS net_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS generation_source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS cron_run_id TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS approved_by TEXT REFERENCES users(id);
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS approved_at TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS rejected_by TEXT REFERENCES users(id);
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS rejected_at TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS closed_at TEXT;

ALTER TABLE payslips ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE payslips ADD COLUMN IF NOT EXISTS calculation_version TEXT NOT NULL DEFAULT '2.0.0';
ALTER TABLE payslips ADD COLUMN IF NOT EXISTS is_draft INTEGER NOT NULL DEFAULT 1;
ALTER TABLE payslips ADD COLUMN IF NOT EXISTS salary_structure_id TEXT;
ALTER TABLE payslips ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE payslips ADD COLUMN IF NOT EXISTS paid_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE payslips ADD COLUMN IF NOT EXISTS outstanding_amount DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS failure_reason TEXT;
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS reconciled_at TEXT;
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS recorded_by TEXT REFERENCES users(id);

ALTER TABLE salary_adjustments ADD COLUMN IF NOT EXISTS payroll_run_id TEXT REFERENCES payroll_runs(id);
ALTER TABLE salary_adjustments ADD COLUMN IF NOT EXISTS applied_at TEXT;
ALTER TABLE salary_adjustments ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';

ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id);
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS employee_id TEXT REFERENCES employees(id);
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS other_earnings DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS overtime_eligible INTEGER NOT NULL DEFAULT 1;
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS calculation_method TEXT NOT NULL DEFAULT 'hourly_prorated_monthly';
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS wage_floor DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS pt_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS tds_rate DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS effective_to TEXT;
ALTER TABLE salary_structures ADD COLUMN IF NOT EXISTS policy_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';

ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id);
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS readiness_snapshot_json TEXT;
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS locked_by_cron_run_id TEXT;
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS finalized_snapshot_json TEXT;
ALTER TABLE attendance_periods DROP CONSTRAINT IF EXISTS attendance_periods_period_month_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_periods_scoped_unique
  ON attendance_periods (COALESCE(organization_id, ''), COALESCE(branch_id, ''), data_scope, period_month);

CREATE TABLE IF NOT EXISTS daily_timesheets (
  id TEXT PRIMARY KEY,
  unique_business_key TEXT NOT NULL UNIQUE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  client_id TEXT REFERENCES clients(id),
  site_id TEXT REFERENCES client_sites(id),
  deployment_id TEXT REFERENCES deployments(id),
  supervisor_id TEXT REFERENCES employees(id),
  shift_id TEXT REFERENCES shifts(id),
  duty_date TEXT NOT NULL,
  scheduled_start_at TEXT,
  scheduled_end_at TEXT,
  scheduled_duration_minutes INTEGER NOT NULL DEFAULT 0,
  scheduled_break_minutes INTEGER NOT NULL DEFAULT 0,
  scheduled_payable_minutes INTEGER NOT NULL DEFAULT 0,
  actual_check_in_at TEXT,
  actual_check_out_at TEXT,
  actual_elapsed_minutes INTEGER NOT NULL DEFAULT 0,
  applicable_break_minutes INTEGER NOT NULL DEFAULT 0,
  actual_working_minutes INTEGER NOT NULL DEFAULT 0,
  regular_payable_minutes INTEGER NOT NULL DEFAULT 0,
  short_minutes INTEGER NOT NULL DEFAULT 0,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  early_departure_minutes INTEGER NOT NULL DEFAULT 0,
  potential_overtime_minutes INTEGER NOT NULL DEFAULT 0,
  approved_overtime_minutes INTEGER NOT NULL DEFAULT 0,
  paid_leave_minutes INTEGER NOT NULL DEFAULT 0,
  unpaid_leave_minutes INTEGER NOT NULL DEFAULT 0,
  attendance_status TEXT NOT NULL DEFAULT 'scheduled',
  verification_status TEXT NOT NULL DEFAULT 'pending',
  payroll_eligible INTEGER NOT NULL DEFAULT 0,
  exception_code TEXT,
  exception_details TEXT,
  data_scope TEXT NOT NULL DEFAULT 'production',
  is_finalized INTEGER NOT NULL DEFAULT 0,
  calculation_version INTEGER NOT NULL DEFAULT 1,
  last_calculated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS monthly_attendance_summaries (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  period_month TEXT NOT NULL,
  data_scope TEXT NOT NULL DEFAULT 'production',
  total_calendar_days INTEGER NOT NULL DEFAULT 30,
  scheduled_working_days INTEGER NOT NULL DEFAULT 0,
  scheduled_shifts INTEGER NOT NULL DEFAULT 0,
  completed_shifts INTEGER NOT NULL DEFAULT 0,
  verified_present_days INTEGER NOT NULL DEFAULT 0,
  absent_days INTEGER NOT NULL DEFAULT 0,
  partial_attendance_days INTEGER NOT NULL DEFAULT 0,
  weekly_off_days INTEGER NOT NULL DEFAULT 0,
  holiday_days INTEGER NOT NULL DEFAULT 0,
  paid_leave_days INTEGER NOT NULL DEFAULT 0,
  unpaid_leave_days INTEGER NOT NULL DEFAULT 0,
  scheduled_payable_minutes INTEGER NOT NULL DEFAULT 0,
  actual_working_minutes INTEGER NOT NULL DEFAULT 0,
  verified_regular_payable_minutes INTEGER NOT NULL DEFAULT 0,
  short_minutes INTEGER NOT NULL DEFAULT 0,
  approved_overtime_minutes INTEGER NOT NULL DEFAULT 0,
  paid_non_working_minutes INTEGER NOT NULL DEFAULT 0,
  unresolved_exceptions INTEGER NOT NULL DEFAULT 0,
  pending_verifications INTEGER NOT NULL DEFAULT 0,
  pending_corrections INTEGER NOT NULL DEFAULT 0,
  pending_overtime_approvals INTEGER NOT NULL DEFAULT 0,
  readiness_status TEXT NOT NULL DEFAULT 'blocked',
  provisional_json TEXT NOT NULL DEFAULT '{}',
  is_finalized INTEGER NOT NULL DEFAULT 0,
  calculation_version INTEGER NOT NULL DEFAULT 1,
  last_calculated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(organization_id, employee_id, period_month, data_scope)
);

CREATE TABLE IF NOT EXISTS payroll_policies (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  policy_version INTEGER NOT NULL DEFAULT 1,
  calculation_method TEXT NOT NULL DEFAULT 'hourly_prorated_monthly',
  standard_monthly_hours DOUBLE PRECISION,
  overtime_multiplier DOUBLE PRECISION,
  minimum_wage_floor DOUBLE PRECISION NOT NULL DEFAULT 0,
  epf_enabled INTEGER NOT NULL DEFAULT 1,
  epf_employee_rate DOUBLE PRECISION NOT NULL DEFAULT 12,
  epf_employer_rate DOUBLE PRECISION NOT NULL DEFAULT 12,
  epf_wage_ceiling DOUBLE PRECISION NOT NULL DEFAULT 15000,
  esi_enabled INTEGER NOT NULL DEFAULT 1,
  esi_employee_rate DOUBLE PRECISION NOT NULL DEFAULT 0.75,
  esi_employer_rate DOUBLE PRECISION NOT NULL DEFAULT 3.25,
  esi_wage_ceiling DOUBLE PRECISION NOT NULL DEFAULT 21000,
  pt_enabled INTEGER NOT NULL DEFAULT 0,
  pt_rules_json TEXT NOT NULL DEFAULT '[]',
  tds_enabled INTEGER NOT NULL DEFAULT 0,
  rounding_mode TEXT NOT NULL DEFAULT 'nearest_rupee',
  overnight_attribution TEXT NOT NULL DEFAULT 'scheduled_duty_date',
  paid_weekly_off_policy INTEGER NOT NULL DEFAULT 1,
  paid_holiday_policy INTEGER NOT NULL DEFAULT 1,
  maker_checker_required INTEGER NOT NULL DEFAULT 1,
  grace_window_minutes INTEGER NOT NULL DEFAULT 120,
  is_validated INTEGER NOT NULL DEFAULT 0,
  validated_by TEXT REFERENCES users(id),
  validated_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(organization_id, policy_version)
);

CREATE TABLE IF NOT EXISTS automation_settings (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id),
  automation_enabled INTEGER NOT NULL DEFAULT 0,
  morning_enabled INTEGER NOT NULL DEFAULT 1,
  morning_time TEXT NOT NULL DEFAULT '09:30',
  night_enabled INTEGER NOT NULL DEFAULT 1,
  night_time TEXT NOT NULL DEFAULT '23:30',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  payroll_cycle TEXT NOT NULL DEFAULT 'monthly',
  month_end_preview_days_before INTEGER NOT NULL DEFAULT 1,
  verification_cutoff_hours INTEGER NOT NULL DEFAULT 24,
  offline_grace_minutes INTEGER NOT NULL DEFAULT 120,
  auto_finalization_enabled INTEGER NOT NULL DEFAULT 0,
  auto_payroll_enabled INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 3,
  retry_delay_seconds INTEGER NOT NULL DEFAULT 60,
  failure_recipients_json TEXT NOT NULL DEFAULT '["super_admin","finance_manager","hr_manager"]',
  execution_timeout_seconds INTEGER NOT NULL DEFAULT 25,
  catch_up_limit_days INTEGER NOT NULL DEFAULT 7,
  branch_scope_id TEXT REFERENCES branches(id),
  process_production_scope INTEGER NOT NULL DEFAULT 1,
  process_test_scope INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS cron_job_runs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  scheduled_for TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  execution_source TEXT NOT NULL DEFAULT 'manual',
  organization_id TEXT REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  data_scope TEXT NOT NULL DEFAULT 'production',
  period_month TEXT NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'running',
  records_processed INTEGER NOT NULL DEFAULT 0,
  records_skipped INTEGER NOT NULL DEFAULT 0,
  records_failed INTEGER NOT NULL DEFAULT 0,
  checkpoint_json TEXT NOT NULL DEFAULT '{}',
  summary_json TEXT NOT NULL DEFAULT '{}',
  error_code TEXT,
  error_details TEXT,
  correlation_id TEXT NOT NULL,
  retry_eligible INTEGER NOT NULL DEFAULT 0,
  triggered_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS cron_locks (
  lock_key TEXT PRIMARY KEY,
  owner_run_id TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_outbox (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  data_scope TEXT NOT NULL DEFAULT 'production',
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  meta_json TEXT NOT NULL DEFAULT '{}',
  dedupe_key TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  sent_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payroll_runs_canonical_active
  ON payroll_runs (organization_id, COALESCE(branch_id, ''), data_scope, period_month)
  WHERE status != 'rejected';
CREATE UNIQUE INDEX IF NOT EXISTS idx_payslips_run_employee
  ON payslips (payroll_run_id, employee_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_salary_payments_idempotency
  ON salary_payments (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_daily_timesheets_org_date
  ON daily_timesheets (organization_id, data_scope, duty_date, employee_id);
CREATE INDEX IF NOT EXISTS idx_daily_timesheets_emp_month
  ON daily_timesheets (employee_id, (substr(duty_date, 1, 7)), payroll_eligible);
CREATE INDEX IF NOT EXISTS idx_daily_timesheets_site_date
  ON daily_timesheets (site_id, duty_date, verification_status);
CREATE INDEX IF NOT EXISTS idx_monthly_summaries_scope_month
  ON monthly_attendance_summaries (organization_id, data_scope, period_month, readiness_status);
CREATE INDEX IF NOT EXISTS idx_employees_scope_status
  ON employees (organization_id, data_scope, status);
CREATE INDEX IF NOT EXISTS idx_clients_scope_status
  ON clients (organization_id, data_scope, status);
CREATE INDEX IF NOT EXISTS idx_cron_job_runs_lookup
  ON cron_job_runs (organization_id, job_type, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_pending
  ON notification_outbox (status, next_retry_at) WHERE status IN ('pending', 'failed');

-- SentriCore Phase 2 Cron Corrections: 09:30 AM IST, dirty queue, slots & fencing locks
ALTER TABLE cron_locks ADD COLUMN IF NOT EXISTS lock_token TEXT NOT NULL DEFAULT '';
ALTER TABLE cron_locks ADD COLUMN IF NOT EXISTS resource_scope TEXT;

CREATE TABLE IF NOT EXISTS cron_scheduled_slots (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  data_scope TEXT NOT NULL DEFAULT 'production',
  local_date TEXT NOT NULL,
  slot_type TEXT NOT NULL CHECK (slot_type IN ('morning', 'night')),
  scheduled_time TEXT NOT NULL,
  cron_run_id TEXT,
  status TEXT NOT NULL DEFAULT 'triggered',
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(organization_id, data_scope, local_date, slot_type)
);

ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS failure_kind TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS next_retry_at TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS parent_run_id TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS continuation_cursor TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS lock_token TEXT;

CREATE INDEX IF NOT EXISTS idx_cron_job_runs_retry
  ON cron_job_runs (organization_id, status, next_retry_at)
  WHERE status IN ('retrying', 'timed_out') AND retry_eligible = 1;

CREATE TABLE IF NOT EXISTS timesheet_recalc_queue (
  id TEXT PRIMARY KEY,
  dedupe_key TEXT NOT NULL UNIQUE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  data_scope TEXT NOT NULL DEFAULT 'production',
  employee_id TEXT REFERENCES employees(id),
  shift_id TEXT REFERENCES shifts(id),
  duty_date TEXT NOT NULL,
  period_month TEXT NOT NULL,
  source_event TEXT NOT NULL,
  source_entity_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  last_error TEXT,
  enqueued_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  processed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_recalc_queue_pending
  ON timesheet_recalc_queue (organization_id, data_scope, status, duty_date);
CREATE INDEX IF NOT EXISTS idx_recalc_queue_period
  ON timesheet_recalc_queue (organization_id, data_scope, period_month, status);

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE daily_timesheets ADD COLUMN IF NOT EXISTS source_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS proposed_check_in_at TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS proposed_check_out_at TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS shift_id TEXT REFERENCES shifts(id);
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS evidence_notes TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS applied_to_attendance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS supplementary_adjustment_id TEXT;

-- SentriCore Final Stabilization: Manual Attendance Context, Overtime Shift Scope & Indexes
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS duty_date TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS deployment_id TEXT REFERENCES deployments(id);
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS check_in_at TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS check_out_at TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS check_in_id TEXT REFERENCES attendance(id);
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS evidence_notes TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS updated_at TEXT;

DO $$
DECLARE
  con_name TEXT;
BEGIN
  SELECT c.conname INTO con_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  WHERE t.relname = 'attendance_manual_requests'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%type%'
    AND pg_get_constraintdef(c.oid) NOT ILIKE '%both%'
  LIMIT 1;
  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE attendance_manual_requests DROP CONSTRAINT %I', con_name);
    ALTER TABLE attendance_manual_requests
      ADD CONSTRAINT attendance_manual_requests_type_check
      CHECK (type IN ('check_in', 'check_out', 'both'));
  END IF;
END $$;

ALTER TABLE overtime_requests ADD COLUMN IF NOT EXISTS shift_id TEXT REFERENCES shifts(id);

CREATE INDEX IF NOT EXISTS idx_attendance_emp_shift_type
  ON attendance (employee_id, shift_id, type);
CREATE INDEX IF NOT EXISTS idx_attendance_emp_site_duty_date
  ON attendance (employee_id, site_id, duty_date, type);
CREATE INDEX IF NOT EXISTS idx_manual_requests_scope_status
  ON attendance_manual_requests (data_scope, status, duty_date);
CREATE INDEX IF NOT EXISTS idx_recalc_queue_branch_pending
  ON timesheet_recalc_queue (organization_id, COALESCE(branch_id, ''), data_scope, status, duty_date);

-- Persistent Sequential Display IDs (G-#, S-#, C-#)
CREATE TABLE IF NOT EXISTS display_id_sequences (
  sequence_key TEXT PRIMARY KEY,
  prefix TEXT NOT NULL UNIQUE,
  last_value BIGINT NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_client_code
  ON clients (client_code)
  WHERE client_code IS NOT NULL AND BTRIM(client_code) <> '';

INSERT INTO display_id_sequences (sequence_key, prefix, last_value)
VALUES
  (
    'guard',
    'G',
    COALESCE(
      (SELECT MAX(substring(employee_code FROM '^G-([0-9]{1,12})$')::bigint)
       FROM employees
       WHERE employee_code ~ '^G-[0-9]{1,12}$'),
      0
    )
  ),
  (
    'supervisor',
    'S',
    COALESCE(
      (SELECT MAX(substring(employee_code FROM '^S-([0-9]{1,12})$')::bigint)
       FROM employees
       WHERE employee_code ~ '^S-[0-9]{1,12}$'),
      0
    )
  ),
  (
    'client',
    'C',
    COALESCE(
      (SELECT MAX(substring(client_code FROM '^C-([0-9]{1,12})$')::bigint)
       FROM clients
       WHERE client_code ~ '^C-[0-9]{1,12}$'),
      0
    )
  )
ON CONFLICT (sequence_key) DO UPDATE
SET last_value = GREATEST(display_id_sequences.last_value, EXCLUDED.last_value),
    updated_at = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

CREATE OR REPLACE FUNCTION allocate_display_code(p_sequence_key TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_prefix TEXT;
  v_next BIGINT;
  v_candidate TEXT;
  v_exists BOOLEAN;
BEGIN
  v_prefix := CASE p_sequence_key
    WHEN 'guard' THEN 'G'
    WHEN 'supervisor' THEN 'S'
    WHEN 'client' THEN 'C'
    ELSE NULL
  END;

  IF v_prefix IS NULL THEN
    RAISE EXCEPTION 'Unknown display ID sequence key: %', p_sequence_key;
  END IF;

  INSERT INTO display_id_sequences (sequence_key, prefix, last_value)
  VALUES (p_sequence_key, v_prefix, 0)
  ON CONFLICT (sequence_key) DO NOTHING;

  SELECT last_value INTO v_next
  FROM display_id_sequences
  WHERE sequence_key = p_sequence_key
  FOR UPDATE;

  IF p_sequence_key IN ('guard', 'supervisor') THEN
    SELECT GREATEST(
      v_next,
      COALESCE(
        (SELECT MAX(substring(employee_code FROM ('^' || v_prefix || '-([0-9]{1,12})$'))::bigint)
         FROM employees
         WHERE employee_code ~ ('^' || v_prefix || '-[0-9]{1,12}$')),
        0
      )
    ) INTO v_next;
  ELSE
    SELECT GREATEST(
      v_next,
      COALESCE(
        (SELECT MAX(substring(client_code FROM '^C-([0-9]{1,12})$')::bigint)
         FROM clients
         WHERE client_code ~ '^C-[0-9]{1,12}$'),
        0
      )
    ) INTO v_next;
  END IF;

  LOOP
    v_next := v_next + 1;
    v_candidate := v_prefix || '-' || v_next::text;

    IF p_sequence_key IN ('guard', 'supervisor') THEN
      SELECT EXISTS(
        SELECT 1 FROM employees WHERE employee_code = v_candidate
      ) INTO v_exists;
    ELSE
      SELECT EXISTS(
        SELECT 1 FROM clients WHERE client_code = v_candidate
      ) INTO v_exists;
    END IF;

    EXIT WHEN NOT v_exists;
  END LOOP;

  UPDATE display_id_sequences
  SET last_value = v_next,
      updated_at = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  WHERE sequence_key = p_sequence_key;

  RETURN v_candidate;
END;
$$;

CREATE OR REPLACE FUNCTION trg_assign_employee_display_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_seq_key TEXT;
BEGIN
  IF NEW.employee_code IS NULL OR BTRIM(NEW.employee_code) = '' THEN
    v_seq_key := CASE
      WHEN UPPER(COALESCE(NEW.designation, '')) LIKE '%SUPERVISOR%' THEN 'supervisor'
      ELSE 'guard'
    END;
    NEW.employee_code := allocate_display_code(v_seq_key);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_assign_display_code ON employees;
CREATE TRIGGER trg_employees_assign_display_code
BEFORE INSERT ON employees
FOR EACH ROW
EXECUTE FUNCTION trg_assign_employee_display_code();

CREATE OR REPLACE FUNCTION trg_assign_client_display_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.client_code IS NULL OR BTRIM(NEW.client_code) = '' THEN
    NEW.client_code := allocate_display_code('client');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clients_assign_display_code ON clients;
CREATE TRIGGER trg_clients_assign_display_code
BEFORE INSERT ON clients
FOR EACH ROW
EXECUTE FUNCTION trg_assign_client_display_code();
