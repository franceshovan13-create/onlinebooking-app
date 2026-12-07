-- =============================================================================
-- Part 7b: split the booking_items write policy
--
-- "items write" was FOR ALL, so it also applied to SELECT alongside
-- "items read" (advisor: multiple permissive policies). Same rules, one
-- policy per write action. Requires part 7.
-- =============================================================================

drop policy "items write" on public.booking_items;

create policy "items insert" on public.booking_items
  for insert to authenticated
  with check (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  );

create policy "items update" on public.booking_items
  for update to authenticated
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

create policy "items delete" on public.booking_items
  for delete to authenticated
  using (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  );
