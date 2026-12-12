-- SentriCore Supervisor Portal Database Migration & PostgreSQL RLS Policies
-- Backward-compatible migration adding site assignments, workforce observations,
-- attendance verification/manual requests, inspections checklists, incident updates,
-- emergency acknowledgements, and daily site operational reports.

CREATE TABLE IF NOT EXISTS supervisor_site_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supervisor_employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
  assigned_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (supervisor_employee_id, site_id)
);

CREATE TABLE IF NOT EXISTS site_issue_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_code TEXT NOT NULL UNIQUE,
  site_id UUID NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  supervisor_user_id UUID NOT NULL REFERENCES auth.users(id),
  issue_type TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  ops_response TEXT,
  reviewed_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workforce_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  supervisor_employee_id UUID REFERENCES employees(id),
  supervisor_user_id UUID REFERENCES auth.users(id),
  category TEXT NOT NULL,
  observation_date DATE NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  description TEXT NOT NULL,
  evidence_path TEXT,
  escalated_to_ops BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'recorded',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS attendance_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES client_sites(id),
  supervisor_user_id UUID NOT NULL REFERENCES auth.users(id),
  decision TEXT NOT NULL CHECK (decision IN ('verified', 'flagged', 'clarification_requested')),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS attendance_manual_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES client_sites(id),
  shift_id UUID REFERENCES shifts(id),
  requested_by UUID NOT NULL REFERENCES auth.users(id),
  type TEXT NOT NULL CHECK (type IN ('check_in', 'check_out')),
  reported_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL,
  notes TEXT,
  evidence_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  attendance_id UUID REFERENCES attendance(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS patrol_flag_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES client_sites(id),
  shift_id UUID REFERENCES shifts(id),
  employee_id UUID REFERENCES employees(id),
  checkpoint_id UUID REFERENCES patrol_checkpoints(id),
  supervisor_user_id UUID NOT NULL REFERENCES auth.users(id),
  reason TEXT NOT NULL,
  escalated_to_ops BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'flagged',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inspection_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS incident_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES auth.users(id),
  update_type TEXT NOT NULL DEFAULT 'comment',
  notes TEXT NOT NULL,
  evidence_path TEXT,
  is_client_visible BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emergency_acknowledgements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  response_notes TEXT,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (incident_id, user_id)
);

CREATE TABLE IF NOT EXISTS daily_site_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT NOT NULL UNIQUE,
  site_id UUID NOT NULL REFERENCES client_sites(id) ON DELETE CASCADE,
  supervisor_employee_id UUID REFERENCES employees(id),
  supervisor_user_id UUID NOT NULL REFERENCES auth.users(id),
  report_date DATE NOT NULL,
  metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  observations TEXT NOT NULL DEFAULT '',
  problems TEXT NOT NULL DEFAULT '',
  actions_taken TEXT NOT NULL DEFAULT '',
  equipment_issues TEXT NOT NULL DEFAULT '',
  manpower_requirements TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  recommendations TEXT NOT NULL DEFAULT '',
  pending_followup TEXT NOT NULL DEFAULT '',
  photo_paths JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'under_review', 'accepted', 'returned_for_correction')),
  submitted_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (site_id, supervisor_user_id, report_date)
);

CREATE TABLE IF NOT EXISTS daily_site_report_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES daily_site_reports(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL,
  actor_user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supervisor_notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  in_app BOOLEAN NOT NULL DEFAULT true,
  email BOOLEAN NOT NULL DEFAULT true,
  sms BOOLEAN NOT NULL DEFAULT false,
  push BOOLEAN NOT NULL DEFAULT true,
  daily_report_reminder BOOLEAN NOT NULL DEFAULT true,
  date_format TEXT NOT NULL DEFAULT 'dd/MM/yyyy',
  theme TEXT NOT NULL DEFAULT 'light',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row Level Security and enforce strict site scope for supervisors
ALTER TABLE supervisor_site_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_issue_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE workforce_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_manual_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE patrol_flag_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_acknowledgements ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_site_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_site_report_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE supervisor_notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.supervisor_authorized_site_ids(uid UUID)
RETURNS TABLE(site_id UUID)
LANGUAGE sql
STABLE
AS $$
  SELECT DISTINCT ssa.site_id
  FROM supervisor_site_assignments ssa
  JOIN employees e ON e.id = ssa.supervisor_employee_id
  WHERE e.user_id = uid
    AND ssa.status = 'active'
    AND ssa.effective_from <= CURRENT_DATE
    AND (ssa.effective_to IS NULL OR ssa.effective_to >= CURRENT_DATE);
$$;

CREATE POLICY supervisor_read_own_assignments ON supervisor_site_assignments
  FOR SELECT USING (
    supervisor_employee_id IN (SELECT id FROM employees WHERE user_id = auth.uid())
  );

CREATE POLICY supervisor_scoped_site_issues ON site_issue_reports
  FOR ALL USING (site_id IN (SELECT site_id FROM public.supervisor_authorized_site_ids(auth.uid())));

CREATE POLICY supervisor_scoped_observations ON workforce_observations
  FOR ALL USING (site_id IN (SELECT site_id FROM public.supervisor_authorized_site_ids(auth.uid())));

CREATE POLICY supervisor_scoped_att_verif ON attendance_verifications
  FOR ALL USING (site_id IN (SELECT site_id FROM public.supervisor_authorized_site_ids(auth.uid())));

CREATE POLICY supervisor_scoped_manual_att ON attendance_manual_requests
  FOR ALL USING (site_id IN (SELECT site_id FROM public.supervisor_authorized_site_ids(auth.uid())));

CREATE POLICY supervisor_scoped_daily_reports ON daily_site_reports
  FOR ALL USING (
    supervisor_user_id = auth.uid()
    AND site_id IN (SELECT site_id FROM public.supervisor_authorized_site_ids(auth.uid()))
  );

CREATE POLICY supervisor_own_notif_prefs ON supervisor_notification_preferences
  FOR ALL USING (user_id = auth.uid());
