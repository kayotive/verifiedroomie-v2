-- Soft open and supply-side perks (14 Dec 2026). Safe to run more than once.
--
--   1. SOFT OPEN: every new account starts with 1 Connect Point (was 2). The launch-day script puts
--      the starting amount back to 0.
--   2. OWNER GIFT: when an owner posts their first listing, the account is brought up to at least
--      1 Connect Point (once per account, written to the points history as "welcome_gift").
--      During the soft open everyone already has 1, so nothing is added then; after launch a new
--      owner goes from 0 to 1. Either way the account is marked as a "feeder" so the launch-day
--      script does not take points away from it.
--   3. FOUNDING AGENT: an agent whose first apartment is approved by 31 Jan 2027 gets a
--      "Founding agent" label, shown on their dashboard and on their apartment pages.
--   4. The audit page no longer lists welcome gifts under "Points with no purchase behind them".

begin;

-- 1. Soft open starting amount
alter table public.profiles alter column connect_points set default 1;

-- 2 and 3. New columns on profiles
alter table public.profiles
  add column if not exists supply_gift_at timestamptz,
  add column if not exists founding_agent boolean not null default false;
grant select (founding_agent) on public.profiles to authenticated;

-- 2. Owner gift on the first listing
create or replace function public.gift_first_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_points integer;
  v_done timestamptz;
begin
  select user_type, connect_points, supply_gift_at
    into v_type, v_points, v_done
    from public.profiles where id = new.owner_id for update;
  if v_type = 'owner' and v_done is null then
    perform set_config('vr.reason', 'welcome_gift', true);
    update public.profiles
       set supply_gift_at = now(), connect_points = greatest(connect_points, 1)
     where id = new.owner_id;
    if v_points < 1 then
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
drop trigger if exists gift_first_listing_trg on public.listings;
create trigger gift_first_listing_trg
  after insert on public.listings
  for each row execute function public.gift_first_listing();

-- 3. Founding agent
create or replace function public.mark_founding_agent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published'
     and now() < timestamptz '2027-02-01 00:00:00+01'
     and exists (select 1 from public.profiles p where p.id = new.agent_id and p.user_type = 'agent' and not p.founding_agent) then
    update public.profiles set founding_agent = true where id = new.agent_id;
  end if;
  return new;
end;
$$;
revoke all on function public.mark_founding_agent() from public, anon, authenticated;
drop trigger if exists mark_founding_agent_trg on public.vacant_apartments;
create trigger mark_founding_agent_trg
  after insert or update of status on public.vacant_apartments
  for each row execute function public.mark_founding_agent();

-- Show the label on an apartment page: one more field in the apartment details
do $$
declare
  v_def text;
  v_new text;
begin
  select pg_get_functiondef('public.get_vacant(uuid)'::regprocedure) into v_def;
  if v_def like '%agent_founding%' then
    raise notice 'get_vacant already shows the founding label. Nothing to change.';
    return;
  end if;
  v_new := replace(v_def, '''agent_id_verified'', p.id_verified,',
                          '''agent_id_verified'', p.id_verified,' || chr(10) || '    ''agent_founding'', coalesce(p.founding_agent, false),');
  if v_new = v_def then
    raise exception 'get_vacant has an unexpected shape. Nothing was changed. Please tell Claude.';
  end if;
  execute v_new;
end;
$$;

-- 4. Audit page: welcome gifts are not "points with no purchase behind them"
do $$
declare
  v_def text;
  v_new text;
begin
  select pg_get_functiondef('public.audit_flags_data()'::regprocedure) into v_def;
  if v_def like '%welcome_gift%' then
    raise notice 'audit_flags_data already knows welcome_gift. Nothing to change.';
    return;
  end if;
  v_new := replace(v_def, '''opening_balance'', ''launch_reset'')', '''opening_balance'', ''launch_reset'', ''welcome_gift'')');
  if v_new = v_def then
    raise exception 'audit_flags_data has an unexpected shape. Nothing was changed. Please tell Claude.';
  end if;
  execute v_new;
end;
$$;

commit;
