-- =============================================================================
-- MotoCare database schema (Supabase / Postgres 17)
--
-- Reverse-engineered from the live "MotoCare" project on 2026-12-06.
-- Run in the Supabase SQL Editor.
--
-- !!! WARNING: running this script DROPS and recreates every MotoCare table.
-- !!! ALL bookings, motorcycles, notifications, services and profiles are lost.
-- !!! (auth.users accounts are kept, but their profiles rows are not recreated.)
--
-- Keep in sync with src/lib/constants.ts:
--   TIME_SLOTS          <-> prepare_booking() time slot list
--   MAX_ADVANCE_DAYS    <-> prepare_booking() "current_date + 90"
--   SERVICE_INTERVAL_KM <-> after_booking_change() "+ 3000"
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Reset
-- -----------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;

drop table if exists public.notifications cascade;
drop table if exists public.bookings      cascade;
drop table if exists public.motorcycles   cascade;
drop table if exists public.services      cascade;
drop table if exists public.profiles      cascade;

drop function if exists public.handle_new_user()       cascade;
drop function if exists public.is_staff()              cascade;
drop function if exists public.prepare_booking()       cascade;
drop function if exists public.guard_booking_update()  cascade;
drop function if exists public.after_booking_change()  cascade;
drop function if exists public.taken_slots()           cascade;
drop function if exists public.update_my_name(text)    cascade;


-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------

-- One row per auth user. Created automatically by handle_new_user().
-- role is only changed manually by an admin (see bottom of file).
create table public.profiles (
  id          uuid        primary key references auth.users (id) on delete cascade,
  email       text        not null,
  full_name   text        not null default '',
  role        text        not null default 'customer' check (role in ('customer', 'staff')),
  created_at  timestamptz not null default now()
);

-- Service catalogue. id is a human-readable slug (e.g. 'oil-change').
create table public.services (
  id      text          primary key,
  title   text          not null,
  price   numeric(10,2) not null check (price >= 0),
  active  boolean       not null default true
);

create table public.motorcycles (
  id               uuid        primary key default gen_random_uuid(),
  owner_id         uuid        not null default auth.uid() references public.profiles (id) on delete cascade,
  model            text        not null check (char_length(model) between 2 and 60),
  plate            text        not null unique check (char_length(plate) between 3 and 15),
  odometer         integer     not null check (odometer >= 0),
  next_service_km  integer     not null,
  created_at       timestamptz not null default now()
);

create table public.bookings (
  id              uuid          primary key default gen_random_uuid(),
  ticket          text          not null unique default ('BK-' || upper(substr(md5(gen_random_uuid()::text), 1, 6))),
  customer_id     uuid          not null default auth.uid() references public.profiles (id) on delete cascade,
  motorcycle_id   uuid          not null references public.motorcycles (id) on delete cascade,
  service_id      text          not null references public.services (id),
  service_title   text          not null,           -- snapshot, filled by prepare_booking()
  price           numeric(10,2) not null,           -- snapshot, filled by prepare_booking()
  service_date    date          not null,
  time_slot       text          not null,
  notes           text          not null default '' check (char_length(notes) <= 300),
  status          text          not null default 'Pending'
                                check (status in ('Pending', 'In Progress', 'Delayed', 'Completed', 'Cancelled')),
  delay_reason    text          not null default '',
  mechanic_notes  text          not null default '' check (char_length(mechanic_notes) <= 500),
  final_price     numeric(10,2),
  final_odometer  integer,
  created_at      timestamptz   not null default now(),
  updated_at      timestamptz   not null default now()
);

create index bookings_customer_idx on public.bookings (customer_id);
create index bookings_status_idx   on public.bookings (status);

-- The shop takes one active job per date + time slot.
create unique index one_active_booking_per_slot
  on public.bookings (service_date, time_slot)
  where status in ('Pending', 'In Progress', 'Delayed');

-- Written only by the after_booking_change() trigger.
create table public.notifications (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null references public.profiles (id) on delete cascade,
  booking_id  uuid        references public.bookings (id) on delete cascade,
  subject     text        not null,
  created_at  timestamptz not null default now()
);


-- -----------------------------------------------------------------------------
-- 2. Helper functions
-- -----------------------------------------------------------------------------

-- True when the signed-in user is staff. SECURITY DEFINER so RLS policies can
-- call it without recursing into the profiles policy.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'staff');
$$;


-- -----------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------

-- New auth user -> profiles row (name from sign-up metadata, else email prefix).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- BEFORE INSERT on bookings: validate and overwrite anything the client
-- should not control (owner, price snapshot, status, staff-only fields).
create or replace function public.prepare_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare s public.services%rowtype;
begin
  new.customer_id := auth.uid();
  if new.customer_id is null then
    raise exception 'Not signed in';
  end if;

  select * into s from public.services where id = new.service_id and active;
  if not found then
    raise exception 'That service is not available';
  end if;

  if not exists (
    select 1 from public.motorcycles where id = new.motorcycle_id and owner_id = new.customer_id
  ) then
    raise exception 'Motorcycle not found';
  end if;

  if new.service_date <= current_date then
    raise exception 'Please choose a future date';
  end if;

  if new.service_date > current_date + 90 then
    raise exception 'Bookings can be made up to 90 days ahead';
  end if;

  if new.time_slot not in ('8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM', '1:00 PM', '2:00 PM', '3:00 PM', '4:00 PM', '5:00 PM') then
    raise exception 'Invalid time slot';
  end if;

  new.service_title  := s.title;
  new.price          := s.price;
  new.status         := 'Pending';
  new.delay_reason   := '';
  new.mechanic_notes := '';
  new.final_price    := null;
  new.final_odometer := null;
  new.created_at     := now();
  new.updated_at     := now();
  return new;
end;
$$;

create trigger bookings_prepare
  before insert on public.bookings
  for each row execute function public.prepare_booking();


-- BEFORE UPDATE on bookings:
--   staff     -> any change; completing requires a valid final_odometer
--   customer  -> may only flip their own Pending booking to Cancelled
create or replace function public.guard_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare bike_odo integer;
begin
  if public.is_staff() then
    if new.status = 'Completed' then
      if new.final_odometer is null then
        raise exception 'Final odometer is required to complete a job';
      end if;
      select odometer into bike_odo from public.motorcycles where id = new.motorcycle_id;
      if new.final_odometer < bike_odo then
        raise exception 'Final odometer cannot be lower than the current reading (% km)', bike_odo;
      end if;
      if new.final_price is null then
        new.final_price := new.price;
      end if;
    end if;
    if new.status <> 'Delayed' then
      new.delay_reason := '';
    end if;
    new.updated_at := now();
    return new;
  end if;

  if old.status <> 'Pending' or new.status <> 'Cancelled' then
    raise exception 'You can only cancel a booking that is still pending';
  end if;
  if (to_jsonb(new) - 'status' - 'updated_at') <> (to_jsonb(old) - 'status' - 'updated_at') then
    raise exception 'Not allowed';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger bookings_guard
  before update on public.bookings
  for each row execute function public.guard_booking_update();


-- AFTER INSERT/UPDATE on bookings: notify the customer on every status change,
-- and update the motorcycle's odometer when a job is completed.
create or replace function public.after_booking_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.notifications (user_id, booking_id, subject)
    values (
      new.customer_id,
      new.id,
      case new.status
        when 'Pending'     then 'Booking ' || new.ticket || ' received'
        when 'In Progress' then 'Work on your motorcycle has started (' || new.ticket || ')'
        when 'Delayed'     then 'Your repair is delayed (' || new.ticket || '): ' || new.delay_reason
        when 'Completed'   then 'Your motorcycle is ready for pickup (' || new.ticket || ')'
        when 'Cancelled'   then 'Booking ' || new.ticket || ' was cancelled'
      end
    );
  end if;

  if tg_op = 'UPDATE' and new.status = 'Completed' and old.status <> 'Completed' then
    update public.motorcycles
       set odometer        = new.final_odometer,
           next_service_km = new.final_odometer + 3000
     where id = new.motorcycle_id;
  end if;
  return null;
end;
$$;

create trigger bookings_after
  after insert or update on public.bookings
  for each row execute function public.after_booking_change();


-- -----------------------------------------------------------------------------
-- 4. RPC functions (called from the app via supabase.rpc)
-- -----------------------------------------------------------------------------

-- Booked slots for every customer, without exposing whose booking it is.
create or replace function public.taken_slots()
returns table (service_date date, time_slot text)
language sql
stable
security definer
set search_path = public
as $$
  select service_date, time_slot
  from public.bookings
  where status in ('Pending', 'In Progress', 'Delayed');
$$;

-- Lets a user rename themselves without a general UPDATE policy on profiles
-- (which would also let them change their own role).
create or replace function public.update_my_name(new_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if char_length(trim(new_name)) < 2 or char_length(trim(new_name)) > 60 then
    raise exception 'Name must be 2 to 60 characters';
  end if;
  update public.profiles set full_name = trim(new_name) where id = auth.uid();
end;
$$;

revoke execute on function public.taken_slots()          from public, anon;
revoke execute on function public.update_my_name(text)   from public, anon;
grant  execute on function public.taken_slots()          to authenticated, service_role;
grant  execute on function public.update_my_name(text)   to authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 5. Table privileges
--    Signed-out (anon) users get no table access at all.
-- -----------------------------------------------------------------------------
revoke all on public.profiles, public.services, public.motorcycles, public.bookings, public.notifications from anon;
grant  all on public.profiles, public.services, public.motorcycles, public.bookings, public.notifications to authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 6. Row Level Security
--    No DELETE policies exist, so nobody can delete rows through the API.
-- -----------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.services      enable row level security;
alter table public.motorcycles   enable row level security;
alter table public.bookings      enable row level security;
alter table public.notifications enable row level security;

-- profiles: read self, staff read all. Updates only via update_my_name().
create policy "profiles read" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_staff());

-- services: everyone sees active services, staff see and manage all.
create policy "services read" on public.services
  for select to authenticated
  using (active or public.is_staff());

create policy "services staff write" on public.services
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- motorcycles: owners add and read their own, staff read all.
create policy "bikes read" on public.motorcycles
  for select to authenticated
  using (owner_id = auth.uid() or public.is_staff());

create policy "bikes insert own" on public.motorcycles
  for insert to authenticated
  with check (owner_id = auth.uid());

-- bookings
create policy "bookings read" on public.bookings
  for select to authenticated
  using (customer_id = auth.uid() or public.is_staff());

create policy "bookings insert own" on public.bookings
  for insert to authenticated
  with check (customer_id = auth.uid());

create policy "bookings customer cancel" on public.bookings
  for update to authenticated
  using (customer_id = auth.uid() and status = 'Pending')
  with check (customer_id = auth.uid() and status = 'Cancelled');

create policy "bookings staff update" on public.bookings
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- notifications: read own only (rows are inserted by trigger).
create policy "notifications read own" on public.notifications
  for select to authenticated
  using (user_id = auth.uid());


-- -----------------------------------------------------------------------------
-- 7. Realtime (useAppData.ts subscribes to these tables)
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table public.bookings, public.notifications;


-- -----------------------------------------------------------------------------
-- 8. Admin snippets (run by hand, not part of setup)
-- -----------------------------------------------------------------------------

-- Re-create profiles for existing auth users after a reset:
-- insert into public.profiles (id, email, full_name)
-- select id, lower(email), coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), split_part(email, '@', 1))
-- from auth.users
-- on conflict (id) do nothing;

-- Make an account staff:
-- update public.profiles set role = 'staff' where email = 'staff@motocare.com';

-- Seed services (the app has no "add service" screen; ids are text slugs):
-- insert into public.services (id, title, price) values
--   ('oil-change', 'Oil change', 350.00);
