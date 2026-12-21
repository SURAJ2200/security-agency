-- SentriCore Final Stabilization: Manual Attendance Context, Overtime Shift Scope & Indexes
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS duty_date TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS deployment_id TEXT REFERENCES deployments(id);
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'production';
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS check_in_at TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS check_out_at TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS check_in_id TEXT REFERENCES attendance(id);
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS evidence_notes TEXT;
ALTER TABLE attendance_manual_requests ADD COLUMN IF NOT EXISTS updated_at TEXT;

DO $$
DECLARE
  con_name TEXT;
BEGIN
  SELECT c.conname INTO con_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  WHERE t.relname = 'attendance_manual_requests'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%type%'
    AND pg_get_constraintdef(c.oid) NOT ILIKE '%both%'
  LIMIT 1;
  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE attendance_manual_requests DROP CONSTRAINT %I', con_name);
    ALTER TABLE attendance_manual_requests
      ADD CONSTRAINT attendance_manual_requests_type_check
      CHECK (type IN ('check_in', 'check_out', 'both'));
  END IF;
END $$;

ALTER TABLE overtime_requests ADD COLUMN IF NOT EXISTS shift_id TEXT REFERENCES shifts(id);

CREATE INDEX IF NOT EXISTS idx_attendance_emp_shift_type
  ON attendance (employee_id, shift_id, type);
CREATE INDEX IF NOT EXISTS idx_attendance_emp_site_duty_date
  ON attendance (employee_id, site_id, duty_date, type);
CREATE INDEX IF NOT EXISTS idx_manual_requests_scope_status
  ON attendance_manual_requests (data_scope, status, duty_date);
CREATE INDEX IF NOT EXISTS idx_recalc_queue_branch_pending
  ON timesheet_recalc_queue (organization_id, COALESCE(branch_id, ''), data_scope, status, duty_date);

