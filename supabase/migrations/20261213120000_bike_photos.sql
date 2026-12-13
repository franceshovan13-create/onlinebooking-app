-- Motorcycle photos
--
--   * motorcycles.photo_path: '' or a file in the PRIVATE "bike-photos" bucket
--     under <owner id>/<file>. Owners upload, replace and remove their bikes'
--     photos from the Garage screen.
--   * Anyone who can read the motorcycle row (owner, staff, the mechanic
--     assigned to one of its jobs) can read its photo through a signed URL:
--     the storage policy checks the motorcycles table, so its RLS decides.
--   * check_motorcycle_photo() only accepts a file that exists in the owner's
--     own folder, so a row can never point at someone else's photo.
--   * delete-account removes the bucket folder (Edge Function change).

-- -----------------------------------------------------------------------------
-- Column
-- -----------------------------------------------------------------------------
alter table public.motorcycles
  add column photo_path text not null default '';

-- -----------------------------------------------------------------------------
-- Trigger: the photo must be the owner's own upload
-- -----------------------------------------------------------------------------
create or replace function public.check_motorcycle_photo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.photo_path := coalesce(new.photo_path, '');
  if new.photo_path = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.photo_path = old.photo_path then
    return new;
  end if;
  if split_part(new.photo_path, '/', 1) <> new.owner_id::text
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'bike-photos' and o.name = new.photo_path) then
    raise exception 'Upload the photo again';
  end if;
  return new;
end;
$$;

revoke execute on function public.check_motorcycle_photo() from public, anon, authenticated;

create trigger motorcycles_photo
  before insert or update of photo_path on public.motorcycles
  for each row execute function public.check_motorcycle_photo();

-- -----------------------------------------------------------------------------
-- Storage: private bike-photos bucket, <owner id>/<file>
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bike-photos', 'bike-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Own folder, or the photo of a motorcycle this user can read (motorcycles RLS).
create policy "bike photos read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bike-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.motorcycles m where m.photo_path = objects.name)
    )
  );

create policy "bike photos insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'bike-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "bike photos delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'bike-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
