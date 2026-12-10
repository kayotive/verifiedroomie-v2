-- Sign-up: the database now enforces the rules the web form already checks (10 Dec 2026)
-- Until now only the sign-up form checked age, name, phone and the Terms tick box. Anyone calling the sign-up
-- service directly (not through our page) could skip them. Now the database refuses:
--   * a date of birth that is missing, invalid, or makes the person younger than 18
--   * a name that is missing, too short or too long, or has digits in it
--   * a phone number that is not a valid Nigerian mobile number
--   * a sign-up that did not accept the Terms and Privacy Policy
-- Note: accounts made by hand in the Supabase dashboard ("Add user") must now include these details too.
-- Safe to run more than once.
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
