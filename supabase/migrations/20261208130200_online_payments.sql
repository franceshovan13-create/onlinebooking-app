-- =============================================================================
-- Part 15: online payment (PayMongo: GCash, Maya, card)
--
--   * The customer pays a completed, unpaid job from the app. The
--     create-payment Edge Function opens a PayMongo checkout session
--     (payment_sessions row); the paymongo-webhook Edge Function confirms it
--     and calls record_online_payment(), which marks the booking paid
--     (payment_method gcash / maya / card, payment_ref = PayMongo payment id).
--   * payment_method may now also be 'maya' (staff can record Maya at the
--     counter too).
--   * A payment made online cannot be marked unpaid from the app (refunds go
--     through the PayMongo dashboard).
--   * guard_booking_update(): changes made without a signed-in user (online
--     payments, account deletion, SQL editor) no longer move updated_at on a
--     closed job, since updated_at is its completion time.
--   * Staff are notified of online payments, and of an online payment on a
--     job that was already marked paid (refund needed).
-- Secrets for the Edge Functions: PAYMONGO_SECRET_KEY, PAYMONGO_WEBHOOK_SECRET.
-- Requires parts 1-14.
-- =============================================================================

alter table public.bookings drop constraint bookings_payment_method_check;
alter table public.bookings
  add constraint bookings_payment_method_check check (payment_method in ('', 'cash', 'gcash', 'maya', 'card', 'other')),
  add column payment_ref text not null default '';  -- PayMongo payment id when paid online

-- One row per PayMongo checkout session. Written by the Edge Functions
-- (service role) only.
create table public.payment_sessions (
  id           text          primary key,  -- PayMongo checkout session id (cs_...)
  booking_id   uuid          not null references public.bookings (id) on delete cascade,
  customer_id  uuid          references public.profiles (id) on delete set null,
  amount       numeric(10,2) not null check (amount > 0),
  status       text          not null default 'open' check (status in ('open', 'paid')),
  payment_id   text          not null default '',
  method       text          not null default '',
  created_at   timestamptz   not null default now(),
  paid_at      timestamptz
);

create index payment_sessions_booking_idx  on public.payment_sessions (booking_id);
create index payment_sessions_customer_idx on public.payment_sessions (customer_id);

alter table public.payment_sessions enable row level security;
revoke all on public.payment_sessions from anon, authenticated;
grant select on public.payment_sessions to authenticated;
grant all on public.payment_sessions to service_role;

create policy "payment sessions read" on public.payment_sessions
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));

-- -----------------------------------------------------------------------------
-- record_online_payment(): called by the paymongo-webhook Edge Function.
-- Idempotent (PayMongo may send the same event more than once).
-- -----------------------------------------------------------------------------
create or replace function public.record_online_payment(session_id text, pay_id text, pay_method text, paid_amount numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s     public.payment_sessions%rowtype;
  b     public.bookings%rowtype;
  m     text := case pay_method when 'gcash' then 'gcash' when 'paymaya' then 'maya' when 'card' then 'card' else 'other' end;
  label text;
begin
  select * into s from public.payment_sessions where id = session_id for update;
  if not found then
    raise exception 'Unknown checkout session %', session_id;
  end if;
  if s.status = 'paid' then
    return;
  end if;

  update public.payment_sessions
     set status = 'paid', payment_id = coalesce(pay_id, ''), method = m, paid_at = now()
   where id = session_id;

  select * into b from public.bookings where id = s.booking_id for update;
  label := b.ticket || ': ₱' || to_char(paid_amount, 'FM999,999,990.00')
           || case m when 'gcash' then ' by GCash' when 'maya' then ' by Maya' when 'card' then ' by card' else '' end;

  if b.payment_method <> '' then
    -- Paid twice (at the counter and online): staff refund one of them.
    insert into public.notifications (user_id, booking_id, subject)
    select p.id, b.id, 'Online payment received for ' || label || ', but the job was already marked paid. Refund one payment in PayMongo.'
    from public.profiles p where p.role = 'staff';
    return;
  end if;

  update public.bookings
     set payment_method = m, paid_at = now(), paid_by = null, payment_ref = coalesce(pay_id, '')
   where id = b.id;

  insert into public.notifications (user_id, booking_id, subject)
  select p.id, b.id, 'Paid online: ' || label
  from public.profiles p where p.role = 'staff';
end;
$$;

revoke execute on function public.record_online_payment(text, text, text, numeric) from public, anon, authenticated;
grant  execute on function public.record_online_payment(text, text, text, numeric) to service_role;

-- -----------------------------------------------------------------------------
-- bookings: who may change what (part 12, plus: updated_at stays on closed
-- jobs for system changes, and online payments cannot be undone in the app)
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
  -- SQL editor / service role / cron: no checks. updated_at is a closed job's
  -- completion time, so it only moves while the job is open or its status changes.
  if uid is null then
    if old.status in ('Completed', 'Cancelled', 'No-show') and new.status = old.status then
      new.updated_at := old.updated_at;
    else
      new.updated_at := now();
    end if;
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
      if old.payment_ref <> '' then
        raise exception 'This job was paid online. Refunds are made in the PayMongo dashboard.';
      end if;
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
-- bookings: notifications (part 12, plus the Maya label and "paid online")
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
          || case new.payment_method when 'cash' then ' (cash)' when 'gcash' then ' (GCash)' when 'maya' then ' (Maya)' when 'card' then ' (card)' else '' end
          || case when new.payment_ref <> '' then ', paid online' else '' end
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
