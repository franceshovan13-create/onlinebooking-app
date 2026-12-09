-- =============================================================================
-- Push notifications
--
-- Each signed-in phone registers its Expo push token (push_tokens). Every new
-- notification row is also queued for push (push_status = 'pending'), next to
-- the email queue. After each insert the database pings the send-push Edge
-- Function, which claims queued rows and sends them through Expo's push
-- service to every device of that user.
--
-- Setup after applying:
--   1. Deploy supabase/functions/send-push with JWT verification OFF (like
--      send-notification-email: it only sends rows already queued here).
--   2. Optional secret EXPO_ACCESS_TOKEN, only if "Enhanced push security" is
--      turned on for the project at expo.dev.
-- Rows for users without a registered device are marked 'skipped'.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Device tokens. A token belongs to one user at a time: when someone else
-- logs in on the same phone, register_push_token() moves it to them.
-- -----------------------------------------------------------------------------
create table public.push_tokens (
  token       text        primary key
                          check (char_length(token) <= 200 and token ~ '^Expo(nent)?PushToken\[[^\]]+\]$'),
  user_id     uuid        not null references public.profiles (id) on delete cascade,
  platform    text        not null check (platform in ('ios', 'android')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

-- Users see their own devices; writes go through the functions below.
create policy "push tokens read own" on public.push_tokens
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, me, p_platform)
  on conflict (token) do update
     set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- Keep the 10 most recently used devices per user.
  delete from public.push_tokens
   where user_id = me
     and token not in (select token from public.push_tokens where user_id = me order by updated_at desc limit 10);
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;

-- Opening one notification from a push marks only that one read.
create or replace function public.mark_notification_read(target uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications set read_at = now()
   where id = target and user_id = (select auth.uid()) and read_at is null;
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text)     from public, anon;
revoke execute on function public.mark_notification_read(uuid)    from public, anon;
grant  execute on function public.register_push_token(text, text) to authenticated, service_role;
grant  execute on function public.unregister_push_token(text)     to authenticated, service_role;
grant  execute on function public.mark_notification_read(uuid)    to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Push status on notifications (existing rows stay 'skipped', new rows queue)
-- -----------------------------------------------------------------------------
alter table public.notifications
  add column push_status  text not null default 'skipped'
                          check (push_status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  add column push_sent_at timestamptz,
  add column push_error   text;

alter table public.notifications alter column push_status set default 'pending';

create index notifications_push_queue_idx on public.notifications (created_at)
  where push_status in ('pending', 'sending');

-- Queue claim (service role only). Like claim_pending_emails(), plus: a push
-- older than an hour is no longer news, so it is skipped instead of sent.
create or replace function public.claim_pending_pushes(max_rows integer default 50)
returns setof public.notifications
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notifications
     set push_status = 'skipped', push_error = 'Expired before sending'
   where push_status in ('pending', 'sending') and created_at < now() - interval '1 hour';

  return query
  with claimed as (
    update public.notifications n
       set push_status = 'sending', push_sent_at = now()
     where n.id in (
       select id from public.notifications
        where push_status = 'pending'
           or (push_status = 'sending' and push_sent_at < now() - interval '10 minutes')
        order by created_at
        limit max_rows
        for update skip locked
     )
    returning n.*
  )
  select * from claimed;
end;
$$;

revoke execute on function public.claim_pending_pushes(integer) from public, anon, authenticated;
grant  execute on function public.claim_pending_pushes(integer) to service_role;

-- Ping the send-push Edge Function once per insert statement (after commit,
-- via pg_net). Errors never block a booking.
create or replace function public.ping_push_sender()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform net.http_post(
      url     := 'https://rmjxcsjpuwltvsquqafn.supabase.co/functions/v1/send-push',
      body    := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then
    raise warning 'Could not queue push sender: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function public.ping_push_sender() from public, anon, authenticated;

create trigger notifications_push
  after insert on public.notifications
  for each statement execute function public.ping_push_sender();
