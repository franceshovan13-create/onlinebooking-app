-- =============================================================================
-- Part 3: email notifications (capstone objective 3)
--
-- Every new notification row is queued for email (email_status = 'pending').
-- After each insert, the database pings the send-notification-email Edge
-- Function, which claims queued rows, emails each person and records the result.
--
-- Setup after applying:
--   1. Deploy supabase/functions/send-notification-email (verify_jwt = false;
--      it only sends rows already queued here, never anything from the request).
--   2. Add the Edge Function secrets RESEND_API_KEY and EMAIL_FROM.
--      Without RESEND_API_KEY, rows are marked 'skipped' and the app works as before.
-- Requires part 2 (20261206120100_roles_assignment_and_booking_rules.sql).
-- =============================================================================

create extension if not exists pg_net with schema extensions;

-- -----------------------------------------------------------------------------
-- Email status on notifications
-- -----------------------------------------------------------------------------
alter table public.notifications
  add column email_status  text not null default 'skipped'
                           check (email_status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  add column email_sent_at timestamptz,
  add column email_error   text;

-- Existing rows stay 'skipped'; new rows are queued.
alter table public.notifications alter column email_status set default 'pending';

create index notifications_email_queue_idx on public.notifications (created_at)
  where email_status in ('pending', 'sending');

-- -----------------------------------------------------------------------------
-- Queue claim (service role only): marks up to max_rows as 'sending' so two
-- function runs never email the same row. Rows stuck in 'sending' for
-- 10 minutes (a crashed run) are retried.
-- -----------------------------------------------------------------------------
create or replace function public.claim_pending_emails(max_rows integer default 20)
returns setof public.notifications
language sql
security definer
set search_path = public
as $$
  update public.notifications n
     set email_status = 'sending', email_sent_at = now()
   where n.id in (
     select id from public.notifications
      where email_status = 'pending'
         or (email_status = 'sending' and email_sent_at < now() - interval '10 minutes')
      order by created_at
      limit max_rows
      for update skip locked
   )
  returning n.*;
$$;

revoke execute on function public.claim_pending_emails(integer) from public, anon, authenticated;
grant  execute on function public.claim_pending_emails(integer) to service_role;

-- -----------------------------------------------------------------------------
-- Ping the Edge Function once per insert statement. pg_net sends the request
-- after the transaction commits. Errors never block a booking.
-- -----------------------------------------------------------------------------
create or replace function public.ping_email_sender()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform net.http_post(
      url     := 'https://rmjxcsjpuwltvsquqafn.supabase.co/functions/v1/send-notification-email',
      body    := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then
    raise warning 'Could not queue email sender: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function public.ping_email_sender() from public, anon, authenticated;

create trigger notifications_email
  after insert on public.notifications
  for each statement execute function public.ping_email_sender();
