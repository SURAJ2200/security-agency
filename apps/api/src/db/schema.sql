PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'agency',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  industry TEXT,
  gstin TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  latitude REAL,
  longitude REAL,
  geofence_radius_m INTEGER NOT NULL DEFAULT 150,
  qr_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employee_documents (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  doc_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  is_sensitive INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  discount_value REAL DEFAULT 0,
  taxable_amount REAL DEFAULT 0,
  tax_treatment TEXT DEFAULT 'gst_18',
  monthly_total REAL DEFAULT 0,
  contract_total REAL DEFAULT 0,
  amount REAL NOT NULL,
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  document_path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  latitude REAL,
  longitude REAL,
  accuracy_meters REAL,
  qr_verified INTEGER NOT NULL DEFAULT 0,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id TEXT PRIMARY KEY,
  attendance_id TEXT REFERENCES attendance(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  reason TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  balance_days REAL NOT NULL DEFAULT 0,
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  client_id TEXT REFERENCES clients(id),
  raised_by TEXT REFERENCES users(id),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  read_at TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL REFERENCES notifications(id),
  channel TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  provider TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  period_month TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  total_amount REAL NOT NULL DEFAULT 0,
  reviewed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payslips (
  id TEXT PRIMARY KEY,
  payroll_run_id TEXT NOT NULL REFERENCES payroll_runs(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  gross REAL NOT NULL,
  deductions REAL NOT NULL,
  net REAL NOT NULL,
  epf REAL NOT NULL DEFAULT 0,
  esi REAL NOT NULL DEFAULT 0,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id),
  invoice_code TEXT NOT NULL UNIQUE,
  amount REAL NOT NULL,
  gst_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'issued',
  due_date TEXT NOT NULL,
  period_month TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  amount REAL NOT NULL,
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
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS job_applications (
  id TEXT PRIMARY KEY,
  job_listing_id TEXT NOT NULL REFERENCES job_listings(id),
  applicant_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cms_pages (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  seo_title TEXT,
  seo_description TEXT,
  published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cms_blocks (
  id TEXT PRIMARY KEY,
  page_id TEXT REFERENCES cms_pages(id),
  key TEXT NOT NULL UNIQUE,
  content TEXT NOT NULL DEFAULT '{}',
  published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS backup_history (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  backup_type TEXT NOT NULL,
  status TEXT NOT NULL,
  notes TEXT,
  initiated_by TEXT REFERENCES users(id),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lead_notes (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  author_id TEXT REFERENCES users(id),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contract_renewals (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  responsible_user_id TEXT REFERENCES users(id),
  renewal_status TEXT NOT NULL DEFAULT 'upcoming',
  proposed_amount REAL,
  notes TEXT,
  next_reminder_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deployment_change_requests (
  id TEXT PRIMARY KEY,
  deployment_plan_id TEXT REFERENCES deployment_plans(id),
  change_type TEXT NOT NULL,
  description TEXT NOT NULL,
  requested_guards INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shift_change_requests (
  id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL REFERENCES shifts(id),
  change_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  new_employee_id TEXT REFERENCES employees(id),
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS overtime_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  site_id TEXT REFERENCES client_sites(id),
  shift_date TEXT NOT NULL,
  recorded_hours REAL DEFAULT 0,
  requested_hours REAL NOT NULL,
  approved_hours REAL DEFAULT 0,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attendance_periods (
  id TEXT PRIMARY KEY,
  period_month TEXT NOT NULL UNIQUE,
  branch_id TEXT REFERENCES branches(id),
  status TEXT NOT NULL DEFAULT 'open',
  finalized_by TEXT REFERENCES users(id),
  finalized_at TEXT,
  reopen_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS holidays (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT REFERENCES branches(id),
  name TEXT NOT NULL,
  holiday_date TEXT NOT NULL,
  holiday_type TEXT NOT NULL DEFAULT 'national',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS escalation_rules (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  responsible_role TEXT NOT NULL,
  response_deadline_minutes INTEGER NOT NULL DEFAULT 30,
  escalation_target_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id),
  sender_user_id TEXT REFERENCES users(id),
  message TEXT NOT NULL,
  is_internal INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS salary_structures (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  designation TEXT NOT NULL,
  basic_salary REAL NOT NULL,
  hra REAL NOT NULL DEFAULT 0,
  conveyance REAL NOT NULL DEFAULT 0,
  special_allowance REAL NOT NULL DEFAULT 0,
  epf_rate REAL NOT NULL DEFAULT 12,
  esi_rate REAL NOT NULL DEFAULT 0.75,
  overtime_hourly_rate REAL NOT NULL DEFAULT 120,
  effective_from TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS salary_adjustments (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  period_month TEXT NOT NULL,
  adjustment_type TEXT NOT NULL,
  amount REAL NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS salary_payments (
  id TEXT PRIMARY KEY,
  payroll_run_id TEXT NOT NULL REFERENCES payroll_runs(id),
  payslip_id TEXT NOT NULL REFERENCES payslips(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  amount REAL NOT NULL,
  payment_date TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'bank_transfer',
  reference TEXT,
  status TEXT NOT NULL DEFAULT 'paid',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  allocated_amount REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id TEXT PRIMARY KEY,
  credit_note_number TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  reason TEXT NOT NULL,
  amount REAL NOT NULL,
  tax_amount REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued',
  issued_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  branch_id TEXT REFERENCES branches(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  expense_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'recorded',
  recorded_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
  movement_type TEXT NOT NULL,
  quantity_delta INTEGER NOT NULL,
  employee_id TEXT REFERENCES employees(id),
  notes TEXT,
  actor_user_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS message_templates (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL,
  name TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS export_history (
  id TEXT PRIMARY KEY,
  report_name TEXT NOT NULL,
  requested_by TEXT REFERENCES users(id),
  format TEXT NOT NULL DEFAULT 'csv',
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Client Portal Supporting Tables (Stages 1–8)
CREATE TABLE IF NOT EXISTS client_account_memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('client_org_admin', 'client_site_manager')),
  delegated_permissions TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, client_id)
);

CREATE TABLE IF NOT EXISTS user_site_scopes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS client_payment_submissions (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  submitted_by TEXT REFERENCES users(id),
  amount REAL NOT NULL,
  payment_date TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'neft',
  utr_reference TEXT NOT NULL,
  receipt_document TEXT,
  notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  verified_by TEXT REFERENCES users(id),
  verified_at TEXT,
  admin_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS client_inspection_requests (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  requested_by TEXT REFERENCES users(id),
  reason TEXT NOT NULL,
  preferred_date TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted',
  inspection_id TEXT REFERENCES site_inspections(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, module_key, effect)
);

CREATE TABLE IF NOT EXISTS role_dashboard_configs (
  id TEXT PRIMARY KEY,
  role_code TEXT NOT NULL UNIQUE,
  widgets_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Supervisor Portal Tables
CREATE TABLE IF NOT EXISTS supervisor_site_assignments (
  id TEXT PRIMARY KEY,
  supervisor_employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  effective_from TEXT NOT NULL DEFAULT (date('now')),
  effective_to TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'revoked')),
  assigned_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attendance_verifications (
  id TEXT PRIMARY KEY,
  attendance_id TEXT NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
  site_id TEXT NOT NULL REFERENCES client_sites(id),
  supervisor_user_id TEXT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK(decision IN ('verified', 'flagged', 'clarification_requested')),
  remarks TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inspection_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  checklist_json TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS incident_updates (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  author_user_id TEXT NOT NULL REFERENCES users(id),
  update_type TEXT NOT NULL DEFAULT 'comment',
  notes TEXT NOT NULL,
  evidence_path TEXT,
  is_client_visible INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS emergency_acknowledgements (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  response_notes TEXT,
  acknowledged_at TEXT NOT NULL DEFAULT (datetime('now')),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(site_id, supervisor_user_id, report_date)
);

CREATE TABLE IF NOT EXISTS daily_site_report_versions (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES daily_site_reports(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sup_site_assign ON supervisor_site_assignments(supervisor_employee_id, site_id, status);
CREATE INDEX IF NOT EXISTS idx_daily_reports_site ON daily_site_reports(site_id, report_date);
CREATE INDEX IF NOT EXISTS idx_att_verif_att ON attendance_verifications(attendance_id);
CREATE INDEX IF NOT EXISTS idx_workforce_obs_emp ON workforce_observations(employee_id, site_id);
