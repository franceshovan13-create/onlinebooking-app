-- Discounts: promo codes, senior citizen / PWD, loyalty
--
-- One discount per job, stored on the booking:
--   discount_kind     ''        no discount
--                     'promo'   a promo code (customer enters it when booking,
--                               or staff add it to an open job)
--                     'senior'  senior citizen  } staff only, after checking the
--                     'pwd'     PWD             } ID at the counter
--                     'loyalty' every Nth completed visit (set automatically
--                               when a job is completed and has no other discount)
--   discount_code     the promo code, or the senior / PWD ID number
--   discount_percent  % off the bill (snapshot, so later setting changes don't move it)
--   discount_amount   fixed peso amount off (promo codes)
--   discount_total    pesos taken off, worked out when the job is completed:
--                     (services + approved parts/labour) * percent + amount,
--                     never more than the bill. final_price defaults to the bill
--                     minus this, so receipts, reports and online payment use it.
--
-- Loyalty (shop_settings.loyalty_every / loyalty_percent): a registered
-- customer's job gets the reward when they already have loyalty_every - 1
-- completed visits since their last reward. If that job already has another
-- discount, the reward waits for the next one (discounts never stack).
--
-- promo_codes are managed by staff (Services tab). Customers never read the
-- table; check_promo() validates one code for the booking screen.

-- -----------------------------------------------------------------------------
-- Settings
-- -----------------------------------------------------------------------------
alter table public.shop_settings
  add column loyalty_every      integer      not null default 0  check (loyalty_every = 0 or loyalty_every between 2 and 20),
  add column loyalty_percent    numeric(5,2) not null default 10 check (loyalty_percent between 0 and 100),
  add column senior_pwd_percent numeric(5,2) not null default 20 check (senior_pwd_percent between 0 and 100);

-- -----------------------------------------------------------------------------
-- Promo codes
-- -----------------------------------------------------------------------------
create table public.promo_codes (
  code              text primary key check (code ~ '^[A-Z0-9-]{3,20}$'),
  description       text not null default '' check (char_length(description) <= 80),
  percent_off       numeric(5,2)  check (percent_off > 0 and percent_off <= 100),
  amount_off        numeric(10,2) check (amount_off > 0),
  starts_on         date,
  ends_on           date,
  max_uses          integer check (max_uses > 0),
  once_per_customer boolean not null default true,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  check ((percent_off is null) <> (amount_off is null)),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

alter table public.promo_codes enable row level security;

create policy "promos staff read" on public.promo_codes
  for select to authenticated using ((select public.is_staff()));
create policy "promos staff insert" on public.promo_codes
  for insert to authenticated with check ((select public.is_staff()));
create policy "promos staff update" on public.promo_codes
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "promos staff delete" on public.promo_codes
  for delete to authenticated using ((select public.is_staff()));

revoke all on public.promo_codes from anon;
grant  select, insert, update, delete on public.promo_codes to authenticated;
grant  all on public.promo_codes to service_role;

create trigger promo_codes_audit
  after insert or update or delete on public.promo_codes
  for each row execute function public.audit_row();

-- -----------------------------------------------------------------------------
-- Booking columns
-- -----------------------------------------------------------------------------
alter table public.bookings
  add column discount_kind    text          not null default '' check (discount_kind in ('', 'promo', 'senior', 'pwd', 'loyalty')),
  add column discount_code    text          not null default '' check (char_length(discount_code) <= 40),
  add column discount_percent numeric(5,2)  not null default 0 check (discount_percent between 0 and 100),
  add column discount_amount  numeric(10,2) not null default 0 check (discount_amount >= 0),
  add column discount_total   numeric(10,2) check (discount_total >= 0);

create index bookings_promo_idx on public.bookings (discount_code) where discount_kind = 'promo';
create index bookings_loyalty_idx on public.bookings (customer_id, updated_at) where status = 'Completed';

-- -----------------------------------------------------------------------------
-- Promo validation
-- -----------------------------------------------------------------------------
-- The terms of a promo code, or an error saying why it can't be used.
-- for_customer: the booking's customer (null for a guest walk-in);
-- exclude: the booking being changed (so it doesn't count against itself).
create or replace function public.promo_terms(p_code text, for_customer uuid, exclude uuid default null,
                                              out percent_off numeric, out amount_off numeric, out description text)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  p    public.promo_codes%rowtype;
  used integer;
begin
  select * into p from public.promo_codes where code = upper(trim(coalesce(p_code, '')));
  if not found or not p.active then
    raise exception 'That promo code is not valid';
  end if;
  if p.starts_on is not null and public.shop_today() < p.starts_on then
    raise exception 'That promo code starts on %', to_char(p.starts_on, 'Mon FMDD');
  end if;
  if p.ends_on is not null and public.shop_today() > p.ends_on then
    raise exception 'That promo code has expired';
  end if;

  perform pg_advisory_xact_lock(hashtext('promo:' || p.code));
  if p.max_uses is not null then
    select count(*) into used from public.bookings
     where discount_kind = 'promo' and discount_code = p.code
       and status not in ('Cancelled', 'No-show') and id is distinct from exclude;
    if used >= p.max_uses then
      raise exception 'That promo code has been fully used';
    end if;
  end if;
  if p.once_per_customer and for_customer is not null and exists (
    select 1 from public.bookings
     where discount_kind = 'promo' and discount_code = p.code and customer_id = for_customer
       and status not in ('Cancelled', 'No-show') and id is distinct from exclude
  ) then
    raise exception 'You have already used that promo code';
  end if;

  percent_off := p.percent_off;
  amount_off  := p.amount_off;
  description := p.description;
end;
$$;
revoke execute on function public.promo_terms(text, uuid, uuid) from public, anon, authenticated;

-- Booking screen: check a code before booking (the booking itself checks again).
create or replace function public.check_promo(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select * into t from public.promo_terms(p_code, auth.uid(), null);
  return jsonb_build_object('code', upper(trim(p_code)), 'percent_off', t.percent_off, 'amount_off', t.amount_off, 'description', t.description);
end;
$$;
revoke execute on function public.check_promo(text) from public, anon;
grant  execute on function public.check_promo(text) to authenticated;

-- Fills discount_percent / discount_amount from discount_kind + discount_code.
-- Used when booking and when staff change the discount on an open job.
create or replace function public.apply_discount_terms(b public.bookings, by_staff boolean)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
begin
  b.discount_kind    := coalesce(b.discount_kind, '');
  b.discount_code    := upper(trim(coalesce(b.discount_code, '')));
  b.discount_percent := 0;
  b.discount_amount  := 0;
  b.discount_total   := null;
  if b.discount_kind = '' and b.discount_code <> '' then
    b.discount_kind := 'promo';
  end if;

  if b.discount_kind = '' then
    b.discount_code := '';
  elsif b.discount_kind = 'promo' then
    select * into t from public.promo_terms(b.discount_code, b.customer_id, b.id);
    b.discount_percent := coalesce(t.percent_off, 0);
    b.discount_amount  := coalesce(t.amount_off, 0);
  elsif b.discount_kind in ('senior', 'pwd') then
    if not by_staff then
      raise exception 'Senior citizen and PWD discounts are given at the shop when you show your ID';
    end if;
    if char_length(b.discount_code) < 4 then
      raise exception 'Enter the % ID number', case b.discount_kind when 'senior' then 'senior citizen' else 'PWD' end;
    end if;
    select coalesce(max(senior_pwd_percent), 20) into b.discount_percent from public.shop_settings;
  else
    raise exception 'The loyalty reward is applied automatically when the job is completed';
  end if;
  return b;
end;
$$;
revoke execute on function public.apply_discount_terms(public.bookings, boolean) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- prepare_booking: same as before, plus the discount
-- -----------------------------------------------------------------------------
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

  new := public.apply_discount_terms(new, by_staff);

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
-- guard_booking_update: same as before, plus
--   * staff may change discount_kind / discount_code on an open job;
--   * on completion the loyalty reward and discount_total are worked out and
--     final_price defaults to the bill minus the discount.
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
  subtotal    numeric;
  every_n     integer;
  reward_pct  numeric;
  last_reward timestamptz;
  visits      integer;
begin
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
                     'assigned_mechanic_id', 'service_date', 'time_slot', 'payment_method',
                     'discount_kind', 'discount_code'];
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

  if 'discount_kind' = any(changed) or 'discount_code' = any(changed) then
    if new.status is distinct from old.status then
      raise exception 'Change the discount or the status, not both at once';
    end if;
    new := public.apply_discount_terms(new, true);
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
    select odometer into bike_odo from public.motorcycles where id = new.motorcycle_id;
    if new.final_odometer < bike_odo then
      raise exception 'Final odometer cannot be lower than the current reading (% km)', bike_odo;
    end if;
    select count(*) into waiting from public.booking_items where booking_id = new.id and approval = 'pending';
    if waiting > 0 then
      raise exception '% item(s) still waiting for the customer''s approval. Record their answer or remove the items first.', waiting;
    end if;

    subtotal := new.price + coalesce(
      (select sum(qty * unit_price) from public.booking_items where booking_id = new.id and approval = 'approved'), 0);

    -- Loyalty reward: the Nth completed visit since the last reward.
    if new.discount_kind = '' and new.customer_id is not null then
      select coalesce(max(loyalty_every), 0), coalesce(max(loyalty_percent), 0) into every_n, reward_pct from public.shop_settings;
      if every_n >= 2 and reward_pct > 0 then
        select max(updated_at) into last_reward from public.bookings
         where customer_id = new.customer_id and status = 'Completed' and discount_kind = 'loyalty';
        select count(*) into visits from public.bookings
         where customer_id = new.customer_id and status = 'Completed' and id <> new.id
           and (last_reward is null or updated_at > last_reward);
        if visits >= every_n - 1 then
          new.discount_kind    := 'loyalty';
          new.discount_code    := '';
          new.discount_percent := reward_pct;
          new.discount_amount  := 0;
        end if;
      end if;
    end if;

    new.discount_total := case
      when new.discount_kind = '' then 0
      else least(subtotal, round(subtotal * new.discount_percent / 100, 2) + new.discount_amount)
    end;
    if new.final_price is null then
      new.final_price := subtotal - new.discount_total;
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
-- delete_account_data: same as before, and senior / PWD ID numbers are
-- removed from the anonymised jobs.
-- -----------------------------------------------------------------------------
create or replace function public.delete_account_data(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.profiles%rowtype;
  who text;
begin
  select * into p from public.profiles where id = target for update;
  if not found then
    raise exception 'Account not found';
  end if;
  who := coalesce(nullif(p.full_name, ''), p.email);

  if p.role = 'staff' then
    raise exception 'Staff accounts cannot be deleted from the app. Ask the shop owner.';
  end if;
  if exists (select 1 from public.bookings where customer_id = target and status in ('In Progress', 'Delayed')) then
    raise exception 'Your motorcycle is still being repaired. You can delete your account once the job is finished and paid.';
  end if;
  if exists (select 1 from public.bookings where customer_id = target and status = 'Completed' and payment_method = '') then
    raise exception 'You have a repair that is not paid yet. Please settle it first, then delete your account.';
  end if;
  if exists (select 1 from public.bookings where assigned_mechanic_id = target and status in ('Pending', 'In Progress', 'Delayed')) then
    raise exception 'You still have open jobs assigned to you. Ask the front desk to reassign them first.';
  end if;

  -- Tell the front desk about upcoming bookings that are being cancelled.
  insert into public.notifications (user_id, booking_id, subject)
  select s.id, b.id, who || ' deleted their account; booking ' || b.ticket || ' ('
         || to_char(b.service_date, 'Mon FMDD') || ', ' || b.time_slot || ') was cancelled'
  from public.bookings b
  cross join public.profiles s
  where b.customer_id = target and b.status = 'Pending' and s.role = 'staff';

  update public.bookings
     set status = 'Cancelled', cancel_reason = 'Customer deleted their account'
   where customer_id = target and status = 'Pending';

  -- Keep past jobs for the shop's records, without the person.
  update public.bookings b
     set walk_in_name  = 'Deleted account',
         walk_in_phone = '',
         walk_in_bike  = left(m.model, 60),
         walk_in_plate = left(m.plate, 15),
         notes         = '',
         discount_code = case when b.discount_kind in ('senior', 'pwd') then '' else b.discount_code end,
         customer_id   = null,
         motorcycle_id = null
    from public.motorcycles m
   where m.id = b.motorcycle_id and b.customer_id = target;

  delete from public.booking_messages where sender_id = target;
end;
$$;

-- -----------------------------------------------------------------------------
-- audit_row: same as before; promo codes are identified by their code.
-- -----------------------------------------------------------------------------
create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o     jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n     jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  rec   jsonb := coalesce(n, o);
  skip  text[] := coalesce(tg_argv::text[], '{}');
  diff  jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k.key, jsonb_build_array(o -> k.key, n -> k.key)), '{}'::jsonb)
      into diff
      from jsonb_object_keys(n) as k(key)
     where (o -> k.key) is distinct from (n -> k.key)
       and not (k.key = any (skip));
    if diff = '{}'::jsonb then
      return null;
    end if;
  else
    diff := rec - skip;
  end if;

  insert into public.audit_log (table_name, row_id, booking_id, actor_id, action, changes)
  values (
    tg_table_name,
    coalesce(rec ->> 'id', rec ->> 'day', rec ->> 'code', ''),
    case tg_table_name
      when 'bookings'      then (rec ->> 'id')::uuid
      when 'booking_items' then (rec ->> 'booking_id')::uuid
    end,
    (select id from public.profiles where id = auth.uid()),
    lower(tg_op),
    diff
  );
  return null;
end;
$$;
