-- Job photos
--
--   * Staff and the assigned mechanic attach photos to a job: the bike when
--     it came in ("before"), the finished work ("after"), or a worn part
--     ("issue"). A photo can be linked to an extra part/labour line so the
--     customer sees it next to the approval request.
--   * Files live in the PRIVATE "job-photos" bucket under <booking id>/<file>.
--     Anyone who can read the booking (customer, assigned mechanic, staff) can
--     read its photos through signed URLs; only staff and the assigned
--     mechanic upload or delete them, and not on cancelled / no-show jobs.
--   * booking_photos holds one row per file. prepare_booking_photo() sets the
--     uploader and checks the path and the linked item.

-- -----------------------------------------------------------------------------
-- Helpers (security definer so storage policies can use them cheaply)
-- -----------------------------------------------------------------------------
create or replace function public.can_read_booking(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bookings b
    where b.id = target
      and (b.customer_id = auth.uid() or b.assigned_mechanic_id = auth.uid() or public.is_staff())
  );
$$;

-- Staff, or the mechanic assigned to the job; never on a cancelled / no-show job.
create or replace function public.can_photo_booking(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bookings b
    where b.id = target
      and b.status not in ('Cancelled', 'No-show')
      and (public.is_staff() or b.assigned_mechanic_id = auth.uid())
  );
$$;

-- The booking id at the start of a storage path, or null when it is not a uuid.
create or replace function public.photo_booking_id(path text)
returns uuid
language plpgsql
immutable
set search_path = public
as $$
begin
  return split_part(path, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

revoke execute on function public.can_read_booking(uuid), public.can_photo_booking(uuid) from public, anon;
grant  execute on function public.can_read_booking(uuid), public.can_photo_booking(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Table
-- -----------------------------------------------------------------------------
create table public.booking_photos (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  item_id     uuid references public.booking_items (id) on delete set null,
  path        text not null unique,
  kind        text not null default 'issue' check (kind in ('before', 'after', 'issue')),
  caption     text not null default '' check (char_length(caption) <= 120),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index booking_photos_booking_idx on public.booking_photos (booking_id, created_at);
create index booking_photos_item_idx on public.booking_photos (item_id) where item_id is not null;
create index booking_photos_uploader_idx on public.booking_photos (uploaded_by);

alter table public.booking_photos enable row level security;

create policy "photos read" on public.booking_photos
  for select to authenticated
  using ((select public.can_read_booking(booking_id)));

create policy "photos insert" on public.booking_photos
  for insert to authenticated
  with check ((select public.can_photo_booking(booking_id)));

create policy "photos delete" on public.booking_photos
  for delete to authenticated
  using ((select public.can_photo_booking(booking_id)));

revoke all on public.booking_photos from anon;
grant  select, insert, delete on public.booking_photos to authenticated;
grant  all on public.booking_photos to service_role;

create or replace function public.prepare_booking_photo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.photo_booking_id(new.path) is distinct from new.booking_id then
    raise exception 'The photo must be stored under its booking';
  end if;
  if new.item_id is not null
     and not exists (select 1 from public.booking_items where id = new.item_id and booking_id = new.booking_id) then
    raise exception 'That item is not on this job';
  end if;
  new.caption     := trim(coalesce(new.caption, ''));
  new.uploaded_by := auth.uid();
  new.created_at  := now();
  return new;
end;
$$;
revoke execute on function public.prepare_booking_photo() from public, anon, authenticated;

create trigger booking_photos_prepare
  before insert on public.booking_photos
  for each row execute function public.prepare_booking_photo();

-- Keep at most 12 photos per job.
create or replace function public.limit_booking_photos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('photos:' || new.booking_id::text));
  if (select count(*) from public.booking_photos where booking_id = new.booking_id) >= 12 then
    raise exception 'A job can have up to 12 photos. Remove one first.';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_booking_photos() from public, anon, authenticated;

create trigger booking_photos_limit
  before insert on public.booking_photos
  for each row execute function public.limit_booking_photos();

alter publication supabase_realtime add table public.booking_photos;

-- -----------------------------------------------------------------------------
-- Storage: private bucket, <booking id>/<file>
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "job photos read" on storage.objects
  for select to authenticated
  using (bucket_id = 'job-photos' and (select public.can_read_booking(public.photo_booking_id(name))));

create policy "job photos insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'job-photos' and (select public.can_photo_booking(public.photo_booking_id(name))));

create policy "job photos delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'job-photos' and (select public.can_photo_booking(public.photo_booking_id(name))));
