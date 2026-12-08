-- =============================================================================
-- Part 16: profile photos and account deletion
--
--   * Profile photos live in the public "avatars" Storage bucket, one folder
--     per user (<user id>/<file>). Users upload, replace and remove only their
--     own files; profiles.avatar_path points at the current photo and is set
--     with update_my_avatar().
--   * Account deletion (Data Privacy Act / App Store rule): the
--     delete-account Edge Function calls delete_account_data() and then
--     deletes the login. It is refused for staff accounts, while a repair is
--     in progress, while a completed job is unpaid, and for a mechanic who
--     still has open jobs. Upcoming bookings are cancelled (staff are told).
--     Past jobs stay in the shop's records (sales reports, BIR) but no longer
--     point to the person: they become "Deleted account" entries with only
--     the motorcycle model and plate. The person's notes, messages, ratings,
--     motorcycles, notifications and waitlist entries are deleted.
-- Requires parts 1-15.
-- =============================================================================

alter table public.profiles
  add column avatar_path text not null default ''
    check (avatar_path = '' or avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$');

create or replace function public.update_my_avatar(new_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  new_path := coalesce(new_path, '');
  if new_path <> '' and split_part(new_path, '/', 1) <> auth.uid()::text then
    raise exception 'That photo does not belong to you';
  end if;
  update public.profiles set avatar_path = new_path where id = auth.uid();
end;
$$;

revoke execute on function public.update_my_avatar(text) from public, anon;
grant  execute on function public.update_my_avatar(text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Storage: public bucket, users write only inside their own folder
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars insert own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- delete_account_data(): service role only (called by the delete-account
-- Edge Function, which then deletes the auth user; that cascades to the
-- profile, motorcycles, notifications, ratings and waitlist entries).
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
         customer_id   = null,
         motorcycle_id = null
    from public.motorcycles m
   where m.id = b.motorcycle_id and b.customer_id = target;

  delete from public.booking_messages where sender_id = target;
end;
$$;

revoke execute on function public.delete_account_data(uuid) from public, anon, authenticated;
grant  execute on function public.delete_account_data(uuid) to service_role;
