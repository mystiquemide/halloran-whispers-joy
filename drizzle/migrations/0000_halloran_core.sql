create extension if not exists pgcrypto with schema extensions;

create type public.app_role as enum ('owner');
create type public.request_status as enum ('draft','reading','read','read_failed','requested','approved','declined','cancelled');
create type public.read_confidence as enum ('high','low');
create type public.parts_status as enum ('on_van','order_needed');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(auth.uid(), 'owner')
$$;

create table public.owner_emails (
  email text primary key
);

create table public.settings (
  id int primary key default 1 check (id = 1),
  business_name text not null,
  base_postcode text not null,
  base_lat double precision,
  base_lng double precision,
  coverage_km numeric not null default 12,
  whatsapp_number text,
  phone text,
  diagnostic_price numeric not null default 45,
  supplier_lead_days int not null default 2,
  north_cutoff_time time not null default '15:00',
  owner_first_name text not null default 'Sam'
);

create table public.working_hours (
  weekday int primary key check (weekday between 0 and 6),
  start_time time,
  end_time time,
  is_working boolean not null default false
);

create table public.blocked_windows (
  id uuid primary key default gen_random_uuid(),
  weekday int not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  label text not null
);

create table public.north_areas (
  postcode_district text primary key
);

create table public.prices (
  id uuid primary key default gen_random_uuid(),
  appliance text not null unique,
  from_price numeric not null
);

create table public.van_stock (
  id uuid primary key default gen_random_uuid(),
  part_name text not null,
  part_number text,
  fits_appliance text not null,
  fits_brand text,
  qty int not null default 0
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  public_token text not null unique default encode(extensions.gen_random_bytes(32), 'hex'),
  status public.request_status not null default 'draft',
  customer_name text,
  mobile text,
  email text,
  postcode text,
  lat double precision,
  lng double precision,
  access_notes text,
  appliance_hint text,
  typed_description text,
  voice_path text,
  video_path text,
  plate_path text,
  requested_start timestamptz,
  requested_end timestamptz,
  declined_reason text,
  read_runs int not null default 0,
  postcode_unverified boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.job_reads (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  transcript text,
  appliance text,
  brand text,
  model_number text,
  plate_readable boolean,
  fault text,
  error_code text,
  evidence jsonb,
  parts jsonb,
  job_minutes int,
  confidence public.read_confidence,
  corrections jsonb not null default '[]'::jsonb,
  raw jsonb,
  model_used text,
  created_at timestamptz not null default now()
);
create index on public.job_reads(request_id);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  job_minutes int not null,
  parts_status public.parts_status not null default 'on_van',
  part_eta date,
  confirmed_at timestamptz,
  email_reminder_sent_at timestamptz,
  whatsapp_reminder_sent_at timestamptz,
  late_notice_minutes int
);

-- Grants: owners (authenticated + RLS) and service role only. No anon access.
do $$
declare t text;
begin
  foreach t in array array['owner_emails','settings','working_hours','blocked_windows','north_areas','prices','van_stock','requests','job_reads','bookings']
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "Owners manage %s" on public.%I for all to authenticated using (public.is_owner()) with check (public.is_owner())', t, t);
  end loop;
end $$;
revoke all on public.user_roles from anon;

create policy "Users read own roles" on public.user_roles for select to authenticated using (user_id = auth.uid());
create policy "Owners read all roles" on public.user_roles for select to authenticated using (public.is_owner());

-- Owner role on signup when email is listed
create or replace function public.handle_new_user_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.owner_emails where lower(email) = lower(new.email)) then
    insert into public.user_roles (user_id, role) values (new.id, 'owner') on conflict do nothing;
  end if;
  return new;
end $$;

create trigger on_auth_user_created_role
after insert on auth.users
for each row execute function public.handle_new_user_role();

-- Seed Sam's real configuration
insert into public.settings (business_name, base_postcode, base_lat, base_lng, coverage_km, diagnostic_price, supplier_lead_days, north_cutoff_time, owner_first_name)
values ('Halloran Appliance Repair', 'SK4 1AA', 53.408836, -2.161806, 12, 45, 2, '15:00', 'Sam');

insert into public.working_hours (weekday, start_time, end_time, is_working) values
 (0, null, null, false),
 (1, '08:00','17:30', true),
 (2, '08:00','17:30', true),
 (3, '08:00','17:30', true),
 (4, '08:00','17:30', true),
 (5, '08:00','17:30', true),
 (6, '09:00','13:00', true);

insert into public.blocked_windows (weekday, start_time, end_time, label) values (2, '08:00', '11:00', 'Parts run');

insert into public.north_areas (postcode_district) values ('M8'),('M9'),('M25'),('M40'),('M7');

insert into public.prices (appliance, from_price) values
 ('Washing machine', 110), ('Dishwasher', 110), ('Oven', 120), ('Tumble dryer', 100);

insert into public.van_stock (part_name, fits_appliance, qty) values
 ('Drain pump', 'Washing machine', 2),
 ('Door seal', 'Washing machine', 1),
 ('Carbon brushes', 'Washing machine', 2),
 ('Drain pump', 'Dishwasher', 1),
 ('Oven fan motor', 'Oven', 1),
 ('Heating element', 'Oven', 1),
 ('Drive belt', 'Tumble dryer', 2);
