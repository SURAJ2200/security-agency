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

