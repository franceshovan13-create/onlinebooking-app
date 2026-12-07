-- =============================================================================
-- Part 6: appointment reminders and walk-in bookings
--
-- Apply together with the matching app update. The old app keeps working
-- (it selects bookings with *, and walk-in rows simply show without a
-- customer or motorcycle).
--
--   * Walk-ins: staff can book for a registered customer (one of their
--     motorcycles; staff may now register a motorcycle for any customer), or
--     for a guest with no account (name, optional mobile, motorcycle and
--     plate stored on the booking; customer_id and motorcycle_id are null).
--     Staff bookings can start today; customers still book from tomorrow.
--     booked_by records who created the booking.
--   * Staff are only alerted about bookings the customer made themselves.
--     Guests get no notifications (no account, no email).
--   * Reminders: send_appointment_reminders() notifies each customer the day
--     before a pending booking (so the email queue sends it too). pg_cron runs
--     it every day at 4:00 PM Philippine time (08:00 UTC). reminded_at stops
--     a second reminder and is cleared when the booking is rescheduled.
-- Requires parts 1-5.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Columns
-- -----------------------------------------------------------------------------
alter table public.bookings
  alter column customer_id   drop not null,
  alter column motorcycle_id drop not null,
  add column walk_in_name  text not null default '' check (char_length(walk_in_name) <= 60),
  add column walk_in_phone text not null default '' check (walk_in_phone = '' or walk_in_phone ~ '^09[0-9]{9}$'),
  add column walk_in_bike  text not null default '' check (char_length(walk_in_bike) <= 60),
  add column walk_in_plate text not null default '' check (char_length(walk_in_plate) <= 15),
  add column booked_by     uuid references public.profiles (id) on delete set null,
  add column reminded_at   timestamptz;

-- Either a registered customer with one of their motorcycles, or a guest with
-- their details typed in.
alter table public.bookings add constraint bookings_customer_or_walk_in check (
  (customer_id is not null and motorcycle_id is not null)
  or (customer_id is null and motorcycle_id is null
      and char_length(walk_in_name) >= 2 and char_length(walk_in_bike) >= 2 and char_length(walk_in_plate) >= 3)
);

create index bookings_booked_by_idx on public.bookings (booked_by);
create index bookings_reminder_idx  on public.bookings (service_date) where status = 'Pending' and reminded_at is null;

-- -----------------------------------------------------------------------------
-- Policies: staff may insert bookings and motorcycles for other people
-- (prepare_booking() still validates every insert).
-- -----------------------------------------------------------------------------
drop policy "bookings insert own" on public.bookings;
create policy "bookings insert" on public.bookings
  for insert to authenticated
  with check (customer_id = (select auth.uid()) or (select public.is_staff()));

drop policy "bikes insert own" on public.motorcycles;
create policy "bikes insert" on public.motorcycles
  for insert to authenticated
  with check (owner_id = (select auth.uid()) or (select public.is_staff()));

-- -----------------------------------------------------------------------------
-- prepare_booking: staff may book for a customer or a guest, from today.
-- -----------------------------------------------------------------------------
create or replace function public.prepare_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s        public.services%rowtype;
  uid      uuid    := auth.uid();
  by_staff boolean;
  phone    text;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  by_staff := public.is_staff();

  if not by_staff then
    new.customer_id := uid;
  end if;

  select * into s from public.services where id = new.service_id and active;
  if not found then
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

  new.service_title        := s.title;
  new.price                := s.price;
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
-- guard_booking_update: unchanged except that a reschedule clears reminded_at,
-- so the customer is reminded again for the new day.
-- -----------------------------------------------------------------------------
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
  -- SQL editor / service role / cron: no checks.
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
    new.reminded_at := null;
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
    -- Guests have no motorcycle row, so there is no reading to compare with.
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

-- -----------------------------------------------------------------------------
-- after_booking_change: skip customer notifications for guests, and alert
-- staff only about changes the customer made (not bookings staff made).
-- -----------------------------------------------------------------------------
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
  -- Customer (guests have no account to notify)
  if new.customer_id is not null then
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

  -- Front desk: only for changes the customer made themselves
  if by_customer then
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

  if tg_op = 'UPDATE' and new.status = 'Completed' and old.status <> 'Completed' and new.motorcycle_id is not null then
    update public.motorcycles
       set odometer        = new.final_odometer,
           next_service_km = new.final_odometer + 3000
     where id = new.motorcycle_id;
  end if;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Appointment reminders
-- -----------------------------------------------------------------------------
-- Notifies every customer with a pending booking tomorrow (shop time) that has
-- not been reminded yet. Returns how many reminders were queued.
create or replace function public.send_appointment_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare sent integer;
begin
  with due as (
    update public.bookings
       set reminded_at = now()
     where status = 'Pending'
       and service_date = public.shop_today() + 1
       and reminded_at is null
       and customer_id is not null
    returning id, customer_id, ticket, service_title, time_slot
  ), queued as (
    insert into public.notifications (user_id, booking_id, subject)
    select customer_id, id,
           'Reminder: ' || service_title || ' tomorrow at ' || time_slot || ' (' || ticket || ')'
    from due
    returning 1
  )
  select count(*) into sent from queued;
  return sent;
end;
$$;

revoke execute on function public.send_appointment_reminders() from public, anon, authenticated;
grant  execute on function public.send_appointment_reminders() to service_role;

create extension if not exists pg_cron with schema pg_catalog;

-- 08:00 UTC = 4:00 PM in Manila. Scheduling under the same name replaces the job.
select cron.schedule('appointment-reminders', '0 8 * * *', $$select public.send_appointment_reminders()$$);
