-- =============================================================================
-- Part 4: contact details (phone number and address) on profiles
--
--   * profiles.phone   - Philippine mobile number stored as 09XXXXXXXXX, or ''.
--   * profiles.address - free text, up to 200 characters, or ''.
--   * handle_new_user() copies both from sign-up metadata (invalid values are
--     dropped instead of failing the sign-up).
--   * update_my_contact(): users edit their own phone and address. There is
--     still no general UPDATE policy on profiles, so nobody can change their role.
-- Existing accounts start with empty values and can fill them in from Profile.
-- Independent of parts 1-3 (only touches profiles and handle_new_user).
-- =============================================================================

alter table public.profiles
  add column phone   text not null default '' check (phone = '' or phone ~ '^09[0-9]{9}$'),
  add column address text not null default '' check (char_length(address) <= 200);

-- Accepts 09XXXXXXXXX, 9XXXXXXXXX, +639XXXXXXXXX or 639XXXXXXXXX (spaces and
-- dashes ignored) and returns 09XXXXXXXXX. Returns null when it is not a valid
-- PH mobile number, and '' for empty input.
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

revoke execute on function public.handle_new_user()                from public, anon, authenticated;
revoke execute on function public.update_my_contact(text, text)    from public, anon;
grant  execute on function public.update_my_contact(text, text)    to authenticated, service_role;
grant  execute on function public.normalize_ph_mobile(text)        to authenticated, service_role;
