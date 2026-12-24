-- Inactive accounts (24 Dec 2026). Safe to run more than once.
--
--  1. HIDE  : a seeker or owner who has not been active for 90 days is left out of People, the Roommates list
--             and the apartments feed. Logging in brings them back at once (nothing is deleted).
--  2. WARN  : after 12 months (365 days) with no login, one notification + email: "we will delete your account in
--             30 days unless you log in". Runs by itself every day (max 15 a day, to protect the email limit).
--  3. DELETE: 30 days after the warning, if the person has still not logged in, the account is erased by the same
--             routine as "Delete account" on the profile page. This step is started by the app (it must also remove
--             the files), see src/app/api/cron/purge-inactive/route.ts and the one-time scheduling block at the end.
--  Never touched: admins, suspended accounts, accounts that hold Connect Points, accounts with any purchase,
--  and people who have not finished sign-up (those have their own 48-hour / 5-day clean-up).

begin;

-- last_active_at must never be empty, so "inactive" can be worked out for everyone
update public.profiles set last_active_at = created_at where last_active_at is null;
alter table public.profiles alter column last_active_at set default now();

alter table public.profiles add column if not exists inactive_warned_at timestamptz;
alter table public.purge_log add column if not exists inactive_deleted integer not null default 0;

-- 1. Roommates list without people who have been away for 90 days
drop function if exists public.list_roommates(text, text, int, int);
drop function if exists public.list_roommates(text, text, text, int, int);
create function public.list_roommates(
  p_state text default null,
  p_area text default null,
  p_gender text default null,
  p_limit int default 12,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_type text;
  v_state text;
  v jsonb;
  v_total int;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select p.user_type, p.looking_state into v_type, v_state
    from public.profiles p where p.id = v_me and not p.is_suspended;
  if not found or v_type is distinct from 'seeker' then
    return jsonb_build_object('total', 0, 'people', '[]'::jsonb);
  end if;

  select count(*)::int into v_total
    from public.profiles p
   where p.user_type = 'seeker' and p.visible_to_seekers
     and p.photo_status is distinct from 'flagged'
     and not p.is_suspended and not coalesce(p.is_paused, false)
     and p.id <> v_me
     and not coalesce(p.is_admin, false)
     and coalesce(p.last_active_at, p.created_at) > now() - interval '90 days'
     and (p_gender is null or p_gender = '' or p.gender = p_gender)
     and (p_state is null or p_state = '' or p.looking_state = p_state)
     and (p_area is null or p_area = '' or p.looking_area = p_area or p.looking_area is null)
     and not public.blocked_between(p.id, v_me)
     and not exists (select 1 from public.roommate_requests r
                      where r.status = 'declined'
                        and ((r.requester_id = v_me and r.receiver_id = p.id)
                          or (r.requester_id = p.id and r.receiver_id = v_me)));

  select coalesce(jsonb_agg(x.j order by x.o1 desc, x.o2 desc), '[]'::jsonb) into v
  from (
    select
      jsonb_build_object(
        'user_id', p.id,
        'first_name', split_part(p.full_name, ' ', 1),
        'age', case when p.birth_year is null then null else extract(year from now())::int - p.birth_year end,
        'gender', p.gender,
        'occupation', p.occupation,
        'smoking', p.smoking,
        'avatar_url', p.avatar_url,
        'bio', p.bio,
        'looking_state', p.looking_state,
        'looking_area', p.looking_area,
        'last_active_at', p.last_active_at,
        'relation', (select case when r.status = 'accepted' then 'connected'
                                 when r.requester_id = v_me then 'sent'
                                 else 'received' end
                       from public.roommate_requests r
                      where (r.requester_id = v_me and r.receiver_id = p.id)
                         or (r.requester_id = p.id and r.receiver_id = v_me))
      ) as j,
      (p.looking_state is not distinct from v_state) as o1,
      p.created_at as o2
    from public.profiles p
   where p.user_type = 'seeker' and p.visible_to_seekers
     and p.photo_status is distinct from 'flagged'
     and not p.is_suspended and not coalesce(p.is_paused, false)
     and p.id <> v_me
     and not coalesce(p.is_admin, false)
     and coalesce(p.last_active_at, p.created_at) > now() - interval '90 days'
     and (p_gender is null or p_gender = '' or p.gender = p_gender)
     and (p_state is null or p_state = '' or p.looking_state = p_state)
     and (p_area is null or p_area = '' or p.looking_area = p_area or p.looking_area is null)
     and not public.blocked_between(p.id, v_me)
     and not exists (select 1 from public.roommate_requests r
                      where r.status = 'declined'
                        and ((r.requester_id = v_me and r.receiver_id = p.id)
                          or (r.requester_id = p.id and r.receiver_id = v_me)))
   order by (p.looking_state is not distinct from v_state) desc, p.created_at desc
   limit greatest(1, least(coalesce(p_limit, 12), 50))
  offset greatest(0, coalesce(p_offset, 0))
  ) x;

  return jsonb_build_object('total', v_total, 'people', v);
end;
$$;
revoke all on function public.list_roommates(text, text, text, int, int) from public, anon;
grant execute on function public.list_roommates(text, text, text, int, int) to authenticated;


-- Who is due a warning or a deletion. p_user lets the delete step re-check one person.
create or replace function public.inactive_account_candidates(p_stage text, p_limit int default 10, p_user uuid default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles p
   where p.user_type is not null
     and not coalesce(p.is_admin, false)
     and not coalesce(p.is_suspended, false)
     and coalesce(p.connect_points, 0) = 0
     and not exists (select 1 from public.payments pay where pay.user_id = p.id)
     and coalesce(p.last_active_at, p.created_at) < now() - interval '365 days'
     and (p_user is null or p.id = p_user)
     and (
       (p_stage = 'warn' and p.inactive_warned_at is null)
       or (p_stage = 'delete'
           and p.inactive_warned_at is not null
           and p.inactive_warned_at < now() - interval '30 days'
           and coalesce(p.last_active_at, p.created_at) <= p.inactive_warned_at)
     )
   order by coalesce(p.last_active_at, p.created_at)
   limit greatest(1, least(coalesce(p_limit, 10), 50));
$$;
revoke all on function public.inactive_account_candidates(text, int, uuid) from public, anon, authenticated;
grant execute on function public.inactive_account_candidates(text, int, uuid) to service_role;

-- 2. Daily warning
create or replace function public.warn_inactive_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  -- Anyone who came back after a warning is cleared
  update public.profiles
     set inactive_warned_at = null
   where inactive_warned_at is not null
     and last_active_at > inactive_warned_at;

  for r in select id from public.inactive_account_candidates('warn', 15) as id loop
    update public.profiles set inactive_warned_at = now() where id = r.id;
    perform public.group_notify(
      r.id, 'inactive_warning',
      'You have not logged in to VerifiedRoomie for over a year. We will delete your account in 30 days unless you log in.',
      '/login'
    );
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.warn_inactive_accounts() from public, anon, authenticated;

-- 3. The actual deletion: re-checks the person, then runs the same routine as "Delete account"
create or replace function public.system_delete_inactive_account(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.inactive_account_candidates('delete', 1, p_user)) then
    return false;
  end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  perform public.delete_my_account();
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  return true;
end;
$$;
revoke all on function public.system_delete_inactive_account(uuid) from public, anon, authenticated;
grant execute on function public.system_delete_inactive_account(uuid) to service_role;

-- Daily warning job, 02:30 UTC (03:30 Lagos)
do $$
begin
  perform cron.unschedule('warn-inactive-accounts');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('warn-inactive-accounts', '30 2 * * *', 'select public.warn_inactive_accounts()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
