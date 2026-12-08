-- =============================================================================
-- Part 13: messages on a booking
--
--   * booking_messages: a conversation on each booking between the customer,
--     the front desk and the assigned mechanic (whoever can read the booking
--     can read and write its messages). Messages cannot be edited or deleted.
--     A conversation closes 30 days after the job is closed.
--   * Each message notifies the other people on the booking (customer,
--     assigned mechanic, and staff unless a staff member sent it), so the
--     email queue sends it too.
--   * notifications.kind tells the app what a notification opens:
--     '' = the booking, 'message' = the booking's conversation,
--     'waitlist' = the Book screen (part 17).
-- Requires parts 1-12.
-- =============================================================================

alter table public.notifications
  add column kind text not null default '' check (kind in ('', 'message', 'waitlist'));

create table public.booking_messages (
  id          uuid        primary key default gen_random_uuid(),
  booking_id  uuid        not null references public.bookings (id) on delete cascade,
  sender_id   uuid        default auth.uid() references public.profiles (id) on delete set null,  -- set by prepare_message()
  body        text        not null check (char_length(body) between 1 and 1000),
  created_at  timestamptz not null default now()
);

create index booking_messages_booking_idx on public.booking_messages (booking_id, created_at);
create index booking_messages_sender_idx  on public.booking_messages (sender_id);

-- BEFORE INSERT: the sender is always the signed-in user; the conversation
-- closes 30 days after the job is closed.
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
  new.sender_id  := auth.uid();
  new.body       := trim(new.body);
  new.created_at := now();
  if char_length(new.body) = 0 then
    raise exception 'Type a message';
  end if;
  return new;
end;
$$;

create trigger booking_messages_prepare
  before insert on public.booking_messages
  for each row execute function public.prepare_message();

-- AFTER INSERT: notify everyone else on the booking.
create or replace function public.after_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b         public.bookings%rowtype;
  sender    public.profiles%rowtype;
  preview   text := case when char_length(new.body) > 80 then left(new.body, 77) || '...' else new.body end;
  subject   text;
begin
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

create trigger booking_messages_after
  after insert on public.booking_messages
  for each row execute function public.after_message();

revoke execute on function public.prepare_message() from public, anon, authenticated;
revoke execute on function public.after_message()   from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security: anyone who can read the booking reads and writes its
-- conversation. No updates or deletes.
-- -----------------------------------------------------------------------------
alter table public.booking_messages enable row level security;
revoke all on public.booking_messages from anon;
grant select, insert on public.booking_messages to authenticated;
grant all on public.booking_messages to service_role;

create policy "messages read" on public.booking_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_messages.booking_id
        and (b.customer_id = (select auth.uid())
             or b.assigned_mechanic_id = (select auth.uid())
             or (select public.is_staff()))
    )
  );

create policy "messages insert" on public.booking_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.bookings b
      where b.id = booking_messages.booking_id
        and (b.customer_id = (select auth.uid())
             or b.assigned_mechanic_id = (select auth.uid())
             or (select public.is_staff()))
    )
  );

alter publication supabase_realtime add table public.booking_messages;
