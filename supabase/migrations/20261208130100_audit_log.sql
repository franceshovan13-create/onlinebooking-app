-- =============================================================================
-- Part 14: audit log
--
--   * audit_log: one row per change to bookings, booking_items, services,
--     shop_settings, shop_closures and roles (profiles.role). It records who
--     did it (actor_id; null = the system, e.g. the daily reminder job or an
--     online payment), what was done and, for updates, each changed column as
--     [old, new]. Inserts and deletes keep a copy of the whole row.
--   * Written by triggers only; staff read it. Nobody can edit or delete it
--     through the API.
-- Requires parts 1-13.
-- =============================================================================

create table public.audit_log (
  id          bigint      generated always as identity primary key,
  table_name  text        not null,
  row_id      text        not null,
  booking_id  uuid,                  -- the booking the change belongs to (no foreign key: kept after a delete)
  actor_id    uuid        references public.profiles (id) on delete set null,
  action      text        not null check (action in ('insert', 'update', 'delete')),
  changes     jsonb       not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index audit_log_booking_idx on public.audit_log (booking_id, created_at) where booking_id is not null;
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_actor_idx   on public.audit_log (actor_id);

-- AFTER INSERT/UPDATE/DELETE. Trigger arguments name columns to leave out
-- (timestamps that change on every update).
create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o     jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n     jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  rec   jsonb := coalesce(n, o);
  skip  text[] := coalesce(tg_argv::text[], '{}');
  diff  jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k.key, jsonb_build_array(o -> k.key, n -> k.key)), '{}'::jsonb)
      into diff
      from jsonb_object_keys(n) as k(key)
     where (o -> k.key) is distinct from (n -> k.key)
       and not (k.key = any (skip));
    if diff = '{}'::jsonb then
      return null;
    end if;
  else
    diff := rec - skip;
  end if;

  insert into public.audit_log (table_name, row_id, booking_id, actor_id, action, changes)
  values (
    tg_table_name,
    coalesce(rec ->> 'id', rec ->> 'day', ''),
    case tg_table_name
      when 'bookings'      then (rec ->> 'id')::uuid
      when 'booking_items' then (rec ->> 'booking_id')::uuid
    end,
    -- the actor may be a user whose profile no longer exists
    (select id from public.profiles where id = auth.uid()),
    lower(tg_op),
    diff
  );
  return null;
end;
$$;

revoke execute on function public.audit_row() from public, anon, authenticated;

create trigger bookings_audit
  after insert or update or delete on public.bookings
  for each row execute function public.audit_row('updated_at', 'reminded_at');

create trigger booking_items_audit
  after insert or update or delete on public.booking_items
  for each row execute function public.audit_row();

create trigger services_audit
  after insert or update or delete on public.services
  for each row execute function public.audit_row();

create trigger shop_settings_audit
  after update on public.shop_settings
  for each row execute function public.audit_row('updated_at');

create trigger shop_closures_audit
  after insert or delete on public.shop_closures
  for each row execute function public.audit_row();

-- Only role changes are logged for profiles (names and contact details are the user's own business).
create trigger profiles_role_audit
  after update of role on public.profiles
  for each row
  when (old.role is distinct from new.role)
  execute function public.audit_row('full_name', 'email', 'phone', 'address', 'created_at', 'avatar_path');

-- -----------------------------------------------------------------------------
-- Row Level Security: staff read; written by triggers only.
-- -----------------------------------------------------------------------------
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
grant all on public.audit_log to service_role;

create policy "audit staff read" on public.audit_log
  for select to authenticated
  using ((select public.is_staff()));
