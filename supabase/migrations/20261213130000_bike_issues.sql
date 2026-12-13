-- Motorcycle issues & diagnostics
--
--   * bike_issues: one row per problem on a motorcycle.
--       source 'rider' = a concern the owner reported from the Garage
--              'shop'  = a finding logged by staff or a mechanic
--       status 'open' (Needs attention) -> 'scheduled' (linked to a booking)
--              -> 'resolved'; 'resolved' can be reopened.
--   * Anyone who can read the motorcycle (owner, staff, mechanic assigned to
--     one of its jobs) can read its issues: the policies check the motorcycles
--     table, so its RLS decides.
--   * prepare_bike_issue() sets the author and source on insert;
--     guard_bike_issue() limits what each side may change:
--       - a rider issue's text, category and photo: its owner (or staff);
--       - a shop finding's text, category and photo: staff or a mechanic;
--       - status: anyone who can read the issue (the owner marks a finding
--         resolved or books it), with 'scheduled' only for an open booking on
--         the same motorcycle.
--   * sync_bike_issues() (after a booking's status changes): completing the
--     booking resolves its scheduled issues; cancelling it or a no-show puts
--     them back to open.
--   * Photos live in the private bike-photos bucket in the uploader's own
--     folder (<user id>/<file>, the folder delete-account clears). The read
--     policy now also lets anyone who can read an issue read its photo.

-- -----------------------------------------------------------------------------
-- Table
-- -----------------------------------------------------------------------------
create table public.bike_issues (
  id            uuid primary key default gen_random_uuid(),
  motorcycle_id uuid not null references public.motorcycles (id) on delete cascade,
  source        text not null default 'rider' check (source in ('rider', 'shop')),
  category      text not null default 'other'
                check (category in ('engine', 'brakes', 'tires', 'electrical', 'fluids', 'chain', 'other')),
  title         text not null check (char_length(title) between 2 and 80),
  details       text not null default '' check (char_length(details) <= 500),
  status        text not null default 'open' check (status in ('open', 'scheduled', 'resolved')),
  photo_path    text not null default '',
  booking_id    uuid references public.bookings (id) on delete set null,
  reported_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  resolved_at   timestamptz
);

create index bike_issues_motorcycle_idx on public.bike_issues (motorcycle_id, created_at desc);
create index bike_issues_booking_idx    on public.bike_issues (booking_id) where booking_id is not null;
create index bike_issues_reporter_idx   on public.bike_issues (reported_by);

alter table public.bike_issues enable row level security;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
-- The photo must be '' or a file the signed-in user uploaded to their own folder.
create or replace function public.check_issue_photo(path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(path, '') = '' then
    return;
  end if;
  if split_part(path, '/', 1) <> coalesce(auth.uid()::text, '')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'bike-photos' and o.name = path) then
    raise exception 'Upload the photo again';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- BEFORE INSERT: author, source and a clean starting state
-- -----------------------------------------------------------------------------
create or replace function public.prepare_bike_issue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid   uuid := auth.uid();
  owner uuid;
begin
  if uid is null then
    return new; -- service role / SQL editor
  end if;
  select m.owner_id into owner from public.motorcycles m where m.id = new.motorcycle_id;
  if owner is null then
    raise exception 'Motorcycle not found';
  end if;

  new.reported_by := uid;
  new.source      := case when owner = uid then 'rider' else 'shop' end;
  new.status      := 'open';
  new.booking_id  := null;
  new.resolved_at := null;
  new.title       := btrim(new.title);
  new.details     := btrim(coalesce(new.details, ''));
  new.photo_path  := coalesce(new.photo_path, '');
  new.created_at  := now();
  new.updated_at  := now();
  perform public.check_issue_photo(new.photo_path);
  return new;
end;
$$;

create trigger bike_issues_prepare
  before insert on public.bike_issues
  for each row execute function public.prepare_bike_issue();

-- -----------------------------------------------------------------------------
-- BEFORE UPDATE: who may change what, and the status moves
-- -----------------------------------------------------------------------------
create or replace function public.guard_bike_issue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid      uuid := auth.uid();
  owner    uuid;
  staff    boolean;
  is_owner boolean;
  b        public.bookings%rowtype;
begin
  -- sync_bike_issues() (booking completed / cancelled) and the service role
  if uid is null or pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.motorcycle_id is distinct from old.motorcycle_id
     or new.source is distinct from old.source
     or new.reported_by is distinct from old.reported_by
     or new.created_at is distinct from old.created_at then
    raise exception 'This change is not allowed';
  end if;

  select m.owner_id into owner from public.motorcycles m where m.id = old.motorcycle_id;
  staff    := public.is_staff();
  is_owner := owner = uid;

  -- Content: rider issues belong to the owner, findings to the shop.
  if new.title is distinct from old.title
     or new.details is distinct from old.details
     or new.category is distinct from old.category
     or new.photo_path is distinct from old.photo_path then
    if not (staff or (old.source = 'rider' and is_owner) or (old.source = 'shop' and not is_owner)) then
      raise exception 'Only the person who logged this can edit it';
    end if;
    new.title   := btrim(new.title);
    new.details := btrim(coalesce(new.details, ''));
    if new.photo_path is distinct from old.photo_path then
      perform public.check_issue_photo(new.photo_path);
    end if;
  end if;

  -- Status
  if new.status = 'scheduled' then
    if new.booking_id is null then
      raise exception 'Book a service to schedule this issue';
    end if;
    if new.booking_id is distinct from old.booking_id or old.status <> 'scheduled' then
      select * into b from public.bookings where id = new.booking_id;
      if not found
         or b.motorcycle_id is distinct from old.motorcycle_id
         or b.status not in ('Pending', 'In Progress', 'Delayed')
         or not (b.customer_id = uid or staff or b.assigned_mechanic_id = uid) then
        raise exception 'That booking cannot be linked to this issue';
      end if;
    end if;
    new.resolved_at := null;
  elsif new.status = 'open' then
    new.booking_id  := null;
    new.resolved_at := null;
  elsif new.status = 'resolved' then
    if old.status <> 'resolved' then
      new.resolved_at := now();
    end if;
    -- keeps booking_id: the job that fixed it
    if new.booking_id is distinct from old.booking_id then
      raise exception 'This change is not allowed';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger bike_issues_guard
  before update on public.bike_issues
  for each row execute function public.guard_bike_issue();

-- -----------------------------------------------------------------------------
-- AFTER UPDATE OF status ON bookings: keep linked issues in step
-- -----------------------------------------------------------------------------
create or replace function public.sync_bike_issues()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = old.status then
    return null;
  end if;
  if new.status = 'Completed' then
    update public.bike_issues
       set status = 'resolved', resolved_at = now(), updated_at = now()
     where booking_id = new.id and status = 'scheduled';
  elsif new.status in ('Cancelled', 'No-show') then
    update public.bike_issues
       set status = 'open', booking_id = null, updated_at = now()
     where booking_id = new.id and status = 'scheduled';
  end if;
  return null;
end;
$$;

create trigger bookings_sync_issues
  after update of status on public.bookings
  for each row execute function public.sync_bike_issues();

revoke execute on function public.check_issue_photo(text)  from public, anon, authenticated;
revoke execute on function public.prepare_bike_issue()    from public, anon, authenticated;
revoke execute on function public.guard_bike_issue()      from public, anon, authenticated;
revoke execute on function public.sync_bike_issues()      from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Policies
-- -----------------------------------------------------------------------------
-- Read / add / update: anyone who can read the motorcycle (motorcycles RLS).
create policy "bike issues read" on public.bike_issues
  for select to authenticated
  using (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id));

create policy "bike issues insert" on public.bike_issues
  for insert to authenticated
  with check (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id));

create policy "bike issues update" on public.bike_issues
  for update to authenticated
  using (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id))
  with check (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id));

-- Delete: the author, or staff.
create policy "bike issues delete" on public.bike_issues
  for delete to authenticated
  using (reported_by = (select auth.uid()) or (select public.is_staff()));

grant select, insert, update, delete on public.bike_issues to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: issue photos are readable by whoever can read the issue
-- -----------------------------------------------------------------------------
drop policy if exists "bike photos read" on storage.objects;
create policy "bike photos read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bike-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.motorcycles m where m.photo_path = objects.name)
      or exists (select 1 from public.bike_issues i where i.photo_path = objects.name)
    )
  );
