-- =============================================================================
-- Part 5: staff alerts, rescheduling, shop closed days and no-shows
--
-- Apply together with the matching app update (the old app does not know the
-- 'No-show' status or the shop_closures table, but keeps working).
--
--   * Staff are notified when a customer books, cancels or reschedules.
--   * Pending bookings can be rescheduled (service_date / time_slot):
--     customers to a future day, staff from today on. Same checks as a new
--     booking; the slot index still prevents double booking.
--   * shop_closures: one-off closed days (holidays) managed by staff.
--     shop_closed_weekdays(): days closed every week; must match
--     CLOSED_WEEKDAYS in src/lib/constants.ts. Both are enforced for new and
--     rescheduled bookings.
--   * New closed status 'No-show': staff only, Pending -> No-show, on or
--     after the booked day. Frees the slot like Cancelled does.
-- Requires parts 1-4.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- No-show status
-- -----------------------------------------------------------------------------
alter table public.bookings drop constraint bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('Pending', 'In Progress', 'Delayed', 'Completed', 'Cancelled', 'No-show'));

-- -----------------------------------------------------------------------------
-- Closed days
-- -----------------------------------------------------------------------------
create table public.shop_closures (
  day         date        primary key,
  reason      text        not null default '' check (char_length(reason) <= 80),
  created_at  timestamptz not null default now()
);

revoke all on public.shop_closures from anon;
grant  all on public.shop_closures to authenticated, service_role;

alter table public.shop_closures enable row level security;

create policy "closures read" on public.shop_closures
  for select to authenticated
  using (true);

create policy "closures staff insert" on public.shop_closures
  for insert to authenticated
  with check ((select public.is_staff()));

create policy "closures staff delete" on public.shop_closures
  for delete to authenticated
  using ((select public.is_staff()));

-- Days the shop is closed every week: 0 = Sunday ... 6 = Saturday.
-- Must match CLOSED_WEEKDAYS in src/lib/constants.ts. Example: '{0}' closes Sundays.
create or replace function public.shop_closed_weekdays()
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select '{}'::integer[];
$$;

-- Shared date/slot checks for new and rescheduled bookings.
-- earliest: first allowed day (tomorrow for customers, today for staff).
create or replace function public.check_booking_slot(d date, slot text, earliest date)
returns void
language plpgsql
stable
set search_path = public
as $$
declare closed_reason text;
begin
  if d < earliest then
    if earliest > public.shop_today() then
      raise exception 'Please choose a future date';
    end if;
    raise exception 'That date has already passed';
  end if;

  if d > public.shop_today() + 90 then
    raise exception 'Bookings can be made up to 90 days ahead';
  end if;

  if slot not in ('8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM', '1:00 PM', '2:00 PM', '3:00 PM', '4:00 PM', '5:00 PM') then
    raise exception 'Invalid time slot';
  end if;

  if extract(dow from d)::integer = any (public.shop_closed_weekdays()) then
    raise exception 'The shop is closed on %s', to_char(d, 'FMDay');
  end if;

  select reason into closed_reason from public.shop_closures where day = d;
  if found then
    raise exception 'The shop is closed on %',
      to_char(d, 'Mon FMDD') || case when closed_reason <> '' then ' (' || closed_reason || ')' else '' end;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Booking triggers
-- -----------------------------------------------------------------------------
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

  perform public.check_booking_slot(new.service_date, new.time_slot, public.shop_today() + 1);

  new.service_title        := s.title;
  new.price                := s.price;
  new.status               := 'Pending';
  new.delay_reason         := '';
  new.cancel_reason        := '';
  new.mechanic_notes       := '';
  new.final_price          := null;
  new.final_odometer       := null;
  new.assigned_mechanic_id := null;
  new.created_at           := now();
  new.updated_at           := now();
  return new;
end;
$$;

-- Who may change which columns, and which status moves are allowed:
--   Pending     -> In Progress, Cancelled, No-show (staff, on/after the day)
--   In Progress -> Delayed, Completed, Cancelled
--   Delayed     -> In Progress, Completed, Cancelled
--   Completed / Cancelled / No-show are closed.
-- Pending bookings can be rescheduled by staff and by the customer.
create or replace function public.guard_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid        uuid := auth.uid();
  my_role    text;
  actor      text;
  allowed    text[];
  changed    text[];
  bike_odo   integer;
  rescheduled boolean;
begin
  -- SQL editor / service role: no checks.
  if uid is null then
    new.updated_at := now();
    return new;
  end if;

  select role into my_role from public.profiles where id = uid;

  if my_role = 'staff' then
    actor   := 'staff';
    allowed := array['status', 'delay_reason', 'cancel_reason', 'mechanic_notes', 'final_price', 'final_odometer',
                     'assigned_mechanic_id', 'service_date', 'time_slot'];
  elsif my_role = 'mechanic' and old.assigned_mechanic_id = uid then
    actor   := 'mechanic';
    allowed := array['status', 'delay_reason', 'mechanic_notes', 'final_price', 'final_odometer'];
  elsif old.customer_id = uid then
    actor   := 'customer';
    allowed := array['status', 'cancel_reason', 'service_date', 'time_slot'];
  else
    raise exception 'Not allowed';
  end if;

  select coalesce(array_agg(n.key), '{}') into changed
  from jsonb_each(to_jsonb(new)) n
  where n.key <> 'updated_at' and n.value is distinct from (to_jsonb(old) -> n.key);

  if cardinality(changed) = 0 then
    return new;
  end if;

  if not changed <@ allowed then
    raise exception 'Not allowed to change: %',
      array_to_string(array(select unnest(changed) except select unnest(allowed)), ', ');
  end if;

  if old.status in ('Completed', 'Cancelled', 'No-show') then
    raise exception 'This job is already closed';
  end if;

  rescheduled := new.service_date is distinct from old.service_date
              or new.time_slot is distinct from old.time_slot;

  if rescheduled then
    if new.status is distinct from old.status then
      raise exception 'Change the date or the status, not both at once';
    end if;
    if old.status <> 'Pending' then
      raise exception 'Only bookings that have not started can be rescheduled';
    end if;
    perform public.check_booking_slot(
      new.service_date,
      new.time_slot,
      case when actor = 'customer' then public.shop_today() + 1 else public.shop_today() end
    );
  end if;

  if new.status is distinct from old.status then
    if actor = 'customer' and not (old.status = 'Pending' and new.status = 'Cancelled') then
      raise exception 'You can only cancel a booking that is still pending';
    end if;
    if actor = 'mechanic' and new.status = 'Cancelled' then
      raise exception 'Only the front desk can cancel a booking';
    end if;
    if new.status = 'No-show' and actor <> 'staff' then
      raise exception 'Only the front desk can mark a no-show';
    end if;
    if not (
         (old.status = 'Pending'     and new.status in ('In Progress', 'Cancelled', 'No-show'))
      or (old.status = 'In Progress' and new.status in ('Delayed', 'Completed', 'Cancelled'))
      or (old.status = 'Delayed'     and new.status in ('In Progress', 'Completed', 'Cancelled'))
    ) then
      raise exception 'A job cannot go from % to %', old.status, new.status;
    end if;
    if new.status = 'No-show' and old.service_date > public.shop_today() then
      raise exception 'A booking can only be marked as a no-show on or after its date';
    end if;
  elsif actor = 'customer' and not changed <@ array['service_date', 'time_slot'] then
    raise exception 'You can only cancel or reschedule a booking that is still pending';
  end if;

  if new.status = 'Cancelled' and actor = 'staff' and char_length(trim(new.cancel_reason)) < 3 then
    raise exception 'Enter a reason for cancelling';
  end if;

  if new.status = 'Delayed' and char_length(trim(new.delay_reason)) < 3 then
    raise exception 'Enter the reason for the delay';
  end if;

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
    if new.final_price < 0 then
      raise exception 'Final price cannot be negative';
    end if;
  end if;

  if new.assigned_mechanic_id is distinct from old.assigned_mechanic_id
     and new.assigned_mechanic_id is not null
     and not exists (
       select 1 from public.profiles where id = new.assigned_mechanic_id and role in ('mechanic', 'staff')
     ) then
    raise exception 'That person is not a mechanic';
  end if;

  if new.status <> 'Delayed' then
    new.delay_reason := '';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Notify the customer on status changes and reschedules, the mechanic on
-- assignment and reschedules, and every staff account when the customer
-- books, cancels or reschedules. Update the bike's odometer on completion.
create or replace function public.after_booking_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  by_customer boolean := auth.uid() is not null and auth.uid() = new.customer_id;
  rescheduled boolean := tg_op = 'UPDATE'
                         and (new.service_date is distinct from old.service_date
                              or new.time_slot is distinct from old.time_slot);
  slot_label  text    := to_char(new.service_date, 'Mon FMDD') || ', ' || new.time_slot;
  customer    text;
  staff_msg   text;
begin
  -- Customer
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
                                || case when new.cancel_reason <> '' then ': ' || new.cancel_reason else '' end
        when 'No-show'     then 'You missed your appointment (' || new.ticket || '). Book again any time.'
      end
    );
  end if;

  if rescheduled then
    insert into public.notifications (user_id, booking_id, subject)
    values (new.customer_id, new.id, 'Booking ' || new.ticket || ' moved to ' || slot_label);
  end if;

  -- Mechanic
  if tg_op = 'UPDATE'
     and new.assigned_mechanic_id is distinct from old.assigned_mechanic_id
     and new.assigned_mechanic_id is not null then
    insert into public.notifications (user_id, booking_id, subject)
    values (
      new.assigned_mechanic_id,
      new.id,
      'New job assigned: ' || new.service_title || ' on ' || slot_label || ' (' || new.ticket || ')'
    );
  elsif rescheduled and new.assigned_mechanic_id is not null then
    insert into public.notifications (user_id, booking_id, subject)
    values (new.assigned_mechanic_id, new.id, 'Job ' || new.ticket || ' moved to ' || slot_label);
  end if;

  -- Front desk: only for changes the customer made
  if tg_op = 'INSERT' or by_customer then
    select coalesce(nullif(full_name, ''), email) into customer from public.profiles where id = new.customer_id;
    staff_msg := case
      when tg_op = 'INSERT' then
        'New booking ' || new.ticket || ': ' || new.service_title || ' on ' || slot_label || ' (' || customer || ')'
      when new.status = 'Cancelled' and old.status <> 'Cancelled' then
        customer || ' cancelled booking ' || new.ticket || ' (' || slot_label || ')'
          || case when new.cancel_reason <> '' then ': ' || new.cancel_reason else '' end
      when rescheduled then
        customer || ' moved booking ' || new.ticket || ' to ' || slot_label
    end;
    if staff_msg is not null then
      insert into public.notifications (user_id, booking_id, subject)
      select p.id, new.id, staff_msg
      from public.profiles p
      where p.role = 'staff' and p.id <> new.customer_id;
    end if;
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

-- -----------------------------------------------------------------------------
-- Function privileges (both helpers are only called from the triggers)
-- -----------------------------------------------------------------------------
revoke execute on function public.shop_closed_weekdays()                from public, anon, authenticated;
revoke execute on function public.check_booking_slot(date, text, date)  from public, anon, authenticated;
grant  execute on function public.shop_closed_weekdays()                to service_role;
grant  execute on function public.check_booking_slot(date, text, date)  to service_role;
