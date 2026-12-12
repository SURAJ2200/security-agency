-- SentriCore production schema for Supabase/PostgreSQL
-- Local demo runtime uses SQLite in apps/api; apply this for cloud Supabase.

create extension if not exists "pgcrypto";

create table if not exists public.organizations (
  id text primary key,
  name text not null,
  type text not null default 'agency',
  created_at timestamptz not null default now()
);

create table if not exists public.branches (
  id text primary key,
  organization_id text not null references public.organizations(id),
  name text not null,
  city text not null,
  state text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text not null,
  phone text,
  role text not null,
  organization_id text references public.organizations(id),
  branch_id text references public.branches(id),
  client_id text,
  employee_id text,
  locale text not null default 'en',
  mfa_enabled boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.clients (
  id text primary key,
  organization_id text not null references public.organizations(id),
  name text not null,
  industry text,
  gstin text,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.client_sites (
  id text primary key,
  client_id text not null references public.clients(id),
  name text not null,
  address text not null,
  city text not null,
  state text not null,
  pincode text,
  latitude double precision,
  longitude double precision,
  geofence_radius_m integer not null default 150,
  qr_token text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.employees (
  id text primary key,
  organization_id text not null references public.organizations(id),
  branch_id text references public.branches(id),
  user_id uuid references public.profiles(id),
  employee_code text not null unique,
  full_name text not null,
  designation text not null,
  gender text,
  phone text,
  status text not null default 'active',
  photo_url text,
  training_status text not null default 'pending',
  verification_status text not null default 'pending',
  hire_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.cms_blocks (
  id text primary key,
  page_id text,
  key text not null unique,
  content jsonb not null default '{}'::jsonb,
  published boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.deployment_requests (
  id text primary key,
  request_code text not null unique,
  client_id text references public.clients(id),
  status text not null default 'submitted',
  industry_type text not null,
  organization_name text not null,
  contact_name text not null,
  contact_email text not null,
  contact_phone text not null,
  location_address text not null,
  city text not null,
  state text not null,
  pincode text not null,
  guards_required integer not null default 0,
  supervisors_required integer not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.deployments (
  id text primary key,
  client_id text not null references public.clients(id),
  site_id text not null references public.client_sites(id),
  employee_id text not null references public.employees(id),
  supervisor_id text references public.employees(id),
  designation text not null,
  shift_start text not null,
  shift_end text not null,
  start_date date not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.attendance (
  id text primary key,
  employee_id text not null references public.employees(id),
  site_id text not null references public.client_sites(id),
  type text not null,
  recorded_at timestamptz not null,
  validation_status text not null default 'pending',
  latitude double precision,
  longitude double precision,
  accuracy_meters double precision,
  qr_verified boolean not null default false,
  late_minutes integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id text primary key,
  user_id uuid not null references public.profiles(id),
  title text not null,
  body text not null,
  category text not null,
  read_at timestamptz,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  actor_user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_org on public.profiles(organization_id);
create index if not exists idx_deployments_site on public.deployments(site_id);
create index if not exists idx_attendance_employee on public.attendance(employee_id, recorded_at);

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.client_sites enable row level security;
alter table public.employees enable row level security;
alter table public.deployments enable row level security;
alter table public.attendance enable row level security;
alter table public.notifications enable row level security;
alter table public.cms_blocks enable row level security;

create or replace function public.current_profile()
returns public.profiles
language sql
stable
as $$
  select * from public.profiles where id = auth.uid();
$$;

create policy profiles_self on public.profiles
  for select using (id = auth.uid() or (select role from public.current_profile()) in (
    'super_admin','branch_admin','operations_manager','hr_manager'
  ));

create policy clients_isolation on public.clients
  for select using (
    (select role from public.current_profile()) like 'client_%'
      and id = (select client_id from public.current_profile())
    or (select role from public.current_profile()) in (
      'super_admin','branch_admin','operations_manager','sales_manager','finance_manager'
    )
  );

create policy sites_isolation on public.client_sites
  for select using (
    client_id = (select client_id from public.current_profile())
    or (select role from public.current_profile()) in (
      'super_admin','operations_manager','field_supervisor','sales_manager'
    )
  );

create policy employees_isolation on public.employees
  for select using (
    user_id = auth.uid()
    or organization_id = (select organization_id from public.current_profile())
  );

create policy deployments_isolation on public.deployments
  for select using (
    client_id = (select client_id from public.current_profile())
    or employee_id = (select employee_id from public.current_profile())
    or (select role from public.current_profile()) in (
      'super_admin','operations_manager','field_supervisor'
    )
  );

create policy attendance_isolation on public.attendance
  for select using (
    employee_id = (select employee_id from public.current_profile())
    or exists (
      select 1 from public.client_sites s
      where s.id = attendance.site_id
        and s.client_id = (select client_id from public.current_profile())
    )
    or (select role from public.current_profile()) in (
      'super_admin','operations_manager','field_supervisor','hr_manager'
    )
  );

create policy notifications_self on public.notifications
  for select using (user_id = auth.uid());

create policy cms_public_read on public.cms_blocks
  for select using (published = true);

create policy cms_admin_write on public.cms_blocks
  for all using (
    (select role from public.current_profile()) in ('super_admin','branch_admin')
  );
