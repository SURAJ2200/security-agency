-- Additive, backward-compatible CMS enhancements for Phase 2
-- Safe to run multiple times; does not modify or delete existing records.

ALTER TABLE cms_items ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cms_items ADD COLUMN IF NOT EXISTS updated_by TEXT;

CREATE INDEX IF NOT EXISTS idx_cms_items_section_status
  ON cms_items (section_type, status, display_order);
