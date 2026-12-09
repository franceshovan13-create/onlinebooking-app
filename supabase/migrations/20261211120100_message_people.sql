-- Chat: names and profile photos of the people in a booking's conversation
--
--   message_people(booking) returns id, full_name, avatar_path and role for the
--   booking's customer, its assigned mechanic and everyone who has written on
--   it, so the chat can show a photo next to each message. Customers cannot
--   read staff profiles and mechanics get no people list, hence the function.
--   Only for someone who can read the booking; no contact details.
-- Requires the booking_messages and job_photos migrations (can_read_booking()).

create or replace function public.message_people(target uuid)
returns table (id uuid, full_name text, avatar_path text, role text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.avatar_path, p.role
  from public.profiles p
  where public.can_read_booking(target)
    and (p.id in (select b.customer_id from public.bookings b where b.id = target)
         or p.id in (select b.assigned_mechanic_id from public.bookings b where b.id = target)
         or p.id in (select m.sender_id from public.booking_messages m where m.booking_id = target));
$$;

revoke execute on function public.message_people(uuid) from public, anon;
grant  execute on function public.message_people(uuid) to authenticated;
