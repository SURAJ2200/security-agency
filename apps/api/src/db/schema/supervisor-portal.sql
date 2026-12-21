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

