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

