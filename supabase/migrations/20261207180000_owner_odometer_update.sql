-- Let riders update their own bike's odometer from the Home screen.
-- Owners may only raise the reading (never lower it), up to 9,999,999 km.
-- next_service_km stays shop-controlled: staff still set it, and completing a
-- job still resets both readings from final_odometer (after_booking_change).

create or replace function public.guard_motorcycle_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'The owner of a motorcycle cannot be changed';
  end if;
  if not public.is_staff() then
    if new.next_service_km is distinct from old.next_service_km then
      raise exception 'Only the shop can change the next service reading';
    end if;
    if new.odometer is distinct from old.odometer
       and (new.odometer is null or new.odometer < old.odometer or new.odometer > 9999999) then
      raise exception 'The odometer can only go up'
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_motorcycle_update() from public, anon, authenticated;
