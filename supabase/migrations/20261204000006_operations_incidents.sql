-- Field Operations & Incidents

CREATE TABLE IF NOT EXISTS corrective_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_code TEXT NOT NULL UNIQUE,
  source_type TEXT NOT NULL,
  source_id UUID NOT NULL,
  site_id UUID REFERENCES client_sites(id),
  issue TEXT NOT NULL,
  assigned_to UUID REFERENCES employees(id),
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date DATE,
  evidence_notes TEXT,
  resolution_notes TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  verified_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS escalation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  responsible_role TEXT NOT NULL,
  response_deadline_minutes INTEGER NOT NULL DEFAULT 30,
  escalation_target_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_user_id UUID REFERENCES auth.users(id),
  message TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
