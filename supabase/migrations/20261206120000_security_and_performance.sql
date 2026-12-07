-- =============================================================================
-- Part 1: security and performance fixes (from the Supabase advisors)
--
-- Same access rules as before. The app needs no changes for this part.
--   * Trigger functions can no longer be called directly through the API.
--   * is_staff() is no longer callable by signed-out users.
--   * Policies use (select auth.uid()) so it runs once per query, not per row.
--   * "services staff write" (FOR ALL) is split so SELECT has a single policy;
--     the two bookings UPDATE policies are merged into one.
--   * Indexes for every foreign key.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Function privileges
-- (Triggers still fire: Postgres does not check EXECUTE when a trigger runs.)
-- -----------------------------------------------------------------------------
revoke execute on function public.after_booking_change() from public, anon, authenticated;
revoke execute on function public.guard_booking_update() from public, anon, authenticated;
revoke execute on function public.handle_new_user()      from public, anon, authenticated;
revoke execute on function public.prepare_booking()      from public, anon, authenticated;

revoke execute on function public.is_staff() from public, anon;
grant  execute on function public.is_staff() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Foreign key indexes
-- -----------------------------------------------------------------------------
create index if not exists bookings_motorcycle_idx   on public.bookings (motorcycle_id);
create index if not exists bookings_service_idx      on public.bookings (service_id);
create index if not exists motorcycles_owner_idx     on public.motorcycles (owner_id);
create index if not exists notifications_user_idx    on public.notifications (user_id, created_at desc);
create index if not exists notifications_booking_idx on public.notifications (booking_id);

-- -----------------------------------------------------------------------------
-- Policies
-- -----------------------------------------------------------------------------
drop policy if exists "profiles read"            on public.profiles;
drop policy if exists "services read"            on public.services;
drop policy if exists "services staff write"     on public.services;
drop policy if exists "bikes read"               on public.motorcycles;
drop policy if exists "bikes insert own"         on public.motorcycles;
drop policy if exists "bookings read"            on public.bookings;
drop policy if exists "bookings insert own"      on public.bookings;
drop policy if exists "bookings customer cancel" on public.bookings;
drop policy if exists "bookings staff update"    on public.bookings;
drop policy if exists "notifications read own"   on public.notifications;

create policy "profiles read" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_staff()));

create policy "services read" on public.services
  for select to authenticated
  using (active or (select public.is_staff()));

create policy "services staff insert" on public.services
  for insert to authenticated
  with check ((select public.is_staff()));

create policy "services staff update" on public.services
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

create policy "services staff delete" on public.services
  for delete to authenticated
  using ((select public.is_staff()));

create policy "bikes read" on public.motorcycles
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_staff()));

create policy "bikes insert own" on public.motorcycles
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "bookings read" on public.bookings
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));

create policy "bookings insert own" on public.bookings
  for insert to authenticated
  with check (customer_id = (select auth.uid()));

-- Customers: Pending -> Cancelled on their own booking. Staff: anything.
-- guard_booking_update() enforces the details.
create policy "bookings update" on public.bookings
  for update to authenticated
  using (
    (customer_id = (select auth.uid()) and status = 'Pending')
    or (select public.is_staff())
  )
  with check (
    (customer_id = (select auth.uid()) and status = 'Cancelled')
    or (select public.is_staff())
  );

create policy "notifications read own" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));
