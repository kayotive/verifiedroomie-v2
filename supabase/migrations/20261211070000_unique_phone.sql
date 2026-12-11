-- One phone number, one account (11 Dec 2026): the database now enforces what the sign-up form already checked.
-- Same rule as phone_exists: compares the last 10 digits, and only accounts with a confirmed email count,
-- so an abandoned sign-up never blocks a number. Existing duplicates are not touched (see the audit flag
-- "Same phone number on more than one account"). Safe to run more than once.

create or replace function public.phone_in_use(p_phone text, p_except uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.private_details d
      join auth.users u on u.id = d.id
     where d.phone is not null
       and u.email_confirmed_at is not null
       and right(regexp_replace(d.phone, '\D', '', 'g'), 10) = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
       and d.id <> coalesce(p_except, '00000000-0000-0000-0000-000000000000'::uuid)
  );
$$;
revoke all on function public.phone_in_use(text, uuid) from public, anon;
grant execute on function public.phone_in_use(text, uuid) to authenticated;

-- A person changing their own phone number in the profile cannot take one that is already in use.
create or replace function public.check_phone_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.phone is distinct from old.phone and current_user in ('authenticated', 'anon')
     and public.phone_in_use(new.phone, new.id) then
    raise exception 'This phone number is already used by another account.';
  end if;
  return new;
end;
$$;
drop trigger if exists check_phone_change_trg on public.private_details;
create trigger check_phone_change_trg
  before update of phone on public.private_details
  for each row execute function public.check_phone_change();

-- Sign-up: same checks as before, plus the phone number rule
create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_dob date;
  v_name text := regexp_replace(trim(coalesce(v_meta->>'full_name', '')), '\s+', ' ', 'g');
  v_phone text := regexp_replace(coalesce(v_meta->>'phone', ''), '\D', '', 'g');
begin
  begin
    v_dob := nullif(v_meta->>'date_of_birth', '')::date;
  exception when others then
    v_dob := null;
  end;
  if v_dob is null or v_dob < date '1900-01-01' or v_dob > (current_date - interval '18 years')::date then
    raise exception 'You must be at least 18 years old to register.';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 or v_name ~ '[0-9]' then
    raise exception 'Please enter your real full name, with letters only.';
  end if;

  if v_phone like '234%' then
    v_phone := '0' || substr(v_phone, 4);
  end if;
  if v_phone !~ '^0[789][01][0-9]{8}$' then
    raise exception 'Please enter a valid Nigerian phone number.';
  end if;

  if public.phone_in_use(v_phone, null) then
    raise exception 'This phone number is already used by another account.';
  end if;

  if nullif(v_meta->>'accepted_terms_at', '') is null then
    raise exception 'Please accept the Terms and Privacy Policy to register.';
  end if;

  insert into public.profiles (id, full_name, gender, birth_year, occupation, religion, smoking, roomie_gender_preference, bio)
  values (
    new.id,
    v_name,
    nullif(v_meta->>'gender', ''),
    extract(year from v_dob)::int,
    nullif(v_meta->>'occupation', ''),
    nullif(v_meta->>'religion', ''),
    nullif(v_meta->>'smoking', ''),
    case
      when v_meta->>'roomie_gender_preference' in ('male', 'female', 'any')
        then v_meta->>'roomie_gender_preference'
      else 'any'
    end,
    nullif(left(trim(regexp_replace(coalesce(v_meta->>'bio', ''), '[0-9]', '', 'g')), 300), '')
  );

  insert into public.private_details (id, phone, date_of_birth)
  values (new.id, v_phone, v_dob);

  return new;
end;
$function$;
