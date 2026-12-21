-- Client Portal Prospect & Service Request -> Sales/CRM Integration
ALTER TABLE service_requests ALTER COLUMN client_id DROP NOT NULL;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS lead_id TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS deployment_request_id TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS company_name TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS contact_name TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS service_type TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS industry_type TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS service_location TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS state TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS pincode TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS guards_required INTEGER DEFAULT 0;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS supervisors_required INTEGER DEFAULT 0;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS guards_not_sure INTEGER NOT NULL DEFAULT 0;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS shift_requirements TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS expected_start_date TEXT;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS expected_duration_months INTEGER DEFAULT 12;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS supporting_attachments TEXT NOT NULL DEFAULT '[]';
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS customer_status TEXT NOT NULL DEFAULT 'submitted';

ALTER TABLE leads ADD COLUMN IF NOT EXISTS service_request_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS customer_user_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS deployment_request_id TEXT;
CREATE INDEX IF NOT EXISTS idx_service_requests_user_id ON service_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_leads_service_request_id ON leads(service_request_id);
CREATE INDEX IF NOT EXISTS idx_leads_deployment_request_id ON leads(deployment_request_id);

-- Client Portal Deployment Request & Lead Qualification Integration
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS service_type TEXT;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS guards_not_sure INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS supporting_attachments TEXT NOT NULL DEFAULT '[]';
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS lead_id TEXT;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS customer_status TEXT NOT NULL DEFAULT 'submitted';
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS is_promoted INTEGER NOT NULL DEFAULT 1;
ALTER TABLE deployment_requests ADD COLUMN IF NOT EXISTS tracking_token_hash TEXT;

ALTER TABLE announcements ADD COLUMN IF NOT EXISTS announcement_type TEXT NOT NULL DEFAULT 'notice';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS target_location TEXT NOT NULL DEFAULT 'all';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS cta_label TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS cta_url TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS starts_at TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS ends_at TEXT;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS is_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS updated_at TEXT;
CREATE INDEX IF NOT EXISTS idx_deployment_requests_created_by ON deployment_requests(created_by);
CREATE INDEX IF NOT EXISTS idx_deployment_requests_lead_id ON deployment_requests(lead_id);

