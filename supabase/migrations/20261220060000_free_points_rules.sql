-- Free Connect Point rules (20 Dec 2026). Safe to run more than once.
--
--   1. New accounts start with 0 points. The free point is given when the person FINISHES signing up:
--      email confirmed + profile photo added + status chosen (seeker or owner). Only if that happens
--      before 25 Dec 2026, 00:00 Lagos time. Finishing on 25 Dec or later gives nothing.
--   2. Agents never get a free point.
--   3. An owner who posts their first listing gets 1 more free point (on top of what they have),
--      once per account, until 1 Feb 2027, 00:00 Lagos time (so through 31 Jan 2027).
--   4. Nobody loses points they already hold. Accounts that signed up but have not finished yet
--      (they were given 1 point at sign-up) go back to 0 and receive it when they finish, if in time.
--   5. Both end dates live in ONE place: public.promo_cutoffs() below.

begin;

-- 1. Start at zero
alter table public.profiles alter column connect_points set default 0;

alter table public.profiles add column if not exists welcome_gift_at timestamptz;

-- 5. The two end dates
create or replace function public.promo_cutoffs()
returns table (welcome_until timestamptz, owner_gift_until timestamptz)
language sql
immutable
set search_path = ''
as $$
  select timestamptz '2026-12-25 00:00:00+01', timestamptz '2027-02-01 00:00:00+01';
$$;
revoke all on function public.promo_cutoffs() from public, anon, authenticated;

-- 1 and 2. The welcome point, given when sign-up is finished
create or replace function public.welcome_gift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_confirmed timestamptz;
  v_meta jsonb;
  v_until timestamptz;
begin
  if new.welcome_gift_at is not null then return null; end if;
  if new.user_type is null or coalesce(new.avatar_url, '') = '' then return null; end if;

  select u.email_confirmed_at, coalesce(u.raw_user_meta_data, '{}'::jsonb)
    into v_confirmed, v_meta
    from auth.users u where u.id = new.id;
  if v_confirmed is null then return null; end if;

  -- The decision is made once, at the moment sign-up is finished
  update public.profiles set welcome_gift_at = now() where id = new.id;

  select welcome_until into v_until from public.promo_cutoffs();
  if new.user_type in ('seeker', 'owner')
     and coalesce(v_meta->>'signup_role', '') <> 'agent'
     and now() < v_until then
    perform set_config('vr.reason', 'welcome_gift', true);
    update public.profiles set connect_points = connect_points + 1 where id = new.id;
    perform set_config('vr.reason', '', true);
    perform public.group_notify(
      new.id, 'welcome_gift',
      'Welcome to VerifiedRoomie! We added 1 free Connect Point to your account.',
      '/dashboard'
    );
  end if;
  return null;
end;
$$;
revoke all on function public.welcome_gift() from public, anon, authenticated;
drop trigger if exists welcome_gift_trg on public.profiles;
create trigger welcome_gift_trg
  after update of user_type, avatar_url on public.profiles
  for each row execute function public.welcome_gift();

-- 3. Owner gift on the first listing: now ADDS one point (it used to top up to 1)
create or replace function public.gift_first_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_done timestamptz;
  v_until timestamptz;
begin
  select user_type, supply_gift_at into v_type, v_done
    from public.profiles where id = new.owner_id for update;
  if v_type = 'owner' and v_done is null then
    select owner_gift_until into v_until from public.promo_cutoffs();
    if now() < v_until then
      perform set_config('vr.reason', 'welcome_gift', true);
      update public.profiles
         set supply_gift_at = now(), connect_points = connect_points + 1
       where id = new.owner_id;
      perform set_config('vr.reason', '', true);
      perform public.group_notify(
        new.owner_id, 'welcome_gift',
        'Thank you for posting your first listing. We added 1 free Connect Point to your account.',
        '/dashboard'
      );
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.gift_first_listing() from public, anon, authenticated;

-- 4. Today's accounts
--    a) people who already finished sign-up: marked, keep what they hold
update public.profiles set welcome_gift_at = coalesce(welcome_gift_at, now())
 where user_type is not null and welcome_gift_at is null;
--    b) people who signed up but have not finished and were given 1 point at sign-up: back to 0
select set_config('vr.reason', 'welcome_deferred', true);
update public.profiles p
   set connect_points = 0
 where p.user_type is null
   and p.connect_points <> 0
   and not exists (select 1 from public.payments pay where pay.user_id = p.id and pay.status = 'paid');
select set_config('vr.reason', '', true);

commit;
