-- SentriCore Phase 2 Cron Corrections & Reliability Verification Migration
-- Additive migration: default 09:30 AM IST morning cron, durable dirty-record queue,
-- dynamic scheduled slot uniqueness, fencing-token locks, retry tracking, and correction evidence.

-- 1. Correct default morning cron timing to 09:30 AM IST (preserve customized schedules)
ALTER TABLE automation_settings ALTER COLUMN morning_time SET DEFAULT '09:30';
UPDATE automation_settings
   SET morning_time = '09:30'
 WHERE morning_time = '06:30'
   AND updated_by IS NULL;

-- 2. Fencing token & scope metadata for atomic PostgreSQL distributed locks
ALTER TABLE cron_locks ADD COLUMN IF NOT EXISTS lock_token TEXT NOT NULL DEFAULT '';
ALTER TABLE cron_locks ADD COLUMN IF NOT EXISTS resource_scope TEXT;

-- 3. Durable scheduled-slot uniqueness (exactly 1 morning & 1 night job per org, scope, local_date)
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

-- 4. Automatic bounded retries & continuation checkpoints on cron_job_runs
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS failure_kind TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS next_retry_at TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS parent_run_id TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS continuation_cursor TEXT;
ALTER TABLE cron_job_runs ADD COLUMN IF NOT EXISTS lock_token TEXT;

CREATE INDEX IF NOT EXISTS idx_cron_job_runs_retry
  ON cron_job_runs (organization_id, status, next_retry_at)
  WHERE status IN ('retrying', 'timed_out') AND retry_eligible = 1;

-- 5. Durable event-driven dirty-record queue for permanent pending/late calculation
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

-- 6. Correction timestamps & supplementary adjustment linkage + version tracking
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS updated_at TEXT;
ALTER TABLE daily_timesheets ADD COLUMN IF NOT EXISTS source_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS proposed_check_in_at TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS proposed_check_out_at TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS shift_id TEXT REFERENCES shifts(id);
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS evidence_notes TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS applied_to_attendance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS supplementary_adjustment_id TEXT;
