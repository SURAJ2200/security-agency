-- Attendance, HR & Replacements

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'employee_gps_qr',
  ADD COLUMN IF NOT EXISTS manual_reason TEXT,
  ADD COLUMN IF NOT EXISTS entered_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS overtime_minutes INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID REFERENCES attendance(id),
  employee_id UUID NOT NULL REFERENCES employees(id),
  shift_date DATE NOT NULL,
  original_status TEXT,
  proposed_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewer_id UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS overtime_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id),
  site_id UUID REFERENCES client_sites(id),
  shift_date DATE NOT NULL,
  recorded_hours NUMERIC(5,2) DEFAULT 0,
  requested_hours NUMERIC(5,2) NOT NULL,
  approved_hours NUMERIC(5,2) DEFAULT 0,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS attendance_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_month TEXT NOT NULL UNIQUE,
  branch_id UUID REFERENCES branches(id),
  status TEXT NOT NULL DEFAULT 'open',
  finalized_by UUID REFERENCES auth.users(id),
  finalized_at TIMESTAMPTZ,
  reopen_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  branch_id UUID REFERENCES branches(id),
  name TEXT NOT NULL,
  holiday_date DATE NOT NULL,
  holiday_type TEXT NOT NULL DEFAULT 'national',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS grievances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_code TEXT NOT NULL UNIQUE,
  employee_id UUID NOT NULL REFERENCES employees(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  assigned_hr_id UUID REFERENCES auth.users(id),
  investigation_notes TEXT,
  resolution TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE grievances ENABLE ROW LEVEL SECURITY;
CREATE POLICY hr_only_grievances ON grievances
  FOR ALL USING (auth.jwt() ->> 'role' IN ('super_admin', 'hr_manager'));
