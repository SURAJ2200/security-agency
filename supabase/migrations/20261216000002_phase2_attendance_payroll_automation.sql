-- SentriCore Phase 2: Complete Automated Attendance, Timesheet, Payroll, Finalization & Salary Payment Workflow
-- Additive, non-destructive, backward-compatible migration.
-- Preserves all historical finalized attendance_periods, payroll_runs, payslips, salary_payments & genuine records.

-- ============================================================================
-- 1. Production vs. Test Data Isolation (data_scope + is_demo)
-- ============================================================================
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

-- Explicit classification of confirmed seeded synthetic E2E master records (never touches genuine production rows)
UPDATE clients SET is_demo = 1, data_scope = 'test'
 WHERE id ~ '^cli_e2e_[0-9]+$' OR client_code ~ '^E2E-CLI-[0-9]+$';

UPDATE client_sites SET data_scope = 'test'
 WHERE id ~ '^site_e2e_[0-9]+$' OR site_code ~ '^E2E-SITE-[0-9]+$'
    OR client_id IN (SELECT id FROM clients WHERE data_scope = 'test');

UPDATE contracts SET data_scope = 'test'
 WHERE id ~ '^ctr_e2e_[0-9]+$' OR contract_code ~ '^E2E-CTR-[0-9]+$'
    OR client_id IN (SELECT id FROM clients WHERE data_scope = 'test');

UPDATE employees SET data_scope = 'test'
 WHERE id ~ '^emp_e2e_(guard|sup)_[0-9]+$'
    OR employee_code ~ '^E2E-(G|SUP)-[0-9]+$'
    OR user_id IN (SELECT id FROM users WHERE is_demo = 1);

-- ============================================================================
-- 2. Scoped Attendance Periods (migrate global unique period_month safely)
-- ============================================================================
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id);
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS readiness_snapshot_json TEXT;
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS locked_by_cron_run_id TEXT;
ALTER TABLE attendance_periods ADD COLUMN IF NOT EXISTS finalized_snapshot_json TEXT;

UPDATE attendance_periods ap
   SET organization_id = COALESCE(
     ap.organization_id,
     (SELECT b.organization_id FROM branches b WHERE b.id = ap.branch_id LIMIT 1),
     (SELECT o.id FROM organizations o ORDER BY o.created_at ASC LIMIT 1)
   )
 WHERE ap.organization_id IS NULL;

ALTER TABLE attendance_periods DROP CONSTRAINT IF EXISTS attendance_periods_period_month_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_periods_scoped_unique
  ON attendance_periods (COALESCE(organization_id, ''), COALESCE(branch_id, ''), data_scope, period_month);

-- ============================================================================
-- 3. Automatic Shift-Wise Daily Timesheets & Monthly Summaries
-- ============================================================================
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

-- ============================================================================
-- 4. Payroll Policy Configuration, Automation Settings, Cron Runs & Locks
-- ============================================================================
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

-- ============================================================================
-- 5. Uniqueness Constraints & High-Volume Operational Indexes
-- ============================================================================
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
