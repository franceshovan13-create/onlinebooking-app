-- =============================================================================
-- Part 17: waitlist for full time slots
--
--   * slot_waitlist: a customer asks to be told when a full time slot opens
--     (up to 10 upcoming entries each). Dates follow the customer booking
--     rules (from tomorrow, open days, within 90 days).
--   * When a booking leaves a slot on a future day (cancelled, no-show or
--     moved), everyone waiting for that slot is notified (kind 'waitlist';
--     tapping it opens Book) and their entries are removed; first to book
--     gets it. Booking a slot removes your own entry for it.
--   * Past entries are cleared daily by pg_cron (job "waitlist-cleanup").
-- Requires parts 1-16.
-- =============================================================================

create table public.slot_waitlist (
  id            uuid        primary key default gen_random_uuid(),
  customer_id   uuid        not null default auth.uid() references public.profiles (id) on delete cascade,
  service_date  date        not null,
  time_slot     text        not null,
  created_at    timestamptz not null default now(),
  unique (customer_id, service_date, time_slot)
);

create index slot_waitlist_slot_idx on public.slot_waitlist (service_date, time_slot);

-- BEFORE INSERT: own entries only, valid future slot, at most 10 upcoming.
create or replace function public.prepare_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  new.customer_id := auth.uid();
  new.created_at  := now();
  perform public.check_booking_slot(new.service_date, new.time_slot, public.shop_today() + 1);
  if (select count(*) from public.slot_waitlist
       where customer_id = new.customer_id and service_date > public.shop_today()) >= 10 then
    raise exception 'You are already waiting for 10 times. Remove one first.';
  end if;
  return new;
end;
$$;

create trigger slot_waitlist_prepare
  before insert on public.slot_waitlist
  for each row execute function public.prepare_waitlist();

-- AFTER INSERT/UPDATE on bookings: tell the waitlist when a slot frees up,
-- and drop the booker's own entry for the slot they just took.
create or replace function public.after_booking_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.customer_id is not null then
    delete from public.slot_waitlist
     where customer_id = new.customer_id
       and service_date = new.service_date
       and time_slot = new.time_slot;
  end if;

  if tg_op = 'UPDATE'
     and old.status in ('Pending', 'In Progress', 'Delayed')
     and (new.status not in ('Pending', 'In Progress', 'Delayed')
          or new.service_date is distinct from old.service_date
          or new.time_slot is distinct from old.time_slot)
     and old.service_date > public.shop_today() then
    with freed as (
      delete from public.slot_waitlist
       where service_date = old.service_date
         and time_slot = old.time_slot
         and customer_id is distinct from old.customer_id
      returning customer_id
    )
    insert into public.notifications (user_id, booking_id, subject, kind)
    select customer_id, null,
           'A spot opened on ' || to_char(old.service_date, 'Mon FMDD') || ', ' || old.time_slot
             || '. Book it now before someone else does.',
           'waitlist'
    from freed;
  end if;
  return null;
end;
$$;

create trigger bookings_waitlist
  after insert or update on public.bookings
  for each row execute function public.after_booking_waitlist();

revoke execute on function public.prepare_waitlist()       from public, anon, authenticated;
revoke execute on function public.after_booking_waitlist() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security: customers manage their own entries; staff read all.
-- -----------------------------------------------------------------------------
alter table public.slot_waitlist enable row level security;
revoke all on public.slot_waitlist from anon;
grant select, insert, delete on public.slot_waitlist to authenticated;
grant all on public.slot_waitlist to service_role;

create policy "waitlist read" on public.slot_waitlist
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));

create policy "waitlist insert own" on public.slot_waitlist
  for insert to authenticated
  with check (customer_id = (select auth.uid()));

create policy "waitlist delete own" on public.slot_waitlist
  for delete to authenticated
  using (customer_id = (select auth.uid()));

-- Daily at 16:00 UTC (midnight in Manila): clear entries for days that have started.
select cron.schedule('waitlist-cleanup', '0 16 * * *', $$delete from public.slot_waitlist where service_date <= public.shop_today()$$);
