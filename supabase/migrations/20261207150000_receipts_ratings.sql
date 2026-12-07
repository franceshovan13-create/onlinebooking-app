-- =============================================================================
-- Part 7: itemised receipts (parts and labour) and customer ratings
--
-- Apply together with the matching app update. The old app keeps working (it
-- does not read the new tables).
--
--   * booking_items: extra parts and labour on a job, added by staff or the
--     assigned mechanic while the job is open. The receipt total is the
--     booked service price plus these items; staff can still enter a
--     different final price (shown on the receipt as an adjustment).
--     Customers see the items on their status page and receipt.
--   * booking_reviews: one 1-5 star rating (and optional comment) per
--     completed booking, written by its customer. Ratings cannot be edited.
--     Staff and the assigned mechanic are notified.
-- Requires parts 1-6.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.booking_items (
  id          uuid          primary key default gen_random_uuid(),
  booking_id  uuid          not null references public.bookings (id) on delete cascade,
  kind        text          not null check (kind in ('part', 'labour')),
  description text          not null check (char_length(description) between 2 and 80),
  qty         integer       not null default 1 check (qty between 1 and 99),
  unit_price  numeric(10,2) not null check (unit_price >= 0 and unit_price <= 100000),
  added_by    uuid          references public.profiles (id) on delete set null,  -- filled by guard_booking_item()
  created_at  timestamptz   not null default now()
);

create index booking_items_booking_idx  on public.booking_items (booking_id, created_at);
create index booking_items_added_by_idx on public.booking_items (added_by);

create table public.booking_reviews (
  booking_id  uuid        primary key references public.bookings (id) on delete cascade,
  customer_id uuid        not null default auth.uid() references public.profiles (id) on delete cascade,  -- set by prepare_review()
  rating      smallint    not null check (rating between 1 and 5),
  comment     text        not null default '' check (char_length(comment) <= 500),
  created_at  timestamptz not null default now()
);

create index booking_reviews_customer_idx on public.booking_reviews (customer_id);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
-- BEFORE INSERT/UPDATE/DELETE on booking_items: only staff or the assigned
-- mechanic, only while the job is still open (not completed, cancelled or a
-- no-show), and an item never moves to another booking.
create or replace function public.guard_booking_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b   public.bookings%rowtype;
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
  if not (public.is_staff() or b.assigned_mechanic_id = uid) then
    raise exception 'Only the front desk or the assigned mechanic can change parts and labour';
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
  return new;
end;
$$;

create trigger booking_items_guard
  before insert or update or delete on public.booking_items
  for each row execute function public.guard_booking_item();

-- BEFORE INSERT on booking_reviews: the booking's own customer, once it is
-- completed. The primary key allows one review per booking.
create or replace function public.prepare_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b   public.bookings%rowtype;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  select * into b from public.bookings where id = new.booking_id;
  if not found or b.customer_id is distinct from uid then
    raise exception 'You can only rate your own bookings';
  end if;
  if b.status <> 'Completed' then
    raise exception 'You can rate a service once it is completed';
  end if;

  new.customer_id := uid;
  new.comment     := trim(coalesce(new.comment, ''));
  new.created_at  := now();
  return new;
end;
$$;

create trigger booking_reviews_prepare
  before insert on public.booking_reviews
  for each row execute function public.prepare_review();

-- AFTER INSERT on booking_reviews: tell every staff account and the assigned
-- mechanic (if any) about the new rating.
create or replace function public.after_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b        public.bookings%rowtype;
  customer text;
  msg      text;
begin
  select * into b from public.bookings where id = new.booking_id;
  select coalesce(nullif(full_name, ''), email) into customer from public.profiles where id = new.customer_id;
  msg := customer || ' rated ' || b.ticket || ' (' || b.service_title || ') ' || new.rating || '/5'
         || case when new.comment <> '' then ': ' || left(new.comment, 120) else '' end;

  insert into public.notifications (user_id, booking_id, subject)
  select p.id, b.id, msg
  from public.profiles p
  where (p.role = 'staff' or p.id = b.assigned_mechanic_id) and p.id <> new.customer_id;
  return null;
end;
$$;

create trigger booking_reviews_after
  after insert on public.booking_reviews
  for each row execute function public.after_review();

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke execute on function public.guard_booking_item() from public, anon, authenticated;
revoke execute on function public.prepare_review()     from public, anon, authenticated;
revoke execute on function public.after_review()       from public, anon, authenticated;

revoke all on public.booking_items, public.booking_reviews from anon;
grant  all on public.booking_items, public.booking_reviews to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.booking_items   enable row level security;
alter table public.booking_reviews enable row level security;

-- booking_items: readable by whoever can read the booking; written by staff
-- and the assigned mechanic (guard_booking_item() checks the job is open).
create policy "items read" on public.booking_items
  for select to authenticated
  using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_items.booking_id
        and (b.customer_id = (select auth.uid())
             or b.assigned_mechanic_id = (select auth.uid())
             or (select public.is_staff()))
    )
  );

create policy "items write" on public.booking_items
  for all to authenticated
  using (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  )
  with check (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  );

-- booking_reviews: the customer reads and adds their own; staff read all;
-- mechanics read reviews of their jobs. No updates or deletes.
create policy "reviews read" on public.booking_reviews
  for select to authenticated
  using (
    customer_id = (select auth.uid())
    or (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_reviews.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  );

create policy "reviews insert own" on public.booking_reviews
  for insert to authenticated
  with check (customer_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Realtime (useAppData.ts refreshes on changes)
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table public.booking_items, public.booking_reviews;
