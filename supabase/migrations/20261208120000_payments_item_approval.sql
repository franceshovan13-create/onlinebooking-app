-- =============================================================================
-- Part 12: payment tracking and customer approval of extra parts and labour
--
-- Apply together with the matching app update (the old app shows every
-- completed job as paid and counts every item in the total).
--
--   * Payments: bookings.payment_method ('' = unpaid, or cash / gcash / card /
--     other) with paid_at and paid_by filled by the database. Only staff
--     record a payment, only on a completed job, and as a change on its own
--     (it is the one change allowed after a job is closed). Clearing the
--     method marks the job unpaid again. The customer is told when a payment
--     is recorded. Completed jobs from before this migration are marked paid
--     with method 'other' (until now "completed" meant "paid").
--   * Item approval: booking_items.approval is 'pending', 'approved' or
--     'declined'. Items added by the mechanic on a registered customer's job
--     start pending and the customer is notified; the customer approves or
--     declines each one (once). Staff may record a decision made in person
--     or by phone, and items staff add can be marked approved straight away.
--     Guest walk-ins agree at the counter, so their items are always
--     approved. Editing an item's description, quantity or price sends it
--     back to pending. A job cannot be completed while an item is pending,
--     and only approved items count towards the total.
-- Requires parts 1-11.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Columns
-- -----------------------------------------------------------------------------
alter table public.bookings
  add column payment_method text not null default ''
    check (payment_method in ('', 'cash', 'gcash', 'card', 'other')),
  add column paid_at timestamptz,
  add column paid_by uuid references public.profiles (id) on delete set null,
  add constraint bookings_payment_consistent check ((payment_method = '') = (paid_at is null));

create index bookings_paid_by_idx on public.bookings (paid_by);
create index bookings_unpaid_idx on public.bookings (service_date) where status = 'Completed' and payment_method = '';

-- Existing items were added before approvals existed: keep them approved.
alter table public.booking_items
  add column approval text not null default 'approved' check (approval in ('pending', 'approved', 'declined')),
  add column decided_at timestamptz,
  add column decided_by uuid references public.profiles (id) on delete set null;
alter table public.booking_items alter column approval set default 'pending';

create index booking_items_decided_by_idx on public.booking_items (decided_by);

-- Backfill: completed jobs so far were paid at the counter.
-- (The guard trigger skips checks when there is no signed-in user.)
update public.bookings
   set payment_method = 'other', paid_at = updated_at
 where status = 'Completed';

-- -----------------------------------------------------------------------------
-- bookings: who may change what (adds payments and the approval check)
-- -----------------------------------------------------------------------------
create or replace function public.guard_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid         uuid := auth.uid();
  my_role     text;
  actor       text;
  allowed     text[];
  changed     text[];
  bike_odo    integer;
  rescheduled boolean;
  waiting     integer;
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
                     'assigned_mechanic_id', 'service_date', 'time_slot', 'payment_method'];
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

  -- Payments (staff only, by the allowed list): recorded on a completed job,
  -- on their own. updated_at is left alone because it is the completion time.
  if 'payment_method' = any(changed) then
    if changed <> array['payment_method'] then
      raise exception 'Record the payment on its own';
    end if;
    if old.status <> 'Completed' then
      raise exception 'Payments are recorded once the job is completed';
    end if;
    if new.payment_method = '' then
      new.paid_at := null;
      new.paid_by := null;
    elsif old.payment_method = '' then
      new.paid_at := now();
      new.paid_by := uid;
    end if;
    return new;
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
    select count(*) into waiting from public.booking_items where booking_id = new.id and approval = 'pending';
    if waiting > 0 then
      raise exception '% item(s) still waiting for the customer''s approval. Record their answer or remove the items first.', waiting;
    end if;
    if new.final_price is null then
      new.final_price := new.price + coalesce(
        (select sum(qty * unit_price) from public.booking_items where booking_id = new.id and approval = 'approved'), 0);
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
-- bookings: notifications (adds "payment received" for the customer)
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

    if tg_op = 'UPDATE' and old.payment_method = '' and new.payment_method <> '' then
      insert into public.notifications (user_id, booking_id, subject)
      values (
        new.customer_id,
        new.id,
        'Payment received for ' || new.ticket || ': ₱' || to_char(coalesce(new.final_price, new.price), 'FM999,999,990.00')
          || case new.payment_method when 'cash' then ' (cash)' when 'gcash' then ' (GCash)' when 'card' then ' (card)' else '' end
          || '. Thank you!'
      );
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
-- booking_items: who may change what, and the approval state
-- -----------------------------------------------------------------------------
create or replace function public.guard_booking_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid       uuid := auth.uid();
  b         public.bookings%rowtype;
  is_worker boolean;
begin
  -- SQL editor / service role: no checks.
  if uid is null then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' and new.booking_id is distinct from old.booking_id then
    raise exception 'An item cannot be moved to another booking';
  end if;

  select * into b from public.bookings where id = coalesce(new.booking_id, old.booking_id);
  if not found then
    raise exception 'Booking not found';
  end if;
  is_worker := public.is_staff() or b.assigned_mechanic_id = uid;

  if not is_worker then
    -- The booking's customer answering an approval request: approval only, once.
    if tg_op <> 'UPDATE' or b.customer_id is distinct from uid then
      raise exception 'Only the front desk or the assigned mechanic can change parts and labour';
    end if;
    if b.status in ('Completed', 'Cancelled', 'No-show') then
      raise exception 'This job is already closed';
    end if;
    if (to_jsonb(new) - 'approval') is distinct from (to_jsonb(old) - 'approval') then
      raise exception 'You can only approve or decline an item';
    end if;
    if old.approval <> 'pending' then
      raise exception 'You have already answered for this item';
    end if;
    if new.approval not in ('approved', 'declined') then
      raise exception 'Approve or decline the item';
    end if;
    new.decided_at := now();
    new.decided_by := uid;
    return new;
  end if;

  if b.status in ('Completed', 'Cancelled', 'No-show') then
    raise exception 'This job is already closed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  new.description := trim(new.description);
  if tg_op = 'INSERT' then
    new.added_by   := uid;
    new.created_at := now();
  else
    new.added_by   := old.added_by;
    new.created_at := old.created_at;
  end if;

  if b.customer_id is null then
    -- Guest walk-in: agreed at the counter.
    new.approval := 'approved';
  elsif tg_op = 'INSERT' then
    -- Staff may record that the customer agreed in person; anything else waits.
    if not (public.is_staff() and new.approval = 'approved') then
      new.approval := 'pending';
    end if;
  elsif new.approval is distinct from old.approval then
    if not public.is_staff() then
      raise exception 'Only the front desk can answer for the customer';
    end if;
  elsif (new.kind, new.description, new.qty, new.unit_price) is distinct from (old.kind, old.description, old.qty, old.unit_price) then
    -- Changed after the customer saw it: ask again.
    new.approval := 'pending';
  end if;

  if new.approval = 'pending' then
    new.decided_at := null;
    new.decided_by := null;
  elsif tg_op = 'INSERT' or new.approval is distinct from old.approval then
    new.decided_at := now();
    new.decided_by := uid;
  else
    new.decided_at := old.decided_at;
    new.decided_by := old.decided_by;
  end if;
  return new;
end;
$$;

-- AFTER INSERT/UPDATE on booking_items: ask the customer when an item needs
-- their approval, and tell staff and the mechanic when the customer answers.
create or replace function public.after_booking_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b        public.bookings%rowtype;
  customer text;
  label    text := case when new.qty > 1 then new.qty || ' × ' else '' end || new.description
                   || ' (₱' || to_char(new.qty * new.unit_price, 'FM999,999,990.00') || ')';
begin
  select * into b from public.bookings where id = new.booking_id;
  if b.customer_id is null then
    return null;
  end if;

  if new.approval = 'pending'
     and (tg_op = 'INSERT' or old.approval <> 'pending'
          or (new.kind, new.description, new.qty, new.unit_price) is distinct from (old.kind, old.description, old.qty, old.unit_price)) then
    insert into public.notifications (user_id, booking_id, subject)
    values (b.customer_id, b.id, 'Approval needed on ' || b.ticket || ': ' || label || '. Open Status to approve or decline.');
  end if;

  if tg_op = 'UPDATE' and old.approval = 'pending' and new.approval <> 'pending' and new.decided_by = b.customer_id then
    select coalesce(nullif(full_name, ''), email) into customer from public.profiles where id = b.customer_id;
    insert into public.notifications (user_id, booking_id, subject)
    select p.id, b.id, customer || ' ' || new.approval || ' ' || label || ' on ' || b.ticket
    from public.profiles p
    where (p.role = 'staff' or p.id = b.assigned_mechanic_id) and p.id <> b.customer_id;
  end if;
  return null;
end;
$$;

create trigger booking_items_after
  after insert or update on public.booking_items
  for each row execute function public.after_booking_item();

revoke execute on function public.after_booking_item() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security: the booking's customer may update items (the guard
-- limits that to answering an approval request).
-- -----------------------------------------------------------------------------
drop policy "items update" on public.booking_items;

create policy "items update" on public.booking_items
  for update to authenticated
  using (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id
                 and (b.assigned_mechanic_id = (select auth.uid()) or b.customer_id = (select auth.uid())))
  )
  with check (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id
                 and (b.assigned_mechanic_id = (select auth.uid()) or b.customer_id = (select auth.uid())))
  );
