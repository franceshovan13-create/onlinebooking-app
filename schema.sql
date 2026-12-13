-- =============================================================================
-- MotoCare database schema (Supabase / Postgres 17)
--
-- Full snapshot of the live "MotoCare" project, regenerated on 2026-12-10
-- after migrations 20261206120000 .. 20261211120100 were applied.
-- Use it to rebuild the database from scratch in the Supabase SQL Editor.
-- Day-to-day changes go in supabase/migrations/, not here.
--
-- !!! WARNING: running this script DROPS and recreates every MotoCare table.
-- !!! ALL bookings, parts and labour, job photo records, promo codes, ratings,
-- !!! messages, waitlist entries, payment sessions, the audit log, motorcycles, notifications, push tokens, services,
-- !!! closed days, shop settings and profiles are lost. (Files in the avatars,
-- !!! job-photos and chat-photos Storage buckets are kept.)
-- !!! (auth.users accounts are kept; see section 8 to recreate their profiles.)
--
-- Keep in sync with src/lib/constants.ts:
--   ALL_SLOTS           <-> check_booking_slot() time slot list
--   MAX_SERVICES        <-> prepare_booking() "up to 5 services"
--   MAX_ADVANCE_DAYS    <-> check_booking_slot() "shop_today() + 90"
--   CLOSED_WEEKDAYS     <-> shop_closed_weekdays()
--   SERVICE_INTERVAL_KM <-> after_booking_change() "+ 3000"
--
-- After running: deploy the Edge Functions in supabase/functions/ (see the
-- README for JWT settings) and set their secrets: GMAIL_USER /
-- GMAIL_APP_PASSWORD (send-notification-email), optional EXPO_ACCESS_TOKEN
-- (send-push), PAYMONGO_SECRET_KEY
-- (create-payment), PAYMONGO_WEBHOOK_SECRET and optional APP_WEB_ORIGINS
-- (paymongo-webhook).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Reset
-- -----------------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

drop trigger if exists on_auth_user_created on auth.users;

drop table if exists public.bike_issues      cascade;
drop table if exists public.push_tokens      cascade;
drop table if exists public.booking_photos   cascade;
drop table if exists public.promo_codes      cascade;
drop table if exists public.audit_log        cascade;
drop table if exists public.slot_waitlist    cascade;
drop table if exists public.payment_sessions cascade;
drop table if exists public.booking_messages cascade;
drop table if exists public.booking_reviews cascade;
drop table if exists public.booking_items   cascade;
drop table if exists public.shop_settings cascade;
drop table if exists public.shop_closures cascade;
drop table if exists public.notifications cascade;
drop table if exists public.bookings      cascade;
drop table if exists public.motorcycles   cascade;
drop table if exists public.services      cascade;
drop table if exists public.profiles      cascade;

drop function if exists public.handle_new_user()                  cascade;
drop function if exists public.is_staff()                         cascade;
drop function if exists public.shop_today()                       cascade;
drop function if exists public.shop_closed_weekdays()             cascade;
drop function if exists public.check_booking_slot(date, text, date) cascade;
drop function if exists public.normalize_ph_mobile(text)          cascade;
drop function if exists public.prepare_booking()                  cascade;
drop function if exists public.guard_booking_update()             cascade;
drop function if exists public.can_read_booking(uuid)            cascade;
drop function if exists public.can_photo_booking(uuid)           cascade;
drop function if exists public.photo_booking_id(text)            cascade;
drop function if exists public.prepare_booking_photo()           cascade;
drop function if exists public.limit_booking_photos()            cascade;
drop function if exists public.promo_terms(text, uuid, uuid)     cascade;
drop function if exists public.check_promo(text)                 cascade;
drop function if exists public.apply_discount_terms(public.bookings, boolean) cascade;
drop function if exists public.after_booking_change()             cascade;
drop function if exists public.guard_motorcycle_update()          cascade;
drop function if exists public.check_motorcycle_photo()           cascade;
drop function if exists public.check_issue_photo(text)           cascade;
drop function if exists public.prepare_bike_issue()               cascade;
drop function if exists public.guard_bike_issue()                 cascade;
drop function if exists public.sync_bike_issues()                 cascade;
drop function if exists public.ping_email_sender()                cascade;
drop function if exists public.claim_pending_emails(integer)      cascade;
drop function if exists public.ping_push_sender()                 cascade;
drop function if exists public.claim_pending_pushes(integer)      cascade;
drop function if exists public.register_push_token(text, text)    cascade;
drop function if exists public.unregister_push_token(text)        cascade;
drop function if exists public.mark_notification_read(uuid)       cascade;
drop function if exists public.send_appointment_reminders()       cascade;
drop function if exists public.guard_booking_item()               cascade;
drop function if exists public.after_booking_item()               cascade;
drop function if exists public.prepare_review()                   cascade;
drop function if exists public.after_review()                     cascade;
drop function if exists public.taken_slots()                      cascade;
drop function if exists public.enforce_slot_capacity()            cascade;
drop function if exists public.update_my_name(text)               cascade;
drop function if exists public.update_my_contact(text, text)      cascade;
drop function if exists public.mark_notifications_read()          cascade;
drop function if exists public.set_user_role(uuid, text)          cascade;
drop function if exists public.prepare_message()                  cascade;
drop function if exists public.after_message()                    cascade;
drop function if exists public.message_is_for(public.bookings, uuid, uuid) cascade;
drop function if exists public.can_message_booking(uuid)          cascade;
drop function if exists public.mark_messages_delivered()          cascade;
drop function if exists public.mark_messages_read(uuid)           cascade;
drop function if exists public.message_people(uuid)              cascade;
drop function if exists public.audit_row()                        cascade;
drop function if exists public.record_online_payment(text, text, text, numeric) cascade;
drop function if exists public.update_my_avatar(text)             cascade;
drop function if exists public.delete_account_data(uuid)          cascade;
drop function if exists public.prepare_waitlist()                 cascade;
drop function if exists public.after_booking_waitlist()           cascade;
drop policy if exists "avatars read own"   on storage.objects;
drop policy if exists "avatars insert own" on storage.objects;
drop policy if exists "avatars update own" on storage.objects;
drop policy if exists "avatars delete own" on storage.objects;
drop policy if exists "job photos read"   on storage.objects;
drop policy if exists "job photos insert" on storage.objects;
drop policy if exists "job photos delete" on storage.objects;
drop policy if exists "chat photos read"   on storage.objects;
drop policy if exists "chat photos insert" on storage.objects;
drop policy if exists "chat photos delete" on storage.objects;
drop policy if exists "bike photos read"   on storage.objects;
drop policy if exists "bike photos insert" on storage.objects;
drop policy if exists "bike photos delete" on storage.objects;


-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------

-- One row per auth user, created by handle_new_user().
-- role: 'customer' (default), 'staff' (front desk / admin, set by SQL only),
-- 'mechanic' (set by staff through set_user_role()).
create table public.profiles (
  id          uuid        primary key references auth.users (id) on delete cascade,
  email       text        not null,
  full_name   text        not null default '',
  role        text        not null default 'customer' check (role in ('customer', 'staff', 'mechanic')),
  phone       text        not null default '' check (phone = '' or phone ~ '^09[0-9]{9}$'),
  address     text        not null default '' check (char_length(address) <= 200),
  avatar_path text        not null default ''  -- profile photo in the avatars bucket (<user id>/<file>), set by update_my_avatar()
                          check (avatar_path = '' or avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'),
  created_at  timestamptz not null default now()
);

-- Service catalogue.
create table public.services (
  id      text          primary key default gen_random_uuid()::text,
  title   text          not null check (char_length(title) between 2 and 60),
  price   numeric(10,2) not null check (price >= 0),
  active  boolean       not null default true
);

create table public.motorcycles (
  id               uuid        primary key default gen_random_uuid(),
  owner_id         uuid        not null default auth.uid() references public.profiles (id) on delete cascade,
  model            text        not null check (char_length(model) between 2 and 60),
  plate            text        not null unique check (char_length(plate) between 3 and 15),
  odometer         integer     not null check (odometer >= 0),
  next_service_km  integer     not null,
  created_at       timestamptz not null default now(),
  photo_path       text        not null default ''  -- '' or a file in the bike-photos bucket (<owner id>/<file>)
);

create table public.bookings (
  id                    uuid          primary key default gen_random_uuid(),
  ticket                text          not null unique default ('BK-' || upper(substr(md5(gen_random_uuid()::text), 1, 6))),
  customer_id           uuid          default auth.uid() references public.profiles (id) on delete cascade,  -- null: guest walk-in
  motorcycle_id         uuid          references public.motorcycles (id) on delete cascade,                 -- null: guest walk-in
  service_id            text          not null references public.services (id),  -- first of the booked services
  service_title         text          not null,           -- snapshot: titles joined with " + ", filled by prepare_booking()
  price                 numeric(10,2) not null,           -- snapshot: total of the services, filled by prepare_booking()
  services              jsonb         not null default '[]'::jsonb check (jsonb_typeof(services) = 'array'),  -- snapshot [{id, title, price}], 1-5
  service_date          date          not null,
  time_slot             text          not null,
  notes                 text          not null default '' check (char_length(notes) <= 300),
  status                text          not null default 'Pending'
                                      check (status in ('Pending', 'In Progress', 'Delayed', 'Completed', 'Cancelled', 'No-show')),
  delay_reason          text          not null default '',
  mechanic_notes        text          not null default '' check (char_length(mechanic_notes) <= 500),
  final_price           numeric(10,2),
  final_odometer        integer,
  assigned_mechanic_id  uuid          references public.profiles (id) on delete set null,
  cancel_reason         text          not null default '' check (char_length(cancel_reason) <= 200),
  -- guest walk-in details, typed in by staff ('' for registered customers)
  walk_in_name          text          not null default '' check (char_length(walk_in_name) <= 60),
  walk_in_phone         text          not null default '' check (walk_in_phone = '' or walk_in_phone ~ '^09[0-9]{9}$'),
  walk_in_bike          text          not null default '' check (char_length(walk_in_bike) <= 60),
  walk_in_plate         text          not null default '' check (char_length(walk_in_plate) <= 15),
  booked_by             uuid          references public.profiles (id) on delete set null,  -- filled by prepare_booking()
  reminded_at           timestamptz,                                                       -- set by send_appointment_reminders()
  payment_method        text          not null default '' check (payment_method in ('', 'cash', 'gcash', 'maya', 'card', 'other')),  -- '' = unpaid
  paid_at               timestamptz,                                                       -- set by guard_booking_update()
  paid_by               uuid          references public.profiles (id) on delete set null,  -- set by guard_booking_update()
  payment_ref           text          not null default '',                                 -- PayMongo payment id when paid online
  -- one discount per job (see "Discounts" below); set by prepare_booking() / guard_booking_update()
  discount_kind         text          not null default '' check (discount_kind in ('', 'promo', 'senior', 'pwd', 'loyalty')),
  discount_code         text          not null default '' check (char_length(discount_code) <= 40),  -- promo code or senior/PWD ID number
  discount_percent      numeric(5,2)  not null default 0 check (discount_percent between 0 and 100),
  discount_amount       numeric(10,2) not null default 0 check (discount_amount >= 0),
  discount_total        numeric(10,2) check (discount_total >= 0),                         -- pesos off, set on completion
  created_at            timestamptz   not null default now(),
  updated_at            timestamptz   not null default now(),
  -- a registered customer with one of their motorcycles, or a guest with their details typed in
  constraint bookings_customer_or_walk_in check (
    (customer_id is not null and motorcycle_id is not null)
    or (customer_id is null and motorcycle_id is null
        and char_length(walk_in_name) >= 2 and char_length(walk_in_bike) >= 2 and char_length(walk_in_plate) >= 3)
  ),
  constraint bookings_payment_consistent check ((payment_method = '') = (paid_at is null))
);

create index bookings_customer_idx   on public.bookings (customer_id);
create index bookings_status_idx     on public.bookings (status);
create index bookings_motorcycle_idx on public.bookings (motorcycle_id);
create index bookings_service_idx    on public.bookings (service_id);
create index bookings_mechanic_idx   on public.bookings (assigned_mechanic_id);
create index motorcycles_owner_idx   on public.motorcycles (owner_id);
create index bookings_paid_by_idx    on public.bookings (paid_by);
create index bookings_unpaid_idx     on public.bookings (service_date) where status = 'Completed' and payment_method = '';
create index bookings_booked_by_idx  on public.bookings (booked_by);
create index bookings_reminder_idx   on public.bookings (service_date) where status = 'Pending' and reminded_at is null;
create index bookings_promo_idx      on public.bookings (discount_code) where discount_kind = 'promo';
create index bookings_loyalty_idx    on public.bookings (customer_id, updated_at) where status = 'Completed';

-- Active bookings per date + time slot (capacity is enforced by enforce_slot_capacity()).
create index bookings_active_slot_idx on public.bookings (service_date, time_slot)
  where status in ('Pending', 'In Progress', 'Delayed');

-- Written only by triggers. Every row is queued for email (email_status
-- 'pending', sent by the send-notification-email Edge Function) and for push
-- (push_status 'pending', sent by the send-push Edge Function).
create table public.notifications (
  id             uuid        primary key default gen_random_uuid(),
  user_id        uuid        not null references public.profiles (id) on delete cascade,
  booking_id     uuid        references public.bookings (id) on delete cascade,
  subject        text        not null,
  read_at        timestamptz,
  email_status   text        not null default 'pending'
                             check (email_status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  email_sent_at  timestamptz,
  email_error    text,
  push_status    text        not null default 'pending'
                             check (push_status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  push_sent_at   timestamptz,
  push_error     text,
  kind           text        not null default '' check (kind in ('', 'message', 'waitlist')),  -- what tapping it opens: the booking, its messages, Book
  created_at     timestamptz not null default now()
);

create index notifications_user_idx        on public.notifications (user_id, created_at desc);
create index notifications_booking_idx     on public.notifications (booking_id);
create index notifications_email_queue_idx on public.notifications (created_at)
  where email_status in ('pending', 'sending');
create index notifications_push_queue_idx  on public.notifications (created_at)
  where push_status in ('pending', 'sending');

-- Expo push tokens of signed-in phones (src/lib/push.ts). A token belongs to
-- one user at a time: when someone else logs in on the same phone,
-- register_push_token() moves it to them. Written only through
-- register_push_token() / unregister_push_token() and by send-push, which
-- deletes tokens Expo reports as DeviceNotRegistered.
create table public.push_tokens (
  token       text        primary key
                          check (char_length(token) <= 200 and token ~ '^Expo(nent)?PushToken\[[^\]]+\]$'),
  user_id     uuid        not null references public.profiles (id) on delete cascade,
  platform    text        not null check (platform in ('ios', 'android')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index push_tokens_user_idx on public.push_tokens (user_id);

-- One-off days the shop is closed (holidays). Managed by staff on the
-- Services tab; checked by check_booking_slot().
create table public.shop_closures (
  day         date        primary key,
  reason      text        not null default '' check (char_length(reason) <= 80),
  created_at  timestamptz not null default now()
);

-- Single-row shop settings (id is always true). slot_capacity: how many bikes
-- the shop takes per time slot; staff edit it on the Services tab.
create table public.shop_settings (
  id            boolean     primary key default true check (id),
  slot_capacity integer     not null default 1 check (slot_capacity between 1 and 10),
  loyalty_every      integer      not null default 0  check (loyalty_every = 0 or loyalty_every between 2 and 20),  -- 0 = off
  loyalty_percent    numeric(5,2) not null default 10 check (loyalty_percent between 0 and 100),
  senior_pwd_percent numeric(5,2) not null default 20 check (senior_pwd_percent between 0 and 100),
  updated_at    timestamptz not null default now()
);
insert into public.shop_settings default values;

-- Extra parts and labour on a job, on top of the booked service price
-- (receipt total = price + items). Written by staff or the assigned mechanic
-- while the job is open; guard_booking_item() enforces it.
create table public.booking_items (
  id          uuid          primary key default gen_random_uuid(),
  booking_id  uuid          not null references public.bookings (id) on delete cascade,
  kind        text          not null check (kind in ('part', 'labour')),
  description text          not null check (char_length(description) between 2 and 80),
  qty         integer       not null default 1 check (qty between 1 and 99),
  unit_price  numeric(10,2) not null check (unit_price >= 0 and unit_price <= 100000),
  approval    text          not null default 'pending' check (approval in ('pending', 'approved', 'declined')),  -- set by guard_booking_item()
  decided_at  timestamptz,                                                     -- set by guard_booking_item()
  decided_by  uuid          references public.profiles (id) on delete set null,  -- set by guard_booking_item()
  added_by    uuid          references public.profiles (id) on delete set null,  -- filled by guard_booking_item()
  created_at  timestamptz   not null default now()
);

create index booking_items_booking_idx  on public.booking_items (booking_id, created_at);
create index booking_items_added_by_idx on public.booking_items (added_by);
create index booking_items_decided_by_idx on public.booking_items (decided_by);

-- One rating per completed booking, written once by its customer
-- (prepare_review()); after_review() notifies staff and the mechanic.
create table public.booking_reviews (
  booking_id  uuid        primary key references public.bookings (id) on delete cascade,
  customer_id uuid        not null default auth.uid() references public.profiles (id) on delete cascade,  -- set by prepare_review()
  rating      smallint    not null check (rating between 1 and 5),
  comment     text        not null default '' check (char_length(comment) <= 500),
  created_at  timestamptz not null default now()
);

create index booking_reviews_customer_idx on public.booking_reviews (customer_id);

-- Conversation on a booking between the customer, the front desk and the
-- assigned mechanic (prepare_message() / after_message()).
-- image_path: optional photo in the private chat-photos bucket under
-- <booking id>/. delivered_at / read_at: when the other side's app fetched /
-- opened it (mark_messages_delivered() / mark_messages_read(); the two sides
-- are the customer and the shop, see message_is_for()). Clients never update
-- or delete messages.
create table public.booking_messages (
  id           uuid        primary key default gen_random_uuid(),
  booking_id   uuid        not null references public.bookings (id) on delete cascade,
  sender_id    uuid        default auth.uid() references public.profiles (id) on delete set null,  -- set by prepare_message()
  body         text        not null,
  created_at   timestamptz not null default now(),
  image_path   text        unique,
  delivered_at timestamptz,
  read_at      timestamptz,
  constraint booking_messages_body_check
    check (char_length(body) <= 1000 and (char_length(body) >= 1 or image_path is not null))  -- text, a photo or both
);

create index booking_messages_booking_idx on public.booking_messages (booking_id, created_at);
create index booking_messages_sender_idx  on public.booking_messages (sender_id);
create index booking_messages_undelivered_idx on public.booking_messages (booking_id) where delivered_at is null;

-- PayMongo checkout sessions (written by the create-payment and
-- paymongo-webhook Edge Functions with the service role).
create table public.payment_sessions (
  id           text          primary key,  -- PayMongo checkout session id (cs_...)
  booking_id   uuid          not null references public.bookings (id) on delete cascade,
  customer_id  uuid          references public.profiles (id) on delete set null,
  amount       numeric(10,2) not null check (amount > 0),
  status       text          not null default 'open' check (status in ('open', 'paid')),
  payment_id   text          not null default '',
  method       text          not null default '',
  created_at   timestamptz   not null default now(),
  paid_at      timestamptz
);

create index payment_sessions_booking_idx  on public.payment_sessions (booking_id);
create index payment_sessions_customer_idx on public.payment_sessions (customer_id);

-- Customers waiting for a full time slot to open (prepare_waitlist() /
-- after_booking_waitlist()).
create table public.slot_waitlist (
  id            uuid        primary key default gen_random_uuid(),
  customer_id   uuid        not null default auth.uid() references public.profiles (id) on delete cascade,
  service_date  date        not null,
  time_slot     text        not null,
  created_at    timestamptz not null default now(),
  unique (customer_id, service_date, time_slot)
);

create index slot_waitlist_slot_idx on public.slot_waitlist (service_date, time_slot);

-- Every change to bookings, items, services, settings, closed days and roles
-- (audit_row()); changes holds {column: [old, new]} for updates and a copy of
-- the row for inserts and deletes. actor_id null = the system. Staff read it.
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


-- Job photos: files in the private job-photos bucket under <booking id>/.
-- Readable by anyone who can read the booking; added/removed by staff and the
-- assigned mechanic (max 12 per job). item_id links a photo to a part/labour line.
create table public.booking_photos (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  item_id     uuid references public.booking_items (id) on delete set null,
  path        text not null unique,
  kind        text not null default 'issue' check (kind in ('before', 'after', 'issue')),
  caption     text not null default '' check (char_length(caption) <= 120),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index booking_photos_booking_idx on public.booking_photos (booking_id, created_at);
create index booking_photos_item_idx on public.booking_photos (item_id) where item_id is not null;
create index booking_photos_uploader_idx on public.booking_photos (uploaded_by);

-- Discounts. One per job, stored on bookings.discount_*:
--   ''/'promo'/'senior'/'pwd'/'loyalty'; discount_code = promo code or the
--   senior/PWD ID number; discount_percent / discount_amount are a snapshot;
--   discount_total (pesos off) is set on completion, and a blank final_price
--   becomes services + approved items - discount_total.
-- Loyalty: a registered customer's job gets loyalty_percent off when they
-- already have loyalty_every - 1 completed visits since their last reward
-- (never stacked with another discount). Promo codes are staff-only; customers
-- check one with check_promo().
create table public.promo_codes (
  code              text primary key check (code ~ '^[A-Z0-9-]{3,20}$'),
  description       text not null default '' check (char_length(description) <= 80),
  percent_off       numeric(5,2)  check (percent_off > 0 and percent_off <= 100),
  amount_off        numeric(10,2) check (amount_off > 0),
  starts_on         date,
  ends_on           date,
  max_uses          integer check (max_uses > 0),
  once_per_customer boolean not null default true,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  check ((percent_off is null) <> (amount_off is null)),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);


-- Motorcycle issues: concerns the rider reports from the Garage (source 'rider')
-- and findings the shop logs from the Jobs card (source 'shop'). status: open
-- (needs attention) -> scheduled (linked to an open booking) -> resolved.
-- photo_path: '' or a file in bike-photos under the uploader's folder.
create table public.bike_issues (
  id            uuid primary key default gen_random_uuid(),
  motorcycle_id uuid not null references public.motorcycles (id) on delete cascade,
  source        text not null default 'rider' check (source in ('rider', 'shop')),
  category      text not null default 'other'
                check (category in ('engine', 'brakes', 'tires', 'electrical', 'fluids', 'chain', 'other')),
  title         text not null check (char_length(title) between 2 and 80),
  details       text not null default '' check (char_length(details) <= 500),
  status        text not null default 'open' check (status in ('open', 'scheduled', 'resolved')),
  photo_path    text not null default '',
  booking_id    uuid references public.bookings (id) on delete set null,
  reported_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  resolved_at   timestamptz
);

create index bike_issues_motorcycle_idx on public.bike_issues (motorcycle_id, created_at desc);
create index bike_issues_booking_idx    on public.bike_issues (booking_id) where booking_id is not null;
create index bike_issues_reporter_idx   on public.bike_issues (reported_by);

-- -----------------------------------------------------------------------------
-- 2. Helper functions
-- -----------------------------------------------------------------------------

-- True when the signed-in user is staff. SECURITY DEFINER so RLS policies can
-- call it without recursing into the profiles policy.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'staff');
$$;

-- The shop's calendar day. The database clock is UTC; the shop is UTC+8.
create or replace function public.shop_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Manila')::date;
$$;

-- Accepts 09XXXXXXXXX, 9XXXXXXXXX, +639XXXXXXXXX or 639XXXXXXXXX (spaces and
-- dashes ignored) and returns 09XXXXXXXXX. Returns null when it is not a valid
-- PH mobile number, and '' for empty input. Mirrors normalizePhone() in
-- src/lib/format.ts.
create or replace function public.normalize_ph_mobile(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare d text := regexp_replace(coalesce(raw, ''), '[^0-9]', '', 'g');
begin
  if d = '' then
    return '';
  end if;
  if d ~ '^639[0-9]{9}$' then
    d := '0' || substr(d, 3);
  elsif d ~ '^9[0-9]{9}$' then
    d := '0' || d;
  end if;
  if d ~ '^09[0-9]{9}$' then
    return d;
  end if;
  return null;
end;
$$;


-- Days the shop is closed every week: 0 = Sunday ... 6 = Saturday.
-- Must match CLOSED_WEEKDAYS in src/lib/constants.ts. Example: '{0}' closes Sundays.
create or replace function public.shop_closed_weekdays()
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select '{}'::integer[];
$$;

-- Shared date/slot checks for new and rescheduled bookings.
-- Slots: flexible drop-off windows ('8 AM-12 PM', '1 PM-5 PM') and exact times
-- every 30 minutes. Must match ALL_SLOTS in src/lib/constants.ts.
-- earliest: first allowed day (tomorrow for customers, today for staff).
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


-- Can the signed-in user read this booking? (customer, assigned mechanic, staff)
create or replace function public.can_read_booking(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bookings b
    where b.id = target
      and (b.customer_id = auth.uid() or b.assigned_mechanic_id = auth.uid() or public.is_staff())
  );
$$;

-- Can the signed-in user add/remove photos on this booking? (staff or the assigned
-- mechanic; never on cancelled / no-show jobs)
create or replace function public.can_photo_booking(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bookings b
    where b.id = target
      and b.status not in ('Cancelled', 'No-show')
      and (public.is_staff() or b.assigned_mechanic_id = auth.uid())
  );
$$;

-- The booking id at the start of a storage path, or null when it is not a uuid.
create or replace function public.photo_booking_id(path text)
returns uuid
language plpgsql
immutable
set search_path = public
as $$
begin
  return split_part(path, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

-- Is a message from `sender` on booking `b` addressed to `reader`'s side?
-- Two sides: the customer and the shop (front desk + assigned mechanic); on a
-- guest walk-in (no customer account) anyone else on the booking counts.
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

-- May the signed-in user post on this booking (reads it, conversation open)?
-- Used by the chat-photos storage policy.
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

-- The terms of a promo code, or an error saying why it can't be used.
create or replace function public.promo_terms(p_code text, for_customer uuid, exclude uuid default null,
                                              out percent_off numeric, out amount_off numeric, out description text)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  p    public.promo_codes%rowtype;
  used integer;
begin
  select * into p from public.promo_codes where code = upper(trim(coalesce(p_code, '')));
  if not found or not p.active then
    raise exception 'That promo code is not valid';
  end if;
  if p.starts_on is not null and public.shop_today() < p.starts_on then
    raise exception 'That promo code starts on %', to_char(p.starts_on, 'Mon FMDD');
  end if;
  if p.ends_on is not null and public.shop_today() > p.ends_on then
    raise exception 'That promo code has expired';
  end if;

  perform pg_advisory_xact_lock(hashtext('promo:' || p.code));
  if p.max_uses is not null then
    select count(*) into used from public.bookings
     where discount_kind = 'promo' and discount_code = p.code
       and status not in ('Cancelled', 'No-show') and id is distinct from exclude;
    if used >= p.max_uses then
      raise exception 'That promo code has been fully used';
    end if;
  end if;
  if p.once_per_customer and for_customer is not null and exists (
    select 1 from public.bookings
     where discount_kind = 'promo' and discount_code = p.code and customer_id = for_customer
       and status not in ('Cancelled', 'No-show') and id is distinct from exclude
  ) then
    raise exception 'You have already used that promo code';
  end if;

  percent_off := p.percent_off;
  amount_off  := p.amount_off;
  description := p.description;
end;
$$;

-- Fills discount_percent / discount_amount from discount_kind + discount_code.
create or replace function public.apply_discount_terms(b public.bookings, by_staff boolean)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
begin
  b.discount_kind    := coalesce(b.discount_kind, '');
  b.discount_code    := upper(trim(coalesce(b.discount_code, '')));
  b.discount_percent := 0;
  b.discount_amount  := 0;
  b.discount_total   := null;
  if b.discount_kind = '' and b.discount_code <> '' then
    b.discount_kind := 'promo';
  end if;

  if b.discount_kind = '' then
    b.discount_code := '';
  elsif b.discount_kind = 'promo' then
    select * into t from public.promo_terms(b.discount_code, b.customer_id, b.id);
    b.discount_percent := coalesce(t.percent_off, 0);
    b.discount_amount  := coalesce(t.amount_off, 0);
  elsif b.discount_kind in ('senior', 'pwd') then
    if not by_staff then
      raise exception 'Senior citizen and PWD discounts are given at the shop when you show your ID';
    end if;
    if char_length(b.discount_code) < 4 then
      raise exception 'Enter the % ID number', case b.discount_kind when 'senior' then 'senior citizen' else 'PWD' end;
    end if;
    select coalesce(max(senior_pwd_percent), 20) into b.discount_percent from public.shop_settings;
  else
    raise exception 'The loyalty reward is applied automatically when the job is completed';
  end if;
  return b;
end;
$$;


-- -----------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------

-- New auth user -> profiles row. Name, phone and address come from sign-up
-- metadata; invalid values are dropped instead of failing the sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone, address)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(public.normalize_ph_mobile(new.raw_user_meta_data->>'phone'), ''),
    left(trim(coalesce(new.raw_user_meta_data->>'address', '')), 200)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- BEFORE INSERT on bookings: validate and overwrite anything the client
-- should not control (owner, price snapshot, status, staff-only fields).
-- Customers book for themselves from tomorrow. Staff may book from today for
-- a registered customer (one of their motorcycles) or a guest walk-in
-- (customer_id / motorcycle_id null, details in the walk_in_* columns).
-- The client sends services: [{id}] (1-5); this stores the snapshot
-- [{id, title, price}], service_id = the first, service_title = the titles
-- joined with " + " and price = the total.
create or replace function public.prepare_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid      uuid    := auth.uid();
  by_staff boolean;
  phone    text;
  ids      text[];
  snapshot jsonb;
  found_n  integer;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  by_staff := public.is_staff();

  if not by_staff then
    new.customer_id := uid;
  end if;

  -- Service ids from the services list, or the single service_id (older app).
  select coalesce(array_agg(e->>'id' order by n), '{}') into ids
  from jsonb_array_elements(case when jsonb_typeof(new.services) = 'array' then new.services else '[]'::jsonb end)
       with ordinality as t(e, n)
  where coalesce(e->>'id', '') <> '';
  if cardinality(ids) = 0 then
    ids := array[new.service_id];
  end if;
  if cardinality(ids) > 5 then
    raise exception 'You can book up to 5 services at once';
  end if;
  if cardinality(ids) <> (select count(distinct x) from unnest(ids) as x) then
    raise exception 'Each service can only be booked once';
  end if;

  select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'price', s.price) order by array_position(ids, s.id)),
         count(*)
    into snapshot, found_n
  from public.services s
  where s.id = any (ids) and s.active;
  if found_n <> cardinality(ids) then
    raise exception 'That service is not available';
  end if;

  if new.customer_id is null then
    -- Guest walk-in (staff only, since customers always get their own id above).
    new.motorcycle_id := null;
    new.walk_in_name  := trim(coalesce(new.walk_in_name, ''));
    new.walk_in_bike  := trim(coalesce(new.walk_in_bike, ''));
    new.walk_in_plate := upper(trim(coalesce(new.walk_in_plate, '')));
    phone := public.normalize_ph_mobile(new.walk_in_phone);
    if char_length(new.walk_in_name) < 2 or char_length(new.walk_in_name) > 60 then
      raise exception 'Enter the customer''s name';
    end if;
    if char_length(new.walk_in_bike) < 2 or char_length(new.walk_in_bike) > 60 then
      raise exception 'Enter the motorcycle model';
    end if;
    if char_length(new.walk_in_plate) < 3 or char_length(new.walk_in_plate) > 15 then
      raise exception 'Enter the plate number';
    end if;
    if phone is null then
      raise exception 'Enter a valid mobile number, e.g. 0917 123 4567';
    end if;
    new.walk_in_phone := phone;
  else
    if not exists (
      select 1 from public.motorcycles where id = new.motorcycle_id and owner_id = new.customer_id
    ) then
      raise exception 'Motorcycle not found';
    end if;
    new.walk_in_name  := '';
    new.walk_in_phone := '';
    new.walk_in_bike  := '';
    new.walk_in_plate := '';
  end if;

  perform public.check_booking_slot(
    new.service_date,
    new.time_slot,
    case when by_staff then public.shop_today() else public.shop_today() + 1 end
  );

  new := public.apply_discount_terms(new, by_staff);

  new.services             := snapshot;
  new.service_id           := ids[1];
  new.service_title        := (select string_agg(e->>'title', ' + ' order by n) from jsonb_array_elements(snapshot) with ordinality as t(e, n));
  new.price                := (select sum((e->>'price')::numeric) from jsonb_array_elements(snapshot) as e);
  new.status               := 'Pending';
  new.delay_reason         := '';
  new.cancel_reason        := '';
  new.mechanic_notes       := '';
  new.final_price          := null;
  new.final_odometer       := null;
  new.assigned_mechanic_id := null;
  new.booked_by            := uid;
  new.reminded_at          := null;
  new.created_at           := now();
  new.updated_at           := now();
  return new;
end;
$$;

create trigger bookings_prepare
  before insert on public.bookings
  for each row execute function public.prepare_booking();


-- BEFORE INSERT/UPDATE on bookings (named to run after bookings_guard and
-- bookings_prepare): an active booking may only take a slot that still has
-- room. The advisory lock makes concurrent bookings of the same slot wait
-- for each other. A full slot raises 23505, shown by the app as "that time
-- was just taken".
create or replace function public.enforce_slot_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cap    integer;
  booked integer;
begin
  if new.status not in ('Pending', 'In Progress', 'Delayed') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.service_date = old.service_date and new.time_slot = old.time_slot then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('motocare-slot ' || new.service_date || ' ' || new.time_slot, 0));

  select coalesce(max(slot_capacity), 1) into cap from public.shop_settings;
  select count(*) into booked
  from public.bookings
  where service_date = new.service_date
    and time_slot = new.time_slot
    and status in ('Pending', 'In Progress', 'Delayed')
    and id <> new.id;

  if booked >= cap then
    raise exception 'That time is fully booked. Please choose another.' using errcode = 'unique_violation';
  end if;
  return new;
end;
$$;

create trigger bookings_slot_capacity
  before insert or update on public.bookings
  for each row execute function public.enforce_slot_capacity();


-- BEFORE UPDATE on bookings: who may change which columns, and which status
-- moves are allowed:
--   Pending     -> In Progress, Cancelled, No-show (staff, on/after the day)
--   In Progress -> Delayed, Completed, Cancelled
--   Delayed     -> In Progress, Completed, Cancelled
--   Completed / Cancelled / No-show are closed.
-- Pending bookings can be rescheduled (service_date / time_slot) by staff
-- (from today) and by the customer (from tomorrow). A reschedule clears
-- reminded_at so the customer is reminded again for the new day.
create or replace function public.guard_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid         uuid := auth.uid();
  my_role     text;
  actor       text;
  allowed     text[];
  changed     text[];
  bike_odo    integer;
  rescheduled boolean;
  waiting     integer;
  subtotal    numeric;
  every_n     integer;
  reward_pct  numeric;
  last_reward timestamptz;
  visits      integer;
begin
  if uid is null then
    if old.status in ('Completed', 'Cancelled', 'No-show') and new.status = old.status then
      new.updated_at := old.updated_at;
    else
      new.updated_at := now();
    end if;
    return new;
  end if;

  select role into my_role from public.profiles where id = uid;

  if my_role = 'staff' then
    actor   := 'staff';
    allowed := array['status', 'delay_reason', 'cancel_reason', 'mechanic_notes', 'final_price', 'final_odometer',
                     'assigned_mechanic_id', 'service_date', 'time_slot', 'payment_method',
                     'discount_kind', 'discount_code'];
  elsif my_role = 'mechanic' and old.assigned_mechanic_id = uid then
    actor   := 'mechanic';
    allowed := array['status', 'delay_reason', 'mechanic_notes', 'final_price', 'final_odometer'];
  elsif old.customer_id = uid then
    actor   := 'customer';
    allowed := array['status', 'cancel_reason', 'service_date', 'time_slot'];
  else
    raise exception 'Not allowed';
  end if;

  select coalesce(array_agg(n.key), '{}') into changed
  from jsonb_each(to_jsonb(new)) n
  where n.key <> 'updated_at' and n.value is distinct from (to_jsonb(old) -> n.key);

  if cardinality(changed) = 0 then
    return new;
  end if;

  if not changed <@ allowed then
    raise exception 'Not allowed to change: %',
      array_to_string(array(select unnest(changed) except select unnest(allowed)), ', ');
  end if;

  if 'payment_method' = any(changed) then
    if changed <> array['payment_method'] then
      raise exception 'Record the payment on its own';
    end if;
    if old.status <> 'Completed' then
      raise exception 'Payments are recorded once the job is completed';
    end if;
    if new.payment_method = '' then
      if old.payment_ref <> '' then
        raise exception 'This job was paid online. Refunds are made in the PayMongo dashboard.';
      end if;
      new.paid_at := null;
      new.paid_by := null;
    elsif old.payment_method = '' then
      new.paid_at := now();
      new.paid_by := uid;
    end if;
    return new;
  end if;

  if old.status in ('Completed', 'Cancelled', 'No-show') then
    raise exception 'This job is already closed';
  end if;

  if 'discount_kind' = any(changed) or 'discount_code' = any(changed) then
    if new.status is distinct from old.status then
      raise exception 'Change the discount or the status, not both at once';
    end if;
    new := public.apply_discount_terms(new, true);
  end if;

  rescheduled := new.service_date is distinct from old.service_date
              or new.time_slot is distinct from old.time_slot;

  if rescheduled then
    if new.status is distinct from old.status then
      raise exception 'Change the date or the status, not both at once';
    end if;
    if old.status <> 'Pending' then
      raise exception 'Only bookings that have not started can be rescheduled';
    end if;
    perform public.check_booking_slot(
      new.service_date,
      new.time_slot,
      case when actor = 'customer' then public.shop_today() + 1 else public.shop_today() end
    );
    new.reminded_at := null;
  end if;

  if new.status is distinct from old.status then
    if actor = 'customer' and not (old.status = 'Pending' and new.status = 'Cancelled') then
      raise exception 'You can only cancel a booking that is still pending';
    end if;
    if actor = 'mechanic' and new.status = 'Cancelled' then
      raise exception 'Only the front desk can cancel a booking';
    end if;
    if new.status = 'No-show' and actor <> 'staff' then
      raise exception 'Only the front desk can mark a no-show';
    end if;
    if not (
         (old.status = 'Pending'     and new.status in ('In Progress', 'Cancelled', 'No-show'))
      or (old.status = 'In Progress' and new.status in ('Delayed', 'Completed', 'Cancelled'))
      or (old.status = 'Delayed'     and new.status in ('In Progress', 'Completed', 'Cancelled'))
    ) then
      raise exception 'A job cannot go from % to %', old.status, new.status;
    end if;
    if new.status = 'No-show' and old.service_date > public.shop_today() then
      raise exception 'A booking can only be marked as a no-show on or after its date';
    end if;
  elsif actor = 'customer' and not changed <@ array['service_date', 'time_slot'] then
    raise exception 'You can only cancel or reschedule a booking that is still pending';
  end if;

  if new.status = 'Cancelled' and actor = 'staff' and char_length(trim(new.cancel_reason)) < 3 then
    raise exception 'Enter a reason for cancelling';
  end if;

  if new.status = 'Delayed' and char_length(trim(new.delay_reason)) < 3 then
    raise exception 'Enter the reason for the delay';
  end if;

  if new.status = 'Completed' then
    if new.final_odometer is null then
      raise exception 'Final odometer is required to complete a job';
    end if;
    select odometer into bike_odo from public.motorcycles where id = new.motorcycle_id;
    if new.final_odometer < bike_odo then
      raise exception 'Final odometer cannot be lower than the current reading (% km)', bike_odo;
    end if;
    select count(*) into waiting from public.booking_items where booking_id = new.id and approval = 'pending';
    if waiting > 0 then
      raise exception '% item(s) still waiting for the customer''s approval. Record their answer or remove the items first.', waiting;
    end if;

    subtotal := new.price + coalesce(
      (select sum(qty * unit_price) from public.booking_items where booking_id = new.id and approval = 'approved'), 0);

    -- Loyalty reward: the Nth completed visit since the last reward.
    if new.discount_kind = '' and new.customer_id is not null then
      select coalesce(max(loyalty_every), 0), coalesce(max(loyalty_percent), 0) into every_n, reward_pct from public.shop_settings;
      if every_n >= 2 and reward_pct > 0 then
        select max(updated_at) into last_reward from public.bookings
         where customer_id = new.customer_id and status = 'Completed' and discount_kind = 'loyalty';
        select count(*) into visits from public.bookings
         where customer_id = new.customer_id and status = 'Completed' and id <> new.id
           and (last_reward is null or updated_at > last_reward);
        if visits >= every_n - 1 then
          new.discount_kind    := 'loyalty';
          new.discount_code    := '';
          new.discount_percent := reward_pct;
          new.discount_amount  := 0;
        end if;
      end if;
    end if;

    new.discount_total := case
      when new.discount_kind = '' then 0
      else least(subtotal, round(subtotal * new.discount_percent / 100, 2) + new.discount_amount)
    end;
    if new.final_price is null then
      new.final_price := subtotal - new.discount_total;
    end if;
    if new.final_price < 0 then
      raise exception 'Final price cannot be negative';
    end if;
  end if;

  if new.assigned_mechanic_id is distinct from old.assigned_mechanic_id
     and new.assigned_mechanic_id is not null
     and not exists (
       select 1 from public.profiles where id = new.assigned_mechanic_id and role in ('mechanic', 'staff')
     ) then
    raise exception 'That person is not a mechanic';
  end if;

  if new.status <> 'Delayed' then
    new.delay_reason := '';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger bookings_guard
  before update on public.bookings
  for each row execute function public.guard_booking_update();


-- AFTER INSERT/UPDATE on bookings: notify the customer on status changes and
-- reschedules (guests have no account, so they get nothing), the mechanic on
-- assignment and reschedules, and every staff account when the customer
-- books, cancels or reschedules (not for bookings staff made). Update the
-- bike's odometer on completion.
create or replace function public.after_booking_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  by_customer boolean := auth.uid() is not null and auth.uid() = new.customer_id;
  rescheduled boolean := tg_op = 'UPDATE'
                         and (new.service_date is distinct from old.service_date
                              or new.time_slot is distinct from old.time_slot);
  slot_label  text    := to_char(new.service_date, 'Mon FMDD') || ', ' || new.time_slot;
  customer    text;
  staff_msg   text;
begin
  -- Customer (guests have no account to notify)
  if new.customer_id is not null then
    if tg_op = 'INSERT' or new.status is distinct from old.status then
      insert into public.notifications (user_id, booking_id, subject)
      values (
        new.customer_id,
        new.id,
        case new.status
          when 'Pending'     then 'Booking ' || new.ticket || ' received'
          when 'In Progress' then 'Work on your motorcycle has started (' || new.ticket || ')'
          when 'Delayed'     then 'Your repair is delayed (' || new.ticket || '): ' || new.delay_reason
          when 'Completed'   then 'Your motorcycle is ready for pickup (' || new.ticket || ')'
          when 'Cancelled'   then 'Booking ' || new.ticket || ' was cancelled'
                                  || case when new.cancel_reason <> '' then ': ' || new.cancel_reason else '' end
          when 'No-show'     then 'You missed your appointment (' || new.ticket || '). Book again any time.'
        end
      );
    end if;

    if rescheduled then
      insert into public.notifications (user_id, booking_id, subject)
      values (new.customer_id, new.id, 'Booking ' || new.ticket || ' moved to ' || slot_label);
    end if;

    if tg_op = 'UPDATE' and old.payment_method = '' and new.payment_method <> '' then
      insert into public.notifications (user_id, booking_id, subject)
      values (
        new.customer_id,
        new.id,
        'Payment received for ' || new.ticket || ': ₱' || to_char(coalesce(new.final_price, new.price), 'FM999,999,990.00')
          || case new.payment_method when 'cash' then ' (cash)' when 'gcash' then ' (GCash)' when 'maya' then ' (Maya)' when 'card' then ' (card)' else '' end
          || case when new.payment_ref <> '' then ', paid online' else '' end
          || '. Thank you!'
      );
    end if;
  end if;

  -- Mechanic
  if tg_op = 'UPDATE'
     and new.assigned_mechanic_id is distinct from old.assigned_mechanic_id
     and new.assigned_mechanic_id is not null then
    insert into public.notifications (user_id, booking_id, subject)
    values (
      new.assigned_mechanic_id,
      new.id,
      'New job assigned: ' || new.service_title || ' on ' || slot_label || ' (' || new.ticket || ')'
    );
  elsif rescheduled and new.assigned_mechanic_id is not null then
    insert into public.notifications (user_id, booking_id, subject)
    values (new.assigned_mechanic_id, new.id, 'Job ' || new.ticket || ' moved to ' || slot_label);
  end if;

  -- Front desk: only for changes the customer made themselves
  if by_customer then
    select coalesce(nullif(full_name, ''), email) into customer from public.profiles where id = new.customer_id;
    staff_msg := case
      when tg_op = 'INSERT' then
        'New booking ' || new.ticket || ': ' || new.service_title || ' on ' || slot_label || ' (' || customer || ')'
      when new.status = 'Cancelled' and old.status <> 'Cancelled' then
        customer || ' cancelled booking ' || new.ticket || ' (' || slot_label || ')'
          || case when new.cancel_reason <> '' then ': ' || new.cancel_reason else '' end
      when rescheduled then
        customer || ' moved booking ' || new.ticket || ' to ' || slot_label
    end;
    if staff_msg is not null then
      insert into public.notifications (user_id, booking_id, subject)
      select p.id, new.id, staff_msg
      from public.profiles p
      where p.role = 'staff' and p.id <> new.customer_id;
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status = 'Completed' and old.status <> 'Completed' and new.motorcycle_id is not null then
    update public.motorcycles
       set odometer        = new.final_odometer,
           next_service_km = new.final_odometer + 3000
     where id = new.motorcycle_id;
  end if;
  return null;
end;
$$;

create trigger bookings_after
  after insert or update on public.bookings
  for each row execute function public.after_booking_change();


-- BEFORE UPDATE on motorcycles: owners may fix model/plate and raise (never
-- lower) the odometer; only staff change next_service_km; nobody changes the owner.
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

create trigger motorcycles_guard
  before update on public.motorcycles
  for each row execute function public.guard_motorcycle_update();

-- BEFORE INSERT/UPDATE OF photo_path on motorcycles: the photo must be a file
-- the owner uploaded to their own folder in the bike-photos bucket.
create or replace function public.check_motorcycle_photo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.photo_path := coalesce(new.photo_path, '');
  if new.photo_path = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.photo_path = old.photo_path then
    return new;
  end if;
  if split_part(new.photo_path, '/', 1) <> new.owner_id::text
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'bike-photos' and o.name = new.photo_path) then
    raise exception 'Upload the photo again';
  end if;
  return new;
end;
$$;

create trigger motorcycles_photo
  before insert or update of photo_path on public.motorcycles
  for each row execute function public.check_motorcycle_photo();

-- The photo must be '' or a file the signed-in user uploaded to their own folder.
create or replace function public.check_issue_photo(path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(path, '') = '' then
    return;
  end if;
  if split_part(path, '/', 1) <> coalesce(auth.uid()::text, '')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'bike-photos' and o.name = path) then
    raise exception 'Upload the photo again';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- BEFORE INSERT: author, source and a clean starting state
-- -----------------------------------------------------------------------------
create or replace function public.prepare_bike_issue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid   uuid := auth.uid();
  owner uuid;
begin
  if uid is null then
    return new; -- service role / SQL editor
  end if;
  select m.owner_id into owner from public.motorcycles m where m.id = new.motorcycle_id;
  if owner is null then
    raise exception 'Motorcycle not found';
  end if;

  new.reported_by := uid;
  new.source      := case when owner = uid then 'rider' else 'shop' end;
  new.status      := 'open';
  new.booking_id  := null;
  new.resolved_at := null;
  new.title       := btrim(new.title);
  new.details     := btrim(coalesce(new.details, ''));
  new.photo_path  := coalesce(new.photo_path, '');
  new.created_at  := now();
  new.updated_at  := now();
  perform public.check_issue_photo(new.photo_path);
  return new;
end;
$$;

create trigger bike_issues_prepare
  before insert on public.bike_issues
  for each row execute function public.prepare_bike_issue();

-- -----------------------------------------------------------------------------
-- BEFORE UPDATE: who may change what, and the status moves
-- -----------------------------------------------------------------------------
create or replace function public.guard_bike_issue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid      uuid := auth.uid();
  owner    uuid;
  staff    boolean;
  is_owner boolean;
  b        public.bookings%rowtype;
begin
  -- sync_bike_issues() (booking completed / cancelled) and the service role
  if uid is null or pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.motorcycle_id is distinct from old.motorcycle_id
     or new.source is distinct from old.source
     or new.reported_by is distinct from old.reported_by
     or new.created_at is distinct from old.created_at then
    raise exception 'This change is not allowed';
  end if;

  select m.owner_id into owner from public.motorcycles m where m.id = old.motorcycle_id;
  staff    := public.is_staff();
  is_owner := owner = uid;

  -- Content: rider issues belong to the owner, findings to the shop.
  if new.title is distinct from old.title
     or new.details is distinct from old.details
     or new.category is distinct from old.category
     or new.photo_path is distinct from old.photo_path then
    if not (staff or (old.source = 'rider' and is_owner) or (old.source = 'shop' and not is_owner)) then
      raise exception 'Only the person who logged this can edit it';
    end if;
    new.title   := btrim(new.title);
    new.details := btrim(coalesce(new.details, ''));
    if new.photo_path is distinct from old.photo_path then
      perform public.check_issue_photo(new.photo_path);
    end if;
  end if;

  -- Status
  if new.status = 'scheduled' then
    if new.booking_id is null then
      raise exception 'Book a service to schedule this issue';
    end if;
    if new.booking_id is distinct from old.booking_id or old.status <> 'scheduled' then
      select * into b from public.bookings where id = new.booking_id;
      if not found
         or b.motorcycle_id is distinct from old.motorcycle_id
         or b.status not in ('Pending', 'In Progress', 'Delayed')
         or not (b.customer_id = uid or staff or b.assigned_mechanic_id = uid) then
        raise exception 'That booking cannot be linked to this issue';
      end if;
    end if;
    new.resolved_at := null;
  elsif new.status = 'open' then
    new.booking_id  := null;
    new.resolved_at := null;
  elsif new.status = 'resolved' then
    if old.status <> 'resolved' then
      new.resolved_at := now();
    end if;
    -- keeps booking_id: the job that fixed it
    if new.booking_id is distinct from old.booking_id then
      raise exception 'This change is not allowed';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger bike_issues_guard
  before update on public.bike_issues
  for each row execute function public.guard_bike_issue();

-- -----------------------------------------------------------------------------
-- AFTER UPDATE OF status ON bookings: keep linked issues in step
-- -----------------------------------------------------------------------------
create or replace function public.sync_bike_issues()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = old.status then
    return null;
  end if;
  if new.status = 'Completed' then
    update public.bike_issues
       set status = 'resolved', resolved_at = now(), updated_at = now()
     where booking_id = new.id and status = 'scheduled';
  elsif new.status in ('Cancelled', 'No-show') then
    update public.bike_issues
       set status = 'open', booking_id = null, updated_at = now()
     where booking_id = new.id and status = 'scheduled';
  end if;
  return null;
end;
$$;

create trigger bookings_sync_issues
  after update of status on public.bookings
  for each row execute function public.sync_bike_issues();


-- AFTER INSERT on notifications: ping the send-notification-email Edge Function
-- once per statement. pg_net sends the request after commit; errors never
-- block a booking.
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

create trigger notifications_email
  after insert on public.notifications
  for each statement execute function public.ping_email_sender();

-- Email queue claim (service role only, called by the Edge Function): marks up
-- to max_rows as 'sending' so two runs never email the same row. Rows stuck in
-- 'sending' for 10 minutes (a crashed run) are retried.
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

-- AFTER INSERT on notifications: ping the send-push Edge Function once per
-- statement (after commit, via pg_net); errors never block a booking.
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

create trigger notifications_push
  after insert on public.notifications
  for each statement execute function public.ping_push_sender();

-- Push queue claim (service role only, called by send-push). Like
-- claim_pending_emails(), plus: a push older than an hour is no longer news,
-- so it is skipped instead of sent.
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

-- Day-before reminders (run daily by pg_cron, section 7): notifies every
-- customer with a pending booking tomorrow (shop time) that has not been
-- reminded yet, so the email queue sends it too. Returns how many were queued.
create or replace function public.send_appointment_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare sent integer;
begin
  with due as (
    update public.bookings
       set reminded_at = now()
     where status = 'Pending'
       and service_date = public.shop_today() + 1
       and reminded_at is null
       and customer_id is not null
    returning id, customer_id, ticket, service_title, time_slot
  ), queued as (
    insert into public.notifications (user_id, booking_id, subject)
    select customer_id, id,
           'Reminder: ' || service_title || ' tomorrow at ' || time_slot || ' (' || ticket || ')'
    from due
    returning 1
  )
  select count(*) into sent from queued;
  return sent;
end;
$$;


-- BEFORE INSERT/UPDATE/DELETE on booking_items: only staff or the assigned
-- mechanic, only while the job is still open (not completed, cancelled or a
-- no-show), and an item never moves to another booking.
create or replace function public.guard_booking_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid       uuid := auth.uid();
  b         public.bookings%rowtype;
  is_worker boolean;
begin
  -- SQL editor / service role: no checks.
  if uid is null then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' and new.booking_id is distinct from old.booking_id then
    raise exception 'An item cannot be moved to another booking';
  end if;

  select * into b from public.bookings where id = coalesce(new.booking_id, old.booking_id);
  if not found then
    raise exception 'Booking not found';
  end if;
  is_worker := public.is_staff() or b.assigned_mechanic_id = uid;

  if not is_worker then
    -- The booking's customer answering an approval request: approval only, once.
    if tg_op <> 'UPDATE' or b.customer_id is distinct from uid then
      raise exception 'Only the front desk or the assigned mechanic can change parts and labour';
    end if;
    if b.status in ('Completed', 'Cancelled', 'No-show') then
      raise exception 'This job is already closed';
    end if;
    if (to_jsonb(new) - 'approval') is distinct from (to_jsonb(old) - 'approval') then
      raise exception 'You can only approve or decline an item';
    end if;
    if old.approval <> 'pending' then
      raise exception 'You have already answered for this item';
    end if;
    if new.approval not in ('approved', 'declined') then
      raise exception 'Approve or decline the item';
    end if;
    new.decided_at := now();
    new.decided_by := uid;
    return new;
  end if;

  if b.status in ('Completed', 'Cancelled', 'No-show') then
    raise exception 'This job is already closed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  new.description := trim(new.description);
  if tg_op = 'INSERT' then
    new.added_by   := uid;
    new.created_at := now();
  else
    new.added_by   := old.added_by;
    new.created_at := old.created_at;
  end if;

  if b.customer_id is null then
    -- Guest walk-in: agreed at the counter.
    new.approval := 'approved';
  elsif tg_op = 'INSERT' then
    -- Staff may record that the customer agreed in person; anything else waits.
    if not (public.is_staff() and new.approval = 'approved') then
      new.approval := 'pending';
    end if;
  elsif new.approval is distinct from old.approval then
    if not public.is_staff() then
      raise exception 'Only the front desk can answer for the customer';
    end if;
  elsif (new.kind, new.description, new.qty, new.unit_price) is distinct from (old.kind, old.description, old.qty, old.unit_price) then
    -- Changed after the customer saw it: ask again.
    new.approval := 'pending';
  end if;

  if new.approval = 'pending' then
    new.decided_at := null;
    new.decided_by := null;
  elsif tg_op = 'INSERT' or new.approval is distinct from old.approval then
    new.decided_at := now();
    new.decided_by := uid;
  else
    new.decided_at := old.decided_at;
    new.decided_by := old.decided_by;
  end if;
  return new;
end;
$$;

create trigger booking_items_guard
  before insert or update or delete on public.booking_items
  for each row execute function public.guard_booking_item();

-- AFTER INSERT/UPDATE on booking_items: ask the customer when an item needs
-- their approval, and tell staff and the mechanic when the customer answers.
create or replace function public.after_booking_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b        public.bookings%rowtype;
  customer text;
  label    text := case when new.qty > 1 then new.qty || ' × ' else '' end || new.description
                   || ' (₱' || to_char(new.qty * new.unit_price, 'FM999,999,990.00') || ')';
begin
  select * into b from public.bookings where id = new.booking_id;
  if b.customer_id is null then
    return null;
  end if;

  if new.approval = 'pending'
     and (tg_op = 'INSERT' or old.approval <> 'pending'
          or (new.kind, new.description, new.qty, new.unit_price) is distinct from (old.kind, old.description, old.qty, old.unit_price)) then
    insert into public.notifications (user_id, booking_id, subject)
    values (b.customer_id, b.id, 'Approval needed on ' || b.ticket || ': ' || label || '. Open Status to approve or decline.');
  end if;

  if tg_op = 'UPDATE' and old.approval = 'pending' and new.approval <> 'pending' and new.decided_by = b.customer_id then
    select coalesce(nullif(full_name, ''), email) into customer from public.profiles where id = b.customer_id;
    insert into public.notifications (user_id, booking_id, subject)
    select p.id, b.id, customer || ' ' || new.approval || ' ' || label || ' on ' || b.ticket
    from public.profiles p
    where (p.role = 'staff' or p.id = b.assigned_mechanic_id) and p.id <> b.customer_id;
  end if;
  return null;
end;
$$;

create trigger booking_items_after
  after insert or update on public.booking_items
  for each row execute function public.after_booking_item();

-- BEFORE INSERT on booking_reviews: the booking's own customer, once it is
-- completed. The primary key allows one review per booking.
create or replace function public.prepare_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b   public.bookings%rowtype;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  select * into b from public.bookings where id = new.booking_id;
  if not found or b.customer_id is distinct from uid then
    raise exception 'You can only rate your own bookings';
  end if;
  if b.status <> 'Completed' then
    raise exception 'You can rate a service once it is completed';
  end if;

  new.customer_id := uid;
  new.comment     := trim(coalesce(new.comment, ''));
  new.created_at  := now();
  return new;
end;
$$;

create trigger booking_reviews_prepare
  before insert on public.booking_reviews
  for each row execute function public.prepare_review();

-- AFTER INSERT on booking_reviews: tell every staff account and the assigned
-- mechanic (if any) about the new rating.
create or replace function public.after_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b        public.bookings%rowtype;
  customer text;
  msg      text;
begin
  select * into b from public.bookings where id = new.booking_id;
  select coalesce(nullif(full_name, ''), email) into customer from public.profiles where id = new.customer_id;
  msg := customer || ' rated ' || b.ticket || ' (' || b.service_title || ') ' || new.rating || '/5'
         || case when new.comment <> '' then ': ' || left(new.comment, 120) else '' end;

  insert into public.notifications (user_id, booking_id, subject)
  select p.id, b.id, msg
  from public.profiles p
  where (p.role = 'staff' or p.id = b.assigned_mechanic_id) and p.id <> new.customer_id;
  return null;
end;
$$;

create trigger booking_reviews_after
  after insert on public.booking_reviews
  for each row execute function public.after_review();


-- BEFORE / AFTER INSERT on booking_messages: the sender is the signed-in
-- user, the conversation closes 30 days after the job is closed, a photo must
-- be one the sender uploaded to the booking's chat-photos folder, and the
-- others on the booking are notified (kind 'message').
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

create trigger booking_messages_prepare
  before insert on public.booking_messages
  for each row execute function public.prepare_message();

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

create trigger booking_messages_after
  after insert on public.booking_messages
  for each row execute function public.after_message();

-- BEFORE INSERT on slot_waitlist: own entries, valid future slot, at most 10.
create or replace function public.prepare_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  new.customer_id := auth.uid();
  new.created_at  := now();
  perform public.check_booking_slot(new.service_date, new.time_slot, public.shop_today() + 1);
  if (select count(*) from public.slot_waitlist
       where customer_id = new.customer_id and service_date > public.shop_today()) >= 10 then
    raise exception 'You are already waiting for 10 times. Remove one first.';
  end if;
  return new;
end;
$$;

create trigger slot_waitlist_prepare
  before insert on public.slot_waitlist
  for each row execute function public.prepare_waitlist();

-- AFTER INSERT/UPDATE on bookings: notify the waitlist when a future slot
-- frees up; drop the booker's own entry for the slot they took.
create or replace function public.after_booking_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.customer_id is not null then
    delete from public.slot_waitlist
     where customer_id = new.customer_id
       and service_date = new.service_date
       and time_slot = new.time_slot;
  end if;

  if tg_op = 'UPDATE'
     and old.status in ('Pending', 'In Progress', 'Delayed')
     and (new.status not in ('Pending', 'In Progress', 'Delayed')
          or new.service_date is distinct from old.service_date
          or new.time_slot is distinct from old.time_slot)
     and old.service_date > public.shop_today() then
    with freed as (
      delete from public.slot_waitlist
       where service_date = old.service_date
         and time_slot = old.time_slot
         and customer_id is distinct from old.customer_id
      returning customer_id
    )
    insert into public.notifications (user_id, booking_id, subject, kind)
    select customer_id, null,
           'A spot opened on ' || to_char(old.service_date, 'Mon FMDD') || ', ' || old.time_slot
             || '. Book it now before someone else does.',
           'waitlist'
    from freed;
  end if;
  return null;
end;
$$;

create trigger bookings_waitlist
  after insert or update on public.bookings
  for each row execute function public.after_booking_waitlist();

-- Audit log (trigger arguments = columns to leave out).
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
    coalesce(rec ->> 'id', rec ->> 'day', rec ->> 'code', ''),
    case tg_table_name
      when 'bookings'      then (rec ->> 'id')::uuid
      when 'booking_items' then (rec ->> 'booking_id')::uuid
    end,
    (select id from public.profiles where id = auth.uid()),
    lower(tg_op),
    diff
  );
  return null;
end;
$$;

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


create or replace function public.prepare_booking_photo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.photo_booking_id(new.path) is distinct from new.booking_id then
    raise exception 'The photo must be stored under its booking';
  end if;
  if new.item_id is not null
     and not exists (select 1 from public.booking_items where id = new.item_id and booking_id = new.booking_id) then
    raise exception 'That item is not on this job';
  end if;
  new.caption     := trim(coalesce(new.caption, ''));
  new.uploaded_by := auth.uid();
  new.created_at  := now();
  return new;
end;
$$;

create trigger booking_photos_prepare
  before insert on public.booking_photos
  for each row execute function public.prepare_booking_photo();

-- Keep at most 12 photos per job.
create or replace function public.limit_booking_photos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('photos:' || new.booking_id::text));
  if (select count(*) from public.booking_photos where booking_id = new.booking_id) >= 12 then
    raise exception 'A job can have up to 12 photos. Remove one first.';
  end if;
  return new;
end;
$$;

create trigger booking_photos_limit
  before insert on public.booking_photos
  for each row execute function public.limit_booking_photos();

create trigger promo_codes_audit
  after insert or update or delete on public.promo_codes
  for each row execute function public.audit_row();


-- -----------------------------------------------------------------------------
-- 4. RPC functions (called from the app via supabase.rpc)
-- -----------------------------------------------------------------------------

-- Full slots for every customer, without exposing whose bookings they are.
create or replace function public.taken_slots()
returns table (service_date date, time_slot text)
language sql
stable
security definer
set search_path = public
as $$
  select b.service_date, b.time_slot
  from public.bookings b
  where b.status in ('Pending', 'In Progress', 'Delayed')
  group by b.service_date, b.time_slot
  having count(*) >= (select coalesce(max(slot_capacity), 1) from public.shop_settings);
$$;

-- Profile edits go through these functions; there is no general UPDATE policy
-- on profiles (which would also let users change their own role).
create or replace function public.update_my_name(new_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if char_length(trim(new_name)) < 2 or char_length(trim(new_name)) > 60 then
    raise exception 'Name must be 2 to 60 characters';
  end if;
  update public.profiles set full_name = trim(new_name) where id = auth.uid();
end;
$$;

create or replace function public.update_my_contact(new_phone text, new_address text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare p text := public.normalize_ph_mobile(new_phone);
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if p is null then
    raise exception 'Enter a valid mobile number, e.g. 0917 123 4567';
  end if;
  if char_length(trim(coalesce(new_address, ''))) > 200 then
    raise exception 'Address must be 200 characters or less';
  end if;
  update public.profiles
     set phone = p, address = trim(coalesce(new_address, ''))
   where id = auth.uid();
end;
$$;

-- Clears the unread badge for the signed-in user.
create or replace function public.mark_notifications_read()
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications set read_at = now()
  where user_id = (select auth.uid()) and read_at is null;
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

-- Chat receipts. Every message addressed to the signed-in user's side that has
-- not been delivered yet, on any booking they can read (useAppData.ts, after a
-- fetch with an unread message notice).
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

-- The signed-in user has the booking's conversation open (MessageThread):
-- everything addressed to their side is read (and delivered), and their
-- message notices for it too.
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

-- Names and profile photos for a booking's chat: its customer, its assigned
-- mechanic and everyone who has written on it. No contact details. Needed
-- because customers cannot read staff profiles.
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

-- Saves this phone's Expo push token for the signed-in user (moving it from
-- whoever had it before) and keeps their 10 most recently used devices.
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
  delete from public.push_tokens
   where user_id = me
     and token not in (select token from public.push_tokens where user_id = me order by updated_at desc limit 10);
end;
$$;

-- Removes this phone's token on logout.
create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;

-- Staff can make a customer a mechanic, or back. Staff accounts are only set by SQL.
create or replace function public.set_user_role(target uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Only staff can change roles';
  end if;
  if new_role not in ('customer', 'mechanic') then
    raise exception 'Role must be customer or mechanic';
  end if;
  if exists (select 1 from public.profiles where id = target and role = 'staff') then
    raise exception 'Staff accounts can only be changed by an administrator';
  end if;
  update public.profiles set role = new_role where id = target;
  if not found then
    raise exception 'User not found';
  end if;
end;
$$;

-- Profile photo: '' or a file in the caller's own avatars folder.
create or replace function public.update_my_avatar(new_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  new_path := coalesce(new_path, '');
  if new_path <> '' and split_part(new_path, '/', 1) <> auth.uid()::text then
    raise exception 'That photo does not belong to you';
  end if;
  update public.profiles set avatar_path = new_path where id = auth.uid();
end;
$$;

-- Service role only (paymongo-webhook): marks a booking paid online. Idempotent.
create or replace function public.record_online_payment(session_id text, pay_id text, pay_method text, paid_amount numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s     public.payment_sessions%rowtype;
  b     public.bookings%rowtype;
  m     text := case pay_method when 'gcash' then 'gcash' when 'paymaya' then 'maya' when 'card' then 'card' else 'other' end;
  label text;
begin
  select * into s from public.payment_sessions where id = session_id for update;
  if not found then
    raise exception 'Unknown checkout session %', session_id;
  end if;
  if s.status = 'paid' then
    return;
  end if;

  update public.payment_sessions
     set status = 'paid', payment_id = coalesce(pay_id, ''), method = m, paid_at = now()
   where id = session_id;

  select * into b from public.bookings where id = s.booking_id for update;
  label := b.ticket || ': ₱' || to_char(paid_amount, 'FM999,999,990.00')
           || case m when 'gcash' then ' by GCash' when 'maya' then ' by Maya' when 'card' then ' by card' else '' end;

  if b.payment_method <> '' then
    -- Paid twice (at the counter and online): staff refund one of them.
    insert into public.notifications (user_id, booking_id, subject)
    select p.id, b.id, 'Online payment received for ' || label || ', but the job was already marked paid. Refund one payment in PayMongo.'
    from public.profiles p where p.role = 'staff';
    return;
  end if;

  update public.bookings
     set payment_method = m, paid_at = now(), paid_by = null, payment_ref = coalesce(pay_id, '')
   where id = b.id;

  insert into public.notifications (user_id, booking_id, subject)
  select p.id, b.id, 'Paid online: ' || label
  from public.profiles p where p.role = 'staff';
end;
$$;

-- Service role only (delete-account): refuses staff, open repairs, unpaid jobs
-- and mechanics with open jobs; cancels pending bookings and keeps past jobs
-- without the person ("Deleted account"). The function then deletes the login.
create or replace function public.delete_account_data(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.profiles%rowtype;
  who text;
begin
  select * into p from public.profiles where id = target for update;
  if not found then
    raise exception 'Account not found';
  end if;
  who := coalesce(nullif(p.full_name, ''), p.email);

  if p.role = 'staff' then
    raise exception 'Staff accounts cannot be deleted from the app. Ask the shop owner.';
  end if;
  if exists (select 1 from public.bookings where customer_id = target and status in ('In Progress', 'Delayed')) then
    raise exception 'Your motorcycle is still being repaired. You can delete your account once the job is finished and paid.';
  end if;
  if exists (select 1 from public.bookings where customer_id = target and status = 'Completed' and payment_method = '') then
    raise exception 'You have a repair that is not paid yet. Please settle it first, then delete your account.';
  end if;
  if exists (select 1 from public.bookings where assigned_mechanic_id = target and status in ('Pending', 'In Progress', 'Delayed')) then
    raise exception 'You still have open jobs assigned to you. Ask the front desk to reassign them first.';
  end if;

  -- Tell the front desk about upcoming bookings that are being cancelled.
  insert into public.notifications (user_id, booking_id, subject)
  select s.id, b.id, who || ' deleted their account; booking ' || b.ticket || ' ('
         || to_char(b.service_date, 'Mon FMDD') || ', ' || b.time_slot || ') was cancelled'
  from public.bookings b
  cross join public.profiles s
  where b.customer_id = target and b.status = 'Pending' and s.role = 'staff';

  update public.bookings
     set status = 'Cancelled', cancel_reason = 'Customer deleted their account'
   where customer_id = target and status = 'Pending';

  -- Keep past jobs for the shop's records, without the person.
  update public.bookings b
     set walk_in_name  = 'Deleted account',
         walk_in_phone = '',
         walk_in_bike  = left(m.model, 60),
         walk_in_plate = left(m.plate, 15),
         notes         = '',
         discount_code = case when b.discount_kind in ('senior', 'pwd') then '' else b.discount_code end,
         customer_id   = null,
         motorcycle_id = null
    from public.motorcycles m
   where m.id = b.motorcycle_id and b.customer_id = target;

  delete from public.booking_messages where sender_id = target;
end;
$$;


-- Booking screen: check a promo code before booking (the booking checks again).
create or replace function public.check_promo(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select * into t from public.promo_terms(p_code, auth.uid(), null);
  return jsonb_build_object('code', upper(trim(p_code)), 'percent_off', t.percent_off, 'amount_off', t.amount_off, 'description', t.description);
end;
$$;


-- -----------------------------------------------------------------------------
-- 5. Privileges
--    Trigger functions are not callable through the API (triggers still fire:
--    Postgres does not check EXECUTE when a trigger runs). Signed-out (anon)
--    users get no table access and cannot call any SECURITY DEFINER function.
-- -----------------------------------------------------------------------------
revoke execute on function public.handle_new_user()               from public, anon, authenticated;
revoke execute on function public.prepare_booking()               from public, anon, authenticated;
revoke execute on function public.guard_booking_update()          from public, anon, authenticated;
revoke execute on function public.after_booking_change()          from public, anon, authenticated;
revoke execute on function public.guard_motorcycle_update()       from public, anon, authenticated;
revoke execute on function public.check_motorcycle_photo()        from public, anon, authenticated;
revoke execute on function public.check_issue_photo(text)          from public, anon, authenticated;
revoke execute on function public.prepare_bike_issue()            from public, anon, authenticated;
revoke execute on function public.guard_bike_issue()              from public, anon, authenticated;
revoke execute on function public.sync_bike_issues()              from public, anon, authenticated;
revoke execute on function public.ping_email_sender()             from public, anon, authenticated;
revoke execute on function public.claim_pending_emails(integer)   from public, anon, authenticated;
revoke execute on function public.shop_closed_weekdays()           from public, anon, authenticated;
revoke execute on function public.check_booking_slot(date, text, date) from public, anon, authenticated;
grant  execute on function public.claim_pending_emails(integer)   to service_role;
revoke execute on function public.ping_push_sender()              from public, anon, authenticated;
revoke execute on function public.claim_pending_pushes(integer)   from public, anon, authenticated;
grant  execute on function public.claim_pending_pushes(integer)   to service_role;
revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text)     from public, anon;
revoke execute on function public.mark_notification_read(uuid)    from public, anon;
grant  execute on function public.register_push_token(text, text) to authenticated, service_role;
grant  execute on function public.unregister_push_token(text)     to authenticated, service_role;
grant  execute on function public.mark_notification_read(uuid)    to authenticated, service_role;
revoke execute on function public.send_appointment_reminders()    from public, anon, authenticated;
grant  execute on function public.send_appointment_reminders()    to service_role;
grant  execute on function public.shop_closed_weekdays()           to service_role;
grant  execute on function public.check_booking_slot(date, text, date) to service_role;

revoke execute on function public.is_staff()                      from public, anon;
revoke execute on function public.shop_today()                    from public, anon;
revoke execute on function public.taken_slots()                   from public, anon;
revoke execute on function public.update_my_name(text)            from public, anon;
revoke execute on function public.update_my_contact(text, text)   from public, anon;
revoke execute on function public.mark_notifications_read()       from public, anon;
revoke execute on function public.set_user_role(uuid, text)       from public, anon;
grant  execute on function public.is_staff()                      to authenticated, service_role;
grant  execute on function public.shop_today()                    to authenticated, service_role;
grant  execute on function public.taken_slots()                   to authenticated, service_role;
grant  execute on function public.update_my_name(text)            to authenticated, service_role;
grant  execute on function public.update_my_contact(text, text)   to authenticated, service_role;
grant  execute on function public.mark_notifications_read()       to authenticated, service_role;
grant  execute on function public.set_user_role(uuid, text)       to authenticated, service_role;
grant  execute on function public.normalize_ph_mobile(text)       to authenticated, service_role;

revoke execute on function public.guard_booking_item()            from public, anon, authenticated;
revoke execute on function public.after_booking_item()            from public, anon, authenticated;
revoke execute on function public.prepare_review()                from public, anon, authenticated;
revoke execute on function public.after_review()                  from public, anon, authenticated;
revoke execute on function public.enforce_slot_capacity()         from public, anon, authenticated;
revoke execute on function public.prepare_message()               from public, anon, authenticated;
revoke execute on function public.after_message()                 from public, anon, authenticated;
revoke execute on function public.prepare_waitlist()              from public, anon, authenticated;
revoke execute on function public.after_booking_waitlist()        from public, anon, authenticated;
revoke execute on function public.audit_row()                     from public, anon, authenticated;

revoke execute on function public.update_my_avatar(text)          from public, anon;
grant  execute on function public.update_my_avatar(text)          to authenticated, service_role;
revoke execute on function public.record_online_payment(text, text, text, numeric) from public, anon, authenticated;
grant  execute on function public.record_online_payment(text, text, text, numeric) to service_role;
revoke execute on function public.delete_account_data(uuid)       from public, anon, authenticated;
grant  execute on function public.delete_account_data(uuid)       to service_role;

revoke all on public.profiles, public.services, public.motorcycles, public.bookings, public.notifications, public.shop_closures,
              public.booking_items, public.booking_reviews from anon;
grant  all on public.profiles, public.services, public.motorcycles, public.bookings, public.notifications, public.shop_closures,
              public.booking_items, public.booking_reviews to authenticated, service_role;

revoke all on public.shop_settings from anon;
grant  select, update on public.shop_settings to authenticated;
grant  all on public.shop_settings to service_role;

revoke all on public.booking_messages from anon;
grant  select, insert on public.booking_messages to authenticated;
grant  all on public.booking_messages to service_role;

revoke all on public.payment_sessions from anon, authenticated;
grant  select on public.payment_sessions to authenticated;
grant  all on public.payment_sessions to service_role;

revoke all on public.slot_waitlist from anon;
grant  select, insert, delete on public.slot_waitlist to authenticated;
grant  all on public.slot_waitlist to service_role;

revoke all on public.audit_log from anon, authenticated;
grant  select on public.audit_log to authenticated;
grant  all on public.audit_log to service_role;


-- Job photos and discounts
revoke execute on function public.prepare_booking_photo()            from public, anon, authenticated;
revoke execute on function public.limit_booking_photos()             from public, anon, authenticated;
revoke execute on function public.promo_terms(text, uuid, uuid)      from public, anon, authenticated;
revoke execute on function public.apply_discount_terms(public.bookings, boolean) from public, anon, authenticated;
revoke execute on function public.can_read_booking(uuid), public.can_photo_booking(uuid) from public, anon;
grant  execute on function public.can_read_booking(uuid), public.can_photo_booking(uuid) to authenticated;  -- used by storage policies
revoke execute on function public.check_promo(text)                  from public, anon;
grant  execute on function public.check_promo(text)                  to authenticated;

-- Chat receipts, photos and avatars
revoke execute on function public.message_is_for(public.bookings, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.can_message_booking(uuid)        from public, anon;
grant  execute on function public.can_message_booking(uuid)        to authenticated;  -- used by storage policies
revoke execute on function public.mark_messages_delivered()        from public, anon;
grant  execute on function public.mark_messages_delivered()        to authenticated;
revoke execute on function public.mark_messages_read(uuid)         from public, anon;
grant  execute on function public.mark_messages_read(uuid)         to authenticated;
revoke execute on function public.message_people(uuid)             from public, anon;
grant  execute on function public.message_people(uuid)             to authenticated;

revoke all on public.booking_photos from anon;
grant  select, insert, delete on public.booking_photos to authenticated;
grant  all on public.booking_photos to service_role;
revoke all on public.promo_codes from anon;
grant  select, insert, update, delete on public.promo_codes to authenticated;
grant  all on public.promo_codes to service_role;


-- -----------------------------------------------------------------------------
-- 6. Row Level Security
--    Policies use (select auth.uid()) so it runs once per query, not per row.
-- -----------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.services      enable row level security;
alter table public.motorcycles   enable row level security;
alter table public.bookings      enable row level security;
alter table public.notifications enable row level security;
alter table public.shop_closures enable row level security;
alter table public.shop_settings enable row level security;
alter table public.booking_items   enable row level security;
alter table public.booking_reviews enable row level security;
alter table public.booking_messages enable row level security;
alter table public.payment_sessions enable row level security;
alter table public.slot_waitlist    enable row level security;
alter table public.audit_log        enable row level security;
alter table public.push_tokens      enable row level security;
alter table public.bike_issues      enable row level security;

-- bike_issues: anyone who can read the motorcycle (motorcycles RLS) reads, adds
-- and updates its issues; guard_bike_issue() limits what each side may change.
create policy "bike issues read" on public.bike_issues
  for select to authenticated
  using (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id));

create policy "bike issues insert" on public.bike_issues
  for insert to authenticated
  with check (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id));

create policy "bike issues update" on public.bike_issues
  for update to authenticated
  using (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id))
  with check (exists (select 1 from public.motorcycles m where m.id = bike_issues.motorcycle_id));

-- Delete: the author, or staff.
create policy "bike issues delete" on public.bike_issues
  for delete to authenticated
  using (reported_by = (select auth.uid()) or (select public.is_staff()));

grant select, insert, update, delete on public.bike_issues to authenticated;


-- profiles: read self; staff read all; mechanics read the customers of their
-- assigned jobs. Updates only via update_my_name() / update_my_contact() /
-- set_user_role().
create policy "profiles read" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_staff())
    or exists (
      select 1 from public.bookings b
      where b.customer_id = profiles.id and b.assigned_mechanic_id = (select auth.uid())
    )
  );

-- services: everyone sees active services, staff see and manage all.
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

-- motorcycles: owners (and staff, for walk-ins) add; owners read, edit and delete (if never booked) their own;
-- staff read and edit all; mechanics read bikes of their assigned jobs.
-- guard_motorcycle_update() limits which columns change.
create policy "bikes read" on public.motorcycles
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (select public.is_staff())
    or exists (
      select 1 from public.bookings b
      where b.motorcycle_id = motorcycles.id and b.assigned_mechanic_id = (select auth.uid())
    )
  );

create policy "bikes insert" on public.motorcycles
  for insert to authenticated
  with check (owner_id = (select auth.uid()) or (select public.is_staff()));

create policy "bikes update" on public.motorcycles
  for update to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_staff()))
  with check (owner_id = (select auth.uid()) or (select public.is_staff()));

-- Bikes with bookings stay, so service history is never lost.
create policy "bikes delete own unused" on public.motorcycles
  for delete to authenticated
  using (
    owner_id = (select auth.uid())
    and not exists (select 1 from public.bookings b where b.motorcycle_id = motorcycles.id)
  );

-- bookings: fine-grained rules live in prepare_booking() / guard_booking_update().
create policy "bookings read" on public.bookings
  for select to authenticated
  using (
    customer_id = (select auth.uid())
    or assigned_mechanic_id = (select auth.uid())
    or (select public.is_staff())
  );

create policy "bookings insert" on public.bookings
  for insert to authenticated
  with check (customer_id = (select auth.uid()) or (select public.is_staff()));

create policy "bookings update" on public.bookings
  for update to authenticated
  using (
    (customer_id = (select auth.uid()) and status = 'Pending')
    or assigned_mechanic_id = (select auth.uid())
    or (select public.is_staff())
  )
  with check (
    customer_id = (select auth.uid())
    or assigned_mechanic_id = (select auth.uid())
    or (select public.is_staff())
  );

-- notifications: read own; staff read all (booking activity in History).
-- Rows are inserted by trigger only.
create policy "notifications read" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

-- push_tokens: users see their own devices; writes go through
-- register_push_token() / unregister_push_token().
create policy "push tokens read own" on public.push_tokens
  for select to authenticated
  using (user_id = (select auth.uid()));

-- shop_closures: everyone reads; staff add and remove.
create policy "closures read" on public.shop_closures
  for select to authenticated
  using (true);

create policy "closures staff insert" on public.shop_closures
  for insert to authenticated
  with check ((select public.is_staff()));

create policy "closures staff delete" on public.shop_closures
  for delete to authenticated
  using ((select public.is_staff()));

-- shop_settings: everyone reads; staff update.
create policy "settings read" on public.shop_settings
  for select to authenticated
  using (true);

create policy "settings staff update" on public.shop_settings
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- booking_items: readable by whoever can read the booking; written by staff
-- and the assigned mechanic, one policy per action (guard_booking_item()
-- checks the job is open).
create policy "items read" on public.booking_items
  for select to authenticated
  using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_items.booking_id
        and (b.customer_id = (select auth.uid())
             or b.assigned_mechanic_id = (select auth.uid())
             or (select public.is_staff()))
    )
  );

create policy "items insert" on public.booking_items
  for insert to authenticated
  with check (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  );

-- The booking's customer may update too: guard_booking_item() limits that to
-- answering an approval request.
create policy "items update" on public.booking_items
  for update to authenticated
  using (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id
                 and (b.assigned_mechanic_id = (select auth.uid()) or b.customer_id = (select auth.uid())))
  )
  with check (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id
                 and (b.assigned_mechanic_id = (select auth.uid()) or b.customer_id = (select auth.uid())))
  );

create policy "items delete" on public.booking_items
  for delete to authenticated
  using (
    (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_items.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  );

-- booking_reviews: the customer reads and adds their own; staff read all;
-- mechanics read reviews of their jobs. No updates or deletes.
create policy "reviews read" on public.booking_reviews
  for select to authenticated
  using (
    customer_id = (select auth.uid())
    or (select public.is_staff())
    or exists (select 1 from public.bookings b
               where b.id = booking_reviews.booking_id and b.assigned_mechanic_id = (select auth.uid()))
  );

create policy "reviews insert own" on public.booking_reviews
  for insert to authenticated
  with check (customer_id = (select auth.uid()));

-- booking_messages: anyone who can read the booking reads and writes its
-- conversation. No updates or deletes.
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

-- payment_sessions: the customer reads their own, staff read all; written by the Edge Functions.
create policy "payment sessions read" on public.payment_sessions
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));

-- slot_waitlist: customers manage their own entries; staff read all.
create policy "waitlist read" on public.slot_waitlist
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));

create policy "waitlist insert own" on public.slot_waitlist
  for insert to authenticated
  with check (customer_id = (select auth.uid()));

create policy "waitlist delete own" on public.slot_waitlist
  for delete to authenticated
  using (customer_id = (select auth.uid()));

-- audit_log: staff read; written by triggers only.
create policy "audit staff read" on public.audit_log
  for select to authenticated
  using ((select public.is_staff()));

-- Storage: profile photos in the public avatars bucket; users write only in
-- their own folder (<user id>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars insert own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);



-- Job photos
alter table public.booking_photos enable row level security;

create policy "photos read" on public.booking_photos
  for select to authenticated
  using ((select public.can_read_booking(booking_id)));

create policy "photos insert" on public.booking_photos
  for insert to authenticated
  with check ((select public.can_photo_booking(booking_id)));

create policy "photos delete" on public.booking_photos
  for delete to authenticated
  using ((select public.can_photo_booking(booking_id)));

-- Promo codes: staff only
alter table public.promo_codes enable row level security;

create policy "promos staff read" on public.promo_codes
  for select to authenticated using ((select public.is_staff()));
create policy "promos staff insert" on public.promo_codes
  for insert to authenticated with check ((select public.is_staff()));
create policy "promos staff update" on public.promo_codes
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "promos staff delete" on public.promo_codes
  for delete to authenticated using ((select public.is_staff()));

-- Storage: job photos in the private job-photos bucket, <booking id>/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "job photos read" on storage.objects
  for select to authenticated
  using (bucket_id = 'job-photos' and (select public.can_read_booking(public.photo_booking_id(name))));

create policy "job photos insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'job-photos' and (select public.can_photo_booking(public.photo_booking_id(name))));

create policy "job photos delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'job-photos' and (select public.can_photo_booking(public.photo_booking_id(name))));

-- Storage: chat photos in the private chat-photos bucket, <booking id>/<file>.
-- Anyone who can read the booking reads them and may post while the
-- conversation is open.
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

-- Storage: motorcycle photos in the private bike-photos bucket, <owner id>/<file>.
-- Owners write in their own folder; whoever can read the motorcycle (owner,
-- staff, assigned mechanic; motorcycles RLS) reads its photo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bike-photos', 'bike-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "bike photos read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bike-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.motorcycles m where m.photo_path = objects.name)
      or exists (select 1 from public.bike_issues i where i.photo_path = objects.name)
    )
  );

create policy "bike photos insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'bike-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "bike photos delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'bike-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);



-- -----------------------------------------------------------------------------
-- 7. Realtime (useAppData.ts subscribes to these tables) and scheduled jobs
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table public.bookings, public.notifications, public.booking_items, public.booking_reviews,
  public.booking_messages, public.booking_photos;

-- Day-before reminders: 08:00 UTC = 4:00 PM in Manila. Scheduling under the
-- same name replaces the job.
select cron.schedule('appointment-reminders', '0 8 * * *', $$select public.send_appointment_reminders()$$);

-- Waitlist cleanup: 16:00 UTC = midnight in Manila; drops entries for days that have started.
select cron.schedule('waitlist-cleanup', '0 16 * * *', $$delete from public.slot_waitlist where service_date <= public.shop_today()$$);


-- -----------------------------------------------------------------------------
-- 8. Admin snippets (run by hand, not part of setup)
-- -----------------------------------------------------------------------------

-- Make an account staff (front desk / admin):
-- update public.profiles set role = 'staff' where email = 'staff@motocare.com';

-- Re-create profiles for existing auth users after a reset:
-- insert into public.profiles (id, email, full_name, phone, address)
-- select id,
--        lower(email),
--        coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), split_part(email, '@', 1)),
--        coalesce(public.normalize_ph_mobile(raw_user_meta_data->>'phone'), ''),
--        left(trim(coalesce(raw_user_meta_data->>'address', '')), 200)
-- from auth.users
-- on conflict (id) do nothing;

-- Service catalogue (staff can add, edit or hide services from the Services tab).
insert into public.services (id, title, price, active) values
  ('tire_patch',    'Tire Patch / Vulcanizing & Air Check',        150, true),
  ('battery_check', 'Battery Check & Charging System Test',        250, true),
  ('chain_drive',   'Chain & Sprocket Cleaning / Adjustment',      350, true),
  ('oil_change',    'Change Oil & Gear Oil',                       450, true),
  ('cvt_cleaning',  'CVT Cleaning & Regreasing',                   550, true),
  ('brake_inspect', 'Brake Pad / Shoe Replacement & Fluid Check',  650, true),
  ('tune_up',       'General Tune-Up & Spark Plug Replacement',    750, true),
  ('fi_cleaning',   'FI (Fuel Injector) & Throttle Body Cleaning', 850, true);
