-- CMS enhancements: ordering and editor attribution.
-- Additive and safe to apply on existing Supabase databases.

ALTER TABLE public.cms_items
  ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.cms_items
  ADD COLUMN IF NOT EXISTS updated_by TEXT;

CREATE INDEX IF NOT EXISTS idx_cms_items_section_status
  ON public.cms_items (section_type, status, display_order);
