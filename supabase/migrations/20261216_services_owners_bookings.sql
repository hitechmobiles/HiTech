-- =============================================================================
-- HiTech Mobiles & Spares: Services, Shop Owners & Service Bookings Migration
-- Run once in Supabase SQL Editor:
--   https://supabase.com/dashboard/project/xvtgttlgrrjcpuwfbttk/sql/new
-- After running this SQL, run locally once to seed JSON records into DB:
--   node scripts/seed-services-owners.js
-- =============================================================================

-- 1. Repair Services Table
create table if not exists public.services (
  id text primary key,
  name text not null,
  category text not null,
  starting_price numeric(10, 2) not null default 0,
  estimated_time text,
  warranty_period text,
  description text,
  icon text default 'screen',
  is_popular boolean default false,
  available boolean default true,
  included_points jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.services enable row level security;

drop policy if exists "Public Read Services" on public.services;
create policy "Public Read Services"
  on public.services for select
  to anon, authenticated
  using (true);

drop policy if exists "Admin Write Services" on public.services;
create policy "Admin Write Services"
  on public.services for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  );

-- 2. Wholesale Shop Owners Table
create table if not exists public.shop_owners (
  id text primary key,
  email text unique not null,
  password_hash text,
  default_password_plain text,
  role text default 'shopowner',
  shop_name text not null,
  owner_name text not null,
  phone text not null,
  location text not null,
  shop_photo text,
  gst_number text,
  status text not null default 'pending' check (status in ('active', 'pending', 'suspended')),
  registered_date text,
  bulk_discount_tier text default 'Silver (10% OFF)',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.shop_owners enable row level security;

drop policy if exists "Public Read Active Owners" on public.shop_owners;
create policy "Public Read Active Owners"
  on public.shop_owners for select
  to anon, authenticated
  using (true);

drop policy if exists "Public Register Shop Owner" on public.shop_owners;
create policy "Public Register Shop Owner"
  on public.shop_owners for insert
  to anon, authenticated
  with check (status = 'pending');

drop policy if exists "Admin Manage Shop Owners" on public.shop_owners;
create policy "Admin Manage Shop Owners"
  on public.shop_owners for update
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  );

-- 3. Mobile Repair Service Bookings Table
create table if not exists public.service_bookings (
  id text primary key,
  service_id text not null,
  service_name text not null,
  custom_issue_title text,
  device_model text not null,
  issue_description text,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  customer_address text not null,
  pincode text,
  distance_km numeric(6, 2),
  pickup_eligible boolean default false,
  fulfillment_mode text not null,
  preferred_date text,
  preferred_time_slot text,
  estimated_price numeric(10, 2) default 0,
  status text not null default 'Pending' check (status in ('Pending', 'Confirmed', 'In Progress', 'Completed', 'Cancelled')),
  placed_by_role text default 'user',
  shop_owner_id text,
  shop_name text,
  status_history jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.service_bookings enable row level security;

drop policy if exists "Allow Insert Service Bookings" on public.service_bookings;
create policy "Allow Insert Service Bookings"
  on public.service_bookings for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Read Service Bookings" on public.service_bookings;
create policy "Read Service Bookings"
  on public.service_bookings for select
  to anon, authenticated
  using (true);

drop policy if exists "Admin Update Service Bookings" on public.service_bookings;
create policy "Admin Update Service Bookings"
  on public.service_bookings for update
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  );

-- Performance indexes
create index if not exists idx_services_available on public.services (available, is_popular);
create index if not exists idx_shop_owners_status_email on public.shop_owners (status, email);
create index if not exists idx_service_bookings_created on public.service_bookings (created_at desc);
