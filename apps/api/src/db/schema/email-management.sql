-- Centralized Email Management, Provider Configuration, Templates, OTP/Verification,
-- Outbox/Delivery Logs, Universal Invitation Enhancements, and Site Updates

ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS client_id TEXT REFERENCES clients(id);
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS employee_id TEXT REFERENCES employees(id);
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS invited_by_name TEXT;
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS organization_name TEXT;
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS accepted_user_id TEXT REFERENCES users(id);
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS revoked_at TEXT;
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS revoked_by TEXT REFERENCES users(id);
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS revocation_reason TEXT;
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS resent_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS last_sent_at TEXT;
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS meta_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE user_invitations ADD COLUMN IF NOT EXISTS updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));

CREATE INDEX IF NOT EXISTS idx_user_invitations_org_email_status
  ON user_invitations(organization_id, LOWER(email), status);

CREATE TABLE IF NOT EXISTS email_provider_settings (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id),
  provider TEXT NOT NULL DEFAULT 'resend',
  from_email TEXT,
  from_name TEXT,
  reply_to_email TEXT,
  app_base_url TEXT,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  domain_verification_status TEXT NOT NULL DEFAULT 'unconfigured',
  last_success_at TEXT,
  last_failure_at TEXT,
  last_failure_reason TEXT,
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS email_branding_settings (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id),
  company_name TEXT NOT NULL DEFAULT 'RajCommando Security Services',
  logo_url TEXT,
  primary_color TEXT NOT NULL DEFAULT '#7f1d1d',
  accent_color TEXT NOT NULL DEFAULT '#0f172a',
  support_email TEXT,
  footer_text TEXT,
  copyright_text TEXT,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS email_templates (
  id TEXT PRIMARY KEY,
  scope_key TEXT NOT NULL,
  organization_id TEXT REFERENCES organizations(id),
  template_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  subject_template TEXT NOT NULL,
  html_template TEXT NOT NULL,
  text_template TEXT NOT NULL,
  allowed_variables_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(scope_key, template_key)
);

CREATE TABLE IF NOT EXISTS email_template_versions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES email_templates(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  subject_template TEXT NOT NULL,
  html_template TEXT NOT NULL,
  text_template TEXT NOT NULL,
  change_note TEXT,
  changed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_email_template_versions_tpl
  ON email_template_versions(template_id, version DESC);

CREATE TABLE IF NOT EXISTS email_otps (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id),
  user_id TEXT REFERENCES users(id),
  email TEXT NOT NULL,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  ip_address TEXT,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  locked_at TEXT,
  last_sent_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_email_otps_lookup
  ON email_otps(LOWER(email), purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS email_verifications (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_email_verifications_user
  ON email_verifications(user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id),
  user_id TEXT REFERENCES users(id),
  category TEXT NOT NULL,
  template_key TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT,
  subject TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  provider TEXT NOT NULL DEFAULT 'resend',
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_retry_at TEXT,
  last_error TEXT,
  sent_at TEXT,
  delivered_at TEXT,
  failed_at TEXT,
  retry_payload_json TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_org_created
  ON email_outbox(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_outbox_status_cat
  ON email_outbox(status, category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_outbox_provider_msg
  ON email_outbox(provider_message_id);

CREATE TABLE IF NOT EXISTS email_delivery_events (
  id TEXT PRIMARY KEY,
  outbox_id TEXT REFERENCES email_outbox(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_message_id TEXT,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_email_delivery_events_outbox
  ON email_delivery_events(outbox_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS site_updates (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  title TEXT NOT NULL,
  summary TEXT,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'feature',
  priority TEXT NOT NULL DEFAULT 'normal',
  audience_mode TEXT NOT NULL DEFAULT 'all',
  target_roles_json TEXT NOT NULL DEFAULT '[]',
  send_email INTEGER NOT NULL DEFAULT 0,
  email_sent_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  published_at TEXT,
  published_by TEXT REFERENCES users(id),
  archived_at TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_site_updates_org_status
  ON site_updates(organization_id, status, published_at DESC);

CREATE TABLE IF NOT EXISTS site_update_reads (
  id TEXT PRIMARY KEY,
  site_update_id TEXT NOT NULL REFERENCES site_updates(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TEXT,
  acknowledged_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE(site_update_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_site_update_reads_user
  ON site_update_reads(user_id, read_at);
