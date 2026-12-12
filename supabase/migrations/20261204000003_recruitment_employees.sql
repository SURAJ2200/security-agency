-- Recruitment & Employee Management

CREATE TABLE IF NOT EXISTS employee_private_details (
  employee_id UUID PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
  address TEXT,
  city TEXT,
  state TEXT,
  pin_code TEXT,
  emergency_contact_name TEXT,
  emergency_contact_relation TEXT,
  emergency_contact_phone TEXT,
  bank_name TEXT,
  account_number_masked TEXT,
  ifsc_code TEXT,
  uan_number TEXT,
  esic_number TEXT,
  uniform_size TEXT,
  shoe_size TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  verification_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewer_id UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  evidence_notes TEXT,
  rejection_reason TEXT,
  expires_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_id_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  card_number TEXT NOT NULL UNIQUE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at DATE NOT NULL,
  verification_ref TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  revoked_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_exit_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  exit_type TEXT NOT NULL,
  exit_date DATE NOT NULL,
  reason TEXT NOT NULL,
  notice_period_days INTEGER DEFAULT 30,
  clearance_status TEXT NOT NULL DEFAULT 'pending',
  equipment_returned BOOLEAN NOT NULL DEFAULT false,
  settlement_ref TEXT,
  status TEXT NOT NULL DEFAULT 'initiated',
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS interviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  interviewer_id UUID REFERENCES auth.users(id),
  scheduled_at TIMESTAMPTZ NOT NULL,
  interview_type TEXT NOT NULL DEFAULT 'in_person',
  location TEXT,
  score INTEGER,
  feedback TEXT,
  result TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE employee_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_id_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_exit_requests ENABLE ROW LEVEL SECURITY;

-- Clients must never read employee_private_details
CREATE POLICY hr_admin_only_private_details ON employee_private_details
  FOR ALL USING (auth.jwt() ->> 'role' IN ('super_admin', 'hr_manager'));
