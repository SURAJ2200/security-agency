-- Backward-compatible RajForce customer enquiry conversation support
ALTER TABLE leads ADD COLUMN IF NOT EXISTS customer_user_id UUID REFERENCES users(id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS customer_unread INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS admin_unread INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS lead_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  sender_user_id UUID REFERENCES users(id),
  sender_type TEXT NOT NULL CHECK (sender_type IN ('customer', 'admin')),
  message TEXT NOT NULL,
  idempotency_key TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_messages_idempotency
  ON lead_messages (lead_id, sender_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_lead_messages_lead_created
  ON lead_messages (lead_id, created_at DESC);

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key
  ON notifications(dedupe_key) WHERE dedupe_key IS NOT NULL;
