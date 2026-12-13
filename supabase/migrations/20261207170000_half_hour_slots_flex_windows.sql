-- =============================================================================
-- Part 9: 30-minute time slots and flexible drop-off windows
--
-- Apply together with the matching app update (TIME_SLOTS / FLEX_WINDOWS /
-- ALL_SLOTS in src/lib/constants.ts).
--
--   * Exact times every 30 minutes: 8:00-11:30 AM and 1:00-5:00 PM. Every old
--     hourly slot is still in the list, so existing bookings stay valid and
--     the old app keeps working.
--   * Two flexible windows, '8 AM-12 PM' and '1 PM-5 PM', for riders who come
--     in any time within the window. Each is its own time_slot value with the
--     same capacity (shop_settings.slot_capacity) as an exact time, so
--     enforce_slot_capacity() and taken_slots() need no change.
-- Only check_booking_slot() changes (same body as part 5, new slot list).
-- Requires parts 1-8.
-- =============================================================================

create or replace function public.check_booking_slot(d date, slot text, earliest date)
returns void
language plpgsql
stable
set search_path = public
as $$
declare closed_reason text;
begin
  if d < earliest then
    if earliest > public.shop_today() then
      raise exception 'Please choose a future date';
    end if;
    raise exception 'That date has already passed';
  end if;

  if d > public.shop_today() + 90 then
    raise exception 'Bookings can be made up to 90 days ahead';
  end if;

  if slot not in (
    '8 AM-12 PM',
    '8:00 AM', '8:30 AM', '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
    '1 PM-5 PM',
    '1:00 PM', '1:30 PM', '2:00 PM', '2:30 PM', '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM', '5:00 PM'
  ) then
    raise exception 'Invalid time slot';
  end if;

  if extract(dow from d)::integer = any (public.shop_closed_weekdays()) then
    raise exception 'The shop is closed on %s', to_char(d, 'FMDay');
  end if;

  select reason into closed_reason from public.shop_closures where day = d;
  if found then
    raise exception 'The shop is closed on %',
      to_char(d, 'Mon FMDD') || case when closed_reason <> '' then ' (' || closed_reason || ')' else '' end;
  end if;
end;
$$;

revoke execute on function public.check_booking_slot(date, text, date) from public, anon, authenticated;
grant  execute on function public.check_booking_slot(date, text, date) to service_role;
