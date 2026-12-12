-- Optional Supabase seed notes:
-- Primary demo seed runs automatically via apps/api SQLite on first boot.
-- Use the Hono API demo accounts for local end-to-end testing.
--
-- When using Supabase Auth in production, create users through Auth Admin API
-- then insert matching public.profiles rows. Do not commit production secrets.

insert into public.cms_blocks (id, key, content, published)
values (
  'blk_home_hero',
  'home.hero',
  '{"demo":true,"headline":"Your Safety. Our Responsibility. Powered by Technology.","support":"Demonstration CMS content"}'::jsonb,
  true
)
on conflict (key) do nothing;
