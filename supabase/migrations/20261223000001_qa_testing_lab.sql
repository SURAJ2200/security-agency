-- Local-only QA Testing Lab tables for repeatable isolated test runs & artifact rollback
CREATE TABLE IF NOT EXISTS qa_runs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  branch_id TEXT,
  client_id TEXT,
  site_id TEXT,
  contract_id TEXT,
  title TEXT NOT NULL DEFAULT 'QA Test Run',
  status TEXT NOT NULL DEFAULT 'created',
  period_from TEXT NOT NULL,
  period_to TEXT NOT NULL,
  period_month TEXT NOT NULL,
  shift_filter TEXT NOT NULL DEFAULT 'all',
  virtual_clock_at TEXT NOT NULL,
  employee_ids_json TEXT NOT NULL DEFAULT '[]',
  steps_json TEXT NOT NULL DEFAULT '[]',
  summary_json TEXT NOT NULL DEFAULT '{}',
  report_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT REFERENCES users(id),
  reset_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS qa_run_scenarios (
  id TEXT PRIMARY KEY,
  qa_run_id TEXT NOT NULL REFERENCES qa_runs(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  shift_id TEXT NOT NULL,
  duty_date TEXT NOT NULL,
  scenario_type TEXT NOT NULL DEFAULT 'normal',
  config_json TEXT NOT NULL DEFAULT '{}',
  expected_json TEXT NOT NULL DEFAULT '{}',
  actual_json TEXT NOT NULL DEFAULT '{}',
  evaluation_status TEXT NOT NULL DEFAULT 'not_tested',
  evaluation_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (qa_run_id, employee_id, shift_id, duty_date)
);

CREATE TABLE IF NOT EXISTS qa_run_artifacts (
  id TEXT PRIMARY KEY,
  qa_run_id TEXT NOT NULL REFERENCES qa_runs(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  before_json TEXT,
  seq_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS qa_saved_scenarios (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  description TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS qa_execution_locks (
  lock_key TEXT PRIMARY KEY,
  qa_run_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_qa_runs_org_created
  ON qa_runs (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_qa_run_scenarios_run_emp_date
  ON qa_run_scenarios (qa_run_id, employee_id, duty_date);

CREATE INDEX IF NOT EXISTS idx_qa_run_artifacts_run_seq
  ON qa_run_artifacts (qa_run_id, seq_order DESC);

CREATE INDEX IF NOT EXISTS idx_qa_run_artifacts_table_record
  ON qa_run_artifacts (table_name, record_id);
