-- SentriCore Performance & Stabilization Indexes (BUG-013 / Section 6)
CREATE INDEX IF NOT EXISTS idx_shifts_deployment_date_status
  ON shifts(deployment_id, shift_date, status);
CREATE INDEX IF NOT EXISTS idx_shifts_supervisor_date_status
  ON shifts(supervisor_id, shift_date, status);
CREATE INDEX IF NOT EXISTS idx_shifts_date_employee_start
  ON shifts(shift_date, employee_id, start_time);

CREATE INDEX IF NOT EXISTS idx_attendance_duty_date_scope_status
  ON attendance(duty_date, data_scope, validation_status, type);
CREATE INDEX IF NOT EXISTS idx_attendance_site_duty_date_type
  ON attendance(site_id, duty_date, type);
CREATE INDEX IF NOT EXISTS idx_attendance_shift_id_type
  ON attendance(shift_id, type);
CREATE INDEX IF NOT EXISTS idx_attendance_supervisor_duty_date
  ON attendance(supervisor_id, duty_date, validation_status);

CREATE INDEX IF NOT EXISTS idx_deployments_site_status_dates
  ON deployments(site_id, status, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_deployments_org_scope_status
  ON deployments(organization_id, data_scope, status);

CREATE INDEX IF NOT EXISTS idx_daily_timesheets_scope_date_status
  ON daily_timesheets(organization_id, data_scope, duty_date, verification_status);

CREATE INDEX IF NOT EXISTS idx_payroll_runs_scope_month_status
  ON payroll_runs(organization_id, data_scope, period_month, status);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created
  ON audit_logs(organization_id, created_at DESC);
