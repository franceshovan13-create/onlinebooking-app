-- =============================================================================
-- Part 8: several services per booking, and more than one bike per time slot
--
-- Apply together with the matching app update. The old app keeps working: it
-- books one service (service_id only), and a full slot is still reported with
-- the same error code (23505) it already handles.
--
--   * bookings.services: the booked services as a snapshot
--     [{"id", "title", "price"}, ...], 1 to 5 of them. The client sends the
--     ids; prepare_booking() fills titles and prices from the catalogue.
--     service_id stays the first service, service_title becomes the titles
--     joined with " + ", and price the total, so notifications, emails and
--     older screens keep working unchanged. Existing bookings are backfilled.
--   * shop_settings.slot_capacity: how many bikes the shop takes per time
--     slot (1-10, staff edit it on the Services tab). Starts at 1, which is
--     the old one-per-slot rule. The unique index one_active_booking_per_slot
--     is replaced by enforce_slot_capacity(), which locks the slot so two
--     bookings cannot take its last place at the same moment.
--   * taken_slots() now returns only full slots (same columns as before).
-- Requires parts 1-7.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Several services per booking
-- -----------------------------------------------------------------------------
alter table public.bookings
  add column services jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array');

-- Backfill without the update triggers: guard_booking_update() would stamp
-- updated_at (the completion time of closed jobs) and after_booking_change()
-- has nothing to do here.
alter table public.bookings disable trigger bookings_guard;
alter table public.bookings disable trigger bookings_after;
update public.bookings
   set services = jsonb_build_array(jsonb_build_object('id', service_id, 'title', service_title, 'price', price))
 where services = '[]'::jsonb;
alter table public.bookings enable trigger bookings_guard;
alter table public.bookings enable trigger bookings_after;

-- BEFORE INSERT on bookings: as in part 6, plus the services snapshot.
create or replace function public.prepare_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid      uuid    := auth.uid();
  by_staff boolean;
  phone    text;
  ids      text[];
  snapshot jsonb;
  found_n  integer;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  by_staff := public.is_staff();

  if not by_staff then
    new.customer_id := uid;
  end if;

  -- Service ids from the services list, or the single service_id (older app).
  select coalesce(array_agg(e->>'id' order by n), '{}') into ids
  from jsonb_array_elements(case when jsonb_typeof(new.services) = 'array' then new.services else '[]'::jsonb end)
       with ordinality as t(e, n)
  where coalesce(e->>'id', '') <> '';
  if cardinality(ids) = 0 then
    ids := array[new.service_id];
  end if;
  if cardinality(ids) > 5 then
    raise exception 'You can book up to 5 services at once';
  end if;
  if cardinality(ids) <> (select count(distinct x) from unnest(ids) as x) then
    raise exception 'Each service can only be booked once';
  end if;

  select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'price', s.price) order by array_position(ids, s.id)),
         count(*)
    into snapshot, found_n
  from public.services s
  where s.id = any (ids) and s.active;
  if found_n <> cardinality(ids) then
    raise exception 'That service is not available';
  end if;

  if new.customer_id is null then
    -- Guest walk-in (staff only, since customers always get their own id above).
    new.motorcycle_id := null;
    new.walk_in_name  := trim(coalesce(new.walk_in_name, ''));
    new.walk_in_bike  := trim(coalesce(new.walk_in_bike, ''));
    new.walk_in_plate := upper(trim(coalesce(new.walk_in_plate, '')));
    phone := public.normalize_ph_mobile(new.walk_in_phone);
    if char_length(new.walk_in_name) < 2 or char_length(new.walk_in_name) > 60 then
      raise exception 'Enter the customer''s name';
    end if;
    if char_length(new.walk_in_bike) < 2 or char_length(new.walk_in_bike) > 60 then
      raise exception 'Enter the motorcycle model';
    end if;
    if char_length(new.walk_in_plate) < 3 or char_length(new.walk_in_plate) > 15 then
      raise exception 'Enter the plate number';
    end if;
    if phone is null then
      raise exception 'Enter a valid mobile number, e.g. 0917 123 4567';
    end if;
    new.walk_in_phone := phone;
  else
    if not exists (
      select 1 from public.motorcycles where id = new.motorcycle_id and owner_id = new.customer_id
    ) then
      raise exception 'Motorcycle not found';
    end if;
    new.walk_in_name  := '';
    new.walk_in_phone := '';
    new.walk_in_bike  := '';
    new.walk_in_plate := '';
  end if;

  perform public.check_booking_slot(
    new.service_date,
    new.time_slot,
    case when by_staff then public.shop_today() else public.shop_today() + 1 end
  );

  new.services             := snapshot;
  new.service_id           := ids[1];
  new.service_title        := (select string_agg(e->>'title', ' + ' order by n) from jsonb_array_elements(snapshot) with ordinality as t(e, n));
  new.price                := (select sum((e->>'price')::numeric) from jsonb_array_elements(snapshot) as e);
  new.status               := 'Pending';
  new.delay_reason         := '';
  new.cancel_reason        := '';
  new.mechanic_notes       := '';
  new.final_price          := null;
  new.final_odometer       := null;
  new.assigned_mechanic_id := null;
  new.booked_by            := uid;
  new.reminded_at          := null;
  new.created_at           := now();
  new.updated_at           := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Slot capacity
-- -----------------------------------------------------------------------------
-- Single-row settings table (id is always true).
create table public.shop_settings (
  id            boolean     primary key default true check (id),
  slot_capacity integer     not null default 1 check (slot_capacity between 1 and 10),
  updated_at    timestamptz not null default now()
);
insert into public.shop_settings default values;

alter table public.shop_settings enable row level security;

create policy "settings read" on public.shop_settings
  for select to authenticated
  using (true);

create policy "settings staff update" on public.shop_settings
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

revoke all on public.shop_settings from anon;
grant  select, update on public.shop_settings to authenticated;
grant  all on public.shop_settings to service_role;

-- The unique index allowed one active booking per slot; the trigger below
-- allows up to slot_capacity. A plain index keeps the count fast.
drop index public.one_active_booking_per_slot;
create index bookings_active_slot_idx on public.bookings (service_date, time_slot)
  where status in ('Pending', 'In Progress', 'Delayed');

-- BEFORE INSERT/UPDATE on bookings (named to run after bookings_guard and
-- bookings_prepare): an active booking may only take a slot that still has
-- room. The advisory lock makes concurrent bookings of the same slot wait
-- for each other, so the count is always current. A full slot raises 23505,
-- the code the app already shows as "that time was just taken".
create or replace function public.enforce_slot_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cap    integer;
  booked integer;
begin
  if new.status not in ('Pending', 'In Progress', 'Delayed') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.service_date = old.service_date and new.time_slot = old.time_slot then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('motocare-slot ' || new.service_date || ' ' || new.time_slot, 0));

  select coalesce(max(slot_capacity), 1) into cap from public.shop_settings;
  select count(*) into booked
  from public.bookings
  where service_date = new.service_date
    and time_slot = new.time_slot
    and status in ('Pending', 'In Progress', 'Delayed')
    and id <> new.id;

  if booked >= cap then
    raise exception 'That time is fully booked. Please choose another.' using errcode = 'unique_violation';
  end if;
  return new;
end;
$$;

create trigger bookings_slot_capacity
  before insert or update on public.bookings
  for each row execute function public.enforce_slot_capacity();

-- Full slots for every customer, without exposing whose bookings they are.
create or replace function public.taken_slots()
returns table (service_date date, time_slot text)
language sql
stable
security definer
set search_path = public
as $$
  select b.service_date, b.time_slot
  from public.bookings b
  where b.status in ('Pending', 'In Progress', 'Delayed')
  group by b.service_date, b.time_slot
  having count(*) >= (select coalesce(max(slot_capacity), 1) from public.shop_settings);
$$;

revoke execute on function public.enforce_slot_capacity() from public, anon, authenticated;
