-- Chat: delivery / read receipts and photos
--
--   * booking_messages.delivered_at: set when the message reaches the other
--     side's app (mark_messages_delivered(), called after each data sync).
--   * booking_messages.read_at: set when the other side opens the conversation
--     (mark_messages_read(), called by the chat screen while it is open). It
--     also marks that reader's 'message' notifications for the booking read,
--     so the bell badge clears.
--   * "The other side": the conversation has two sides, the customer and the
--     shop (front desk + assigned mechanic), which is also how customers see
--     it. A customer's message counts as delivered/read when someone at the
--     shop gets/reads it; a shop message when the customer does. On a guest
--     walk-in (no customer account) anyone else on the booking counts.
--   * booking_messages.image_path: an optional photo in the PRIVATE
--     "chat-photos" bucket under <booking id>/<file>. Anyone who can read the
--     booking can read it (signed URLs) and post one while the conversation is
--     open. A message needs text, a photo or both.
--   * Clients still cannot update or delete messages: the receipt columns are
--     only written by the security definer functions below.
-- Requires the booking_messages and job_photos migrations
-- (can_read_booking(), photo_booking_id()).

-- -----------------------------------------------------------------------------
-- Columns
-- -----------------------------------------------------------------------------
alter table public.booking_messages
  add column image_path   text unique,
  add column delivered_at timestamptz,
  add column read_at      timestamptz;

alter table public.booking_messages drop constraint booking_messages_body_check;
alter table public.booking_messages
  add constraint booking_messages_body_check
  check (char_length(body) <= 1000 and (char_length(body) >= 1 or image_path is not null));

create index booking_messages_undelivered_idx on public.booking_messages (booking_id) where delivered_at is null;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
-- Is a message from `sender` on booking `b` addressed to `reader`'s side?
create or replace function public.message_is_for(b public.bookings, sender uuid, reader uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select sender is distinct from reader
     and case
           when reader = b.customer_id then sender is distinct from b.customer_id
           when b.customer_id is null  then true
           else sender = b.customer_id
         end;
$$;
revoke execute on function public.message_is_for(public.bookings, uuid, uuid) from public, anon, authenticated;

-- May the signed-in user post on this booking (reads it, conversation open)?
create or replace function public.can_message_booking(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_read_booking(target)
     and exists (
       select 1 from public.bookings b
       where b.id = target
         and not (b.status in ('Completed', 'Cancelled', 'No-show') and b.updated_at < now() - interval '30 days')
     );
$$;
revoke execute on function public.can_message_booking(uuid) from public, anon;
grant  execute on function public.can_message_booking(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Receipts
-- -----------------------------------------------------------------------------
-- Every message addressed to the signed-in user's side that has not been
-- delivered yet, on any booking they can read.
create or replace function public.mark_messages_delivered()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  update public.booking_messages m
     set delivered_at = now()
    from public.bookings b
   where b.id = m.booking_id
     and m.delivered_at is null
     and (b.customer_id = uid or b.assigned_mechanic_id = uid or public.is_staff())
     and public.message_is_for(b, m.sender_id, uid);
end;
$$;

-- The signed-in user has the booking's conversation open: everything addressed
-- to their side is read (and delivered), and their message notices for it too.
create or replace function public.mark_messages_read(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b   public.bookings%rowtype;
begin
  if uid is null or not public.can_read_booking(target) then return; end if;
  select * into b from public.bookings where id = target;

  update public.booking_messages m
     set read_at = now(), delivered_at = coalesce(m.delivered_at, now())
   where m.booking_id = target
     and m.read_at is null
     and public.message_is_for(b, m.sender_id, uid);

  update public.notifications
     set read_at = now()
   where user_id = uid and booking_id = target and kind = 'message' and read_at is null;
end;
$$;

revoke execute on function public.mark_messages_delivered()   from public, anon;
revoke execute on function public.mark_messages_read(uuid)    from public, anon;
grant  execute on function public.mark_messages_delivered()   to authenticated;
grant  execute on function public.mark_messages_read(uuid)    to authenticated;

-- -----------------------------------------------------------------------------
-- Message triggers: allow photo messages
-- -----------------------------------------------------------------------------
create or replace function public.prepare_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare b public.bookings%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select * into b from public.bookings where id = new.booking_id;
  if not found then
    raise exception 'Booking not found';
  end if;
  if b.status in ('Completed', 'Cancelled', 'No-show') and b.updated_at < now() - interval '30 days' then
    raise exception 'This conversation is closed. Book again or visit the shop.';
  end if;
  new.sender_id    := auth.uid();
  new.body         := trim(coalesce(new.body, ''));
  new.created_at   := now();
  new.delivered_at := null;
  new.read_at      := null;
  if new.image_path is not null then
    -- Must be a photo this user uploaded to this booking's folder.
    if public.photo_booking_id(new.image_path) is distinct from new.booking_id
       or not exists (select 1 from storage.objects o
                      where o.bucket_id = 'chat-photos' and o.name = new.image_path and o.owner_id = auth.uid()::text) then
      raise exception 'Upload the photo again';
    end if;
  end if;
  if char_length(new.body) = 0 and new.image_path is null then
    raise exception 'Type a message';
  end if;
  return new;
end;
$$;

create or replace function public.after_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b         public.bookings%rowtype;
  sender    public.profiles%rowtype;
  preview   text := case
                      when char_length(new.body) = 0 then 'Sent a photo'
                      when char_length(new.body) > 80 then left(new.body, 77) || '...'
                      else new.body
                    end;
  subject   text;
begin
  if new.image_path is not null and char_length(new.body) > 0 then
    preview := 'Photo: ' || preview;
  end if;
  select * into b from public.bookings where id = new.booking_id;
  select * into sender from public.profiles where id = new.sender_id;
  subject := case when sender.role = 'customer' then coalesce(nullif(sender.full_name, ''), 'The customer') else 'C-19 Motor Shop' end
             || ' on ' || b.ticket || ': ' || preview;

  insert into public.notifications (user_id, booking_id, subject, kind)
  select p.id, b.id, subject, 'message'
  from public.profiles p
  where p.id <> new.sender_id
    and (p.id = b.customer_id
         or p.id = b.assigned_mechanic_id
         or (p.role = 'staff' and sender.role <> 'staff'));
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Storage: private bucket, <booking id>/<file>
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-photos', 'chat-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "chat photos read" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-photos' and (select public.can_read_booking(public.photo_booking_id(name))));

create policy "chat photos insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-photos' and (select public.can_message_booking(public.photo_booking_id(name))));

-- Only to clean up an upload whose message failed: once a message uses the
-- photo it stays, like the message itself.
create policy "chat photos delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-photos'
    and owner_id = (select auth.uid())::text
    and not exists (select 1 from public.booking_messages m where m.image_path = name)
  );
