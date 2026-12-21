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

