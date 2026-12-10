-- Branch 1 review fixes (10 Dec 2026): lock role and date of birth, close visitor table access, limit avatar uploads.
-- Safe to run more than once.

-- 0. Safety stop: the role lock below only works if switch_role runs with its owner's rights.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'switch_role' and not p.prosecdef) then
    raise exception 'switch_role is not security definer; stopping so role switching is not broken. Tell Claude.';
  end if;
end $$;

-- 1. A person can set their role once (at onboarding) but cannot change it by editing their profile directly.
--    Changing role later must go through switch_role (7-day limit, request clean-up, refunds).
create or replace function public.lock_user_type_direct()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_type is distinct from old.user_type
     and old.user_type is not null
     and current_user in ('authenticated', 'anon') then
    raise exception 'Use the Switch role button on your profile to change your role.';
  end if;
  return new;
end;
$$;
drop trigger if exists lock_user_type_direct_trg on public.profiles;
create trigger lock_user_type_direct_trg
  before update of user_type on public.profiles
  for each row execute function public.lock_user_type_direct();

-- 2. Date of birth cannot be changed after sign-up by the person themselves.
create or replace function public.lock_dob_direct()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.date_of_birth is distinct from old.date_of_birth
     and current_user in ('authenticated', 'anon') then
    raise exception 'Date of birth cannot be changed. Please contact us if it is wrong.';
  end if;
  return new;
end;
$$;
drop trigger if exists lock_dob_direct_trg on public.private_details;
create trigger lock_dob_direct_trg
  before update of date_of_birth on public.private_details
  for each row execute function public.lock_dob_direct();

-- 3. Visitors who are not logged in need no direct table access (the site uses functions and the server key).
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
-- Nobody needs these three on any table.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- 4. Profile photos: images only, 5 MB at most.
update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg','image/png','image/webp']
 where id = 'avatars';
