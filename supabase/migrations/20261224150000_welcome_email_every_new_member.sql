-- Welcome email for every new seeker and owner (24 Dec 2026). Safe to run more than once.
--
--  * Before 25 Dec 2026: finishing sign-up gives 1 free point (as before) and the in-app/email kind is 'welcome_gift'.
--  * From 25 Dec 2026: finishing sign-up gives NO point, but the person still gets the welcome email (kind 'welcome').
--  * The owner's first-listing point now uses its own kind, 'listing_gift', so it has its own short email.
--  Agents get neither. Nobody who already finished sign-up gets anything new (the decision is made once).

begin;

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

  update public.profiles set welcome_gift_at = now() where id = new.id;

  select welcome_until into v_until from public.promo_cutoffs();
  if new.user_type in ('seeker', 'owner') and coalesce(v_meta->>'signup_role', '') <> 'agent' then
    if now() < v_until then
      perform set_config('vr.reason', 'welcome_gift', true);
      update public.profiles set connect_points = connect_points + 1 where id = new.id;
      perform set_config('vr.reason', '', true);
      perform public.group_notify(
        new.id, 'welcome_gift',
        'Welcome to VerifiedRoomie! We added 1 free Connect Point to your account.',
        '/dashboard'
      );
    else
      perform public.group_notify(
        new.id, 'welcome',
        'Welcome to VerifiedRoomie! Your profile is ready.',
        '/dashboard'
      );
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.welcome_gift() from public, anon, authenticated;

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
        new.owner_id, 'listing_gift',
        'Thank you for posting your first listing. We added 1 free Connect Point to your account.',
        '/dashboard'
      );
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.gift_first_listing() from public, anon, authenticated;

commit;
