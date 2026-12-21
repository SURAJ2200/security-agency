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

