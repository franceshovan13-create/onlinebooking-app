-- =============================================================================
-- Part 2: mechanic role, job assignment and booking rules
--
-- Apply together with the matching app update. After this migration
-- bookings link to profiles twice (customer + mechanic), so the old app's
-- "profiles(...)" embed becomes ambiguous and stops loading.
--
--   * New role 'mechanic'. 'staff' = front desk / admin.
--   * bookings.assigned_mechanic_id (+ notification to the mechanic).
--   * bookings.cancel_reason (staff must give one; customers optional).
--   * notifications.read_at + mark_notifications_read() for the unread badge.
--   * Booking dates checked in Philippine time (shop_today()) instead of UTC.
--   * guard_booking_update(): per-role column rules + allowed status moves;
--     Completed and Cancelled jobs are closed.
--   * Motorcycles: owners can fix model/plate and delete unused bikes;
--     staff can also correct readings.
--   * services.id gets a default; service titles 2-60 characters.
--   * set_user_role(): staff can make a customer a mechanic (or back).
--   * Staff can read every notification (booking activity in History).
-- Requires part 1 (20261206120000_security_and_performance.sql).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Roles and helpers
-- -----------------------------------------------------------------------------
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('customer', 'staff', 'mechanic'));

-- The shop's calendar day. The database clock is UTC; the shop is UTC+8.
create or replace function public.shop_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Manila')::date;
$$;

-- -----------------------------------------------------------------------------
-- Columns
-- -----------------------------------------------------------------------------
alter table public.bookings
  add column assigned_mechanic_id uuid references public.profiles (id) on delete set null,
  add column cancel_reason text not null default '' check (char_length(cancel_reason) <= 200);

create index bookings_mechanic_idx on public.bookings (assigned_mechanic_id);

alter table public.notifications add column read_at timestamptz;
-- Existing notifications count as read so nobody gets a burst of old alerts.
update public.notifications set read_at = created_at where read_at is null;

alter table public.services alter column id set default gen_random_uuid()::text;
alter table public.services add constraint services_title_check check (char_length(title) between 2 and 60);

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

  if new.service_date <= public.shop_today() then
    raise exception 'Please choose a future date';
  end if;

  if new.service_date > public.shop_today() + 90 then
    raise exception 'Bookings can be made up to 90 days ahead';
  end if;

  if new.time_slot not in ('8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM', '1:00 PM', '2:00 PM', '3:00 PM', '4:00 PM', '5:00 PM') then
    raise exception 'Invalid time slot';
  end if;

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
--   Pending     -> In Progress, Cancelled
--   In Progress -> Delayed, Completed, Cancelled
--   Delayed     -> In Progress, Completed, Cancelled
--   Completed / Cancelled are closed.
create or replace function public.guard_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid      uuid := auth.uid();
  my_role  text;
  actor    text;
  allowed  text[];
  changed  text[];
  bike_odo integer;
begin
  -- SQL editor / service role: no checks.
  if uid is null then
    new.updated_at := now();
    return new;
  end if;

  select role into my_role from public.profiles where id = uid;

  if my_role = 'staff' then
    actor   := 'staff';
    allowed := array['status', 'delay_reason', 'cancel_reason', 'mechanic_notes', 'final_price', 'final_odometer', 'assigned_mechanic_id'];
  elsif my_role = 'mechanic' and old.assigned_mechanic_id = uid then
    actor   := 'mechanic';
    allowed := array['status', 'delay_reason', 'mechanic_notes', 'final_price', 'final_odometer'];
  elsif old.customer_id = uid then
    actor   := 'customer';
    allowed := array['status', 'cancel_reason'];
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

  if old.status in ('Completed', 'Cancelled') then
    raise exception 'This job is already closed';
  end if;

  if new.status is distinct from old.status then
    if actor = 'customer' and not (old.status = 'Pending' and new.status = 'Cancelled') then
      raise exception 'You can only cancel a booking that is still pending';
    end if;
    if actor = 'mechanic' and new.status = 'Cancelled' then
      raise exception 'Only the front desk can cancel a booking';
    end if;
    if not (
         (old.status = 'Pending'     and new.status in ('In Progress', 'Cancelled'))
      or (old.status = 'In Progress' and new.status in ('Delayed', 'Completed', 'Cancelled'))
      or (old.status = 'Delayed'     and new.status in ('In Progress', 'Completed', 'Cancelled'))
    ) then
      raise exception 'A job cannot go from % to %', old.status, new.status;
    end if;
  elsif actor = 'customer' then
    raise exception 'You can only cancel a booking that is still pending';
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

-- Notify the customer on status changes and the mechanic on assignment;
-- update the bike's odometer when a job is completed.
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
                                || case when new.cancel_reason <> '' then ': ' || new.cancel_reason else '' end
      end
    );
  end if;

  if tg_op = 'UPDATE'
     and new.assigned_mechanic_id is distinct from old.assigned_mechanic_id
     and new.assigned_mechanic_id is not null then
    insert into public.notifications (user_id, booking_id, subject)
    values (
      new.assigned_mechanic_id,
      new.id,
      'New job assigned: ' || new.service_title || ' on ' || to_char(new.service_date, 'Mon FMDD')
        || ', ' || new.time_slot || ' (' || new.ticket || ')'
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

-- -----------------------------------------------------------------------------
-- Motorcycle edits
-- -----------------------------------------------------------------------------
-- Owners may fix model/plate. Only staff may correct readings. Nobody changes the owner.
create or replace function public.guard_motorcycle_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'The owner of a motorcycle cannot be changed';
  end if;
  if not public.is_staff()
     and (new.odometer is distinct from old.odometer or new.next_service_km is distinct from old.next_service_km) then
    raise exception 'Only the shop can change the odometer';
  end if;
  return new;
end;
$$;

create trigger motorcycles_guard
  before update on public.motorcycles
  for each row execute function public.guard_motorcycle_update();

-- -----------------------------------------------------------------------------
-- RPCs
-- -----------------------------------------------------------------------------
create or replace function public.mark_notifications_read()
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications set read_at = now()
  where user_id = (select auth.uid()) and read_at is null;
$$;

-- Staff can make a customer a mechanic, or back. Staff accounts are only set by SQL.
create or replace function public.set_user_role(target uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Only staff can change roles';
  end if;
  if new_role not in ('customer', 'mechanic') then
    raise exception 'Role must be customer or mechanic';
  end if;
  if exists (select 1 from public.profiles where id = target and role = 'staff') then
    raise exception 'Staff accounts can only be changed by an administrator';
  end if;
  update public.profiles set role = new_role where id = target;
  if not found then
    raise exception 'User not found';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
revoke execute on function public.guard_motorcycle_update() from public, anon, authenticated;
revoke execute on function public.shop_today()              from public, anon;
revoke execute on function public.mark_notifications_read() from public, anon;
revoke execute on function public.set_user_role(uuid, text) from public, anon;
grant  execute on function public.shop_today()              to authenticated, service_role;
grant  execute on function public.mark_notifications_read() to authenticated, service_role;
grant  execute on function public.set_user_role(uuid, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Policies that change in this part
-- -----------------------------------------------------------------------------
drop policy if exists "profiles read"          on public.profiles;
drop policy if exists "bikes read"             on public.motorcycles;
drop policy if exists "bookings read"          on public.bookings;
drop policy if exists "bookings update"        on public.bookings;
drop policy if exists "notifications read own" on public.notifications;

-- Mechanics can see the customers of the jobs assigned to them.
create policy "profiles read" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_staff())
    or exists (
      select 1 from public.bookings b
      where b.customer_id = profiles.id and b.assigned_mechanic_id = (select auth.uid())
    )
  );

create policy "bikes read" on public.motorcycles
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (select public.is_staff())
    or exists (
      select 1 from public.bookings b
      where b.motorcycle_id = motorcycles.id and b.assigned_mechanic_id = (select auth.uid())
    )
  );

create policy "bikes update" on public.motorcycles
  for update to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_staff()))
  with check (owner_id = (select auth.uid()) or (select public.is_staff()));

-- Bikes with bookings stay, so service history is never lost.
create policy "bikes delete own unused" on public.motorcycles
  for delete to authenticated
  using (
    owner_id = (select auth.uid())
    and not exists (select 1 from public.bookings b where b.motorcycle_id = motorcycles.id)
  );

create policy "bookings read" on public.bookings
  for select to authenticated
  using (
    customer_id = (select auth.uid())
    or assigned_mechanic_id = (select auth.uid())
    or (select public.is_staff())
  );

-- Fine-grained rules live in guard_booking_update().
create policy "bookings update" on public.bookings
  for update to authenticated
  using (
    (customer_id = (select auth.uid()) and status = 'Pending')
    or assigned_mechanic_id = (select auth.uid())
    or (select public.is_staff())
  )
  with check (
    customer_id = (select auth.uid())
    or assigned_mechanic_id = (select auth.uid())
    or (select public.is_staff())
  );

create policy "notifications read" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));
