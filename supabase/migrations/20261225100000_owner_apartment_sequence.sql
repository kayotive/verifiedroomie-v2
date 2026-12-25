-- Owners who never post an apartment (25 Dec 2026). Safe to run more than once.
--
--  1. Admin "Owners with / without apartments" tabs no longer count admin accounts.
--  2. Day 1  : the existing reminder (reworded to "apartment").
--     Day 4  : second email, "seekers are searching, posting takes a few minutes".
--     Day 10 : final notice, "post an apartment or switch to seeker, or your account is deleted in 4 days".
--     Day 14 : deletion (at least 4 days after the final notice). The deleting itself is started by the app
--              (it must also remove files): src/app/api/cron/purge-inactive/route.ts, already scheduled.
--  Counted from the day the person signed up. Only owners who NEVER posted an apartment; owners who posted
--  once and later removed it are not touched (they fall under the 12-month inactivity rule).
--  Never touched: admins, suspended accounts, anyone with a purchase. Free (promo) points do not protect an account.
--  Posting an apartment, or switching to seeker, stops everything at once.

begin;

alter table public.profiles add column if not exists ever_listed boolean not null default false;
alter table public.profiles add column if not exists owner_nudge4_at timestamptz;
alter table public.profiles add column if not exists owner_final_notice_at timestamptz;
alter table public.purge_log add column if not exists owner_deleted integer not null default 0;

-- Remember that an owner posted at least once (even if the apartment is deleted later)
update public.profiles p set ever_listed = true
 where not p.ever_listed
   and (p.supply_gift_at is not null or exists (select 1 from public.listings l where l.owner_id = p.id));

create or replace function public.mark_ever_listed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set ever_listed = true where id = new.owner_id and not ever_listed;
  return new;
end;
$$;
revoke all on function public.mark_ever_listed() from public, anon, authenticated;
drop trigger if exists mark_ever_listed_trg on public.listings;
create trigger mark_ever_listed_trg after insert on public.listings
  for each row execute function public.mark_ever_listed();

-- 1. Admin tabs without admin accounts
drop function if exists public.admin_list_users(text, text, int, int);
create function public.admin_list_users(p_role text, p_q text, p_limit int, p_offset int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := replace(replace(btrim(coalesce(p_q, '')), '%', ''), '_', '');
  v_total int;
  v_rows jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_role not in ('owner', 'owner_listed', 'owner_unlisted', 'seeker', 'agent', 'any') then
    raise exception 'Unknown group.';
  end if;

  select count(*) into v_total
  from public.profiles p
  left join auth.users u on u.id = p.id
  where (p.user_type = p_role
         or (p_role = 'any' and p.user_type is not null)
         or (p_role = 'owner_listed' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and exists (select 1 from public.listings l0 where l0.owner_id = p.id))
         or (p_role = 'owner_unlisted' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and not exists (select 1 from public.listings l0 where l0.owner_id = p.id)))
    and (q = '' or p.id::text = btrim(coalesce(p_q, '')) or p.full_name ilike '%' || q || '%' or u.email ilike '%' || q || '%');

  select coalesce(jsonb_agg(r.j order by r.created_at desc), '[]'::jsonb) into v_rows
  from (
    select p.created_at,
      jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'email', u.email, 'photo', p.avatar_url,
        'user_type', p.user_type, 'gender', p.gender, 'birth_year', p.birth_year,
        'occupation', p.occupation, 'religion', p.religion, 'smoking', p.smoking,
        'bio', p.bio, 'pref', p.roomie_gender_preference,
        'looking_state', p.looking_state, 'looking_area', p.looking_area,
        'id_verified', coalesce(p.id_verified, false), 'phone_verified', coalesce(p.phone_verified, false),
        'photo_status', p.photo_status,
        'is_suspended', coalesce(p.is_suspended, false), 'is_paused', coalesce(p.is_paused, false),
        'is_admin', coalesce(p.is_admin, false),
        'points', p.connect_points, 'joined_at', p.created_at, 'last_active_at', p.last_active_at,
        'listing', (
          select jsonb_build_object(
            'id', l.id, 'area', l.area, 'apartment_type', l.apartment_type,
            'amount', l.contribution_amount, 'status', l.status,
            'apartment_verified', coalesce(l.apartment_verified, false),
            'created_at', l.created_at,
            'cover', (select m.path from public.listing_media m
                       where m.listing_id = l.id and m.kind = 'photo' and m.category is distinct from 'owner_in_room'
                       order by (m.category = 'living_room') desc, m.path limit 1),
            'owner_photo', (select m.path from public.listing_media m
                             where m.listing_id = l.id and m.category = 'owner_in_room' limit 1),
            'photos', (select count(*) from public.listing_media m
                        where m.listing_id = l.id and m.kind = 'photo' and m.category is distinct from 'owner_in_room'),
            'live_photos', (select count(*) from public.listing_media m
                             where m.listing_id = l.id and m.kind = 'photo' and m.taken_in_app
                               and m.category is distinct from 'owner_in_room'))
          from public.listings l where l.owner_id = p.id order by l.created_at desc limit 1),
        'apartments', (select count(*) from public.vacant_apartments a where a.agent_id = p.id and a.status <> 'draft'),
        'apartments_live', (select count(*) from public.vacant_apartments a where a.agent_id = p.id and a.status = 'published')
      ) as j
    from public.profiles p
    left join auth.users u on u.id = p.id
    where (p.user_type = p_role
         or (p_role = 'any' and p.user_type is not null)
         or (p_role = 'owner_listed' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and exists (select 1 from public.listings l0 where l0.owner_id = p.id))
         or (p_role = 'owner_unlisted' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and not exists (select 1 from public.listings l0 where l0.owner_id = p.id)))
      and (q = '' or p.id::text = btrim(coalesce(p_q, '')) or p.full_name ilike '%' || q || '%' or u.email ilike '%' || q || '%')
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 12), 1), 50)
    offset greatest(coalesce(p_offset, 0), 0)
  ) r;

  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;
revoke all on function public.admin_list_users(text, text, int, int) from public, anon;
grant execute on function public.admin_list_users(text, text, int, int) to authenticated;


-- Who is due which step
create or replace function public.owner_apartment_candidates(p_stage text, p_limit int default 15, p_user uuid default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.user_type = 'owner'
     and p.avatar_url is not null
     and u.email_confirmed_at is not null
     and not coalesce(p.is_admin, false)
     and not coalesce(p.is_suspended, false)
     and not p.ever_listed
     and not exists (select 1 from public.listings l where l.owner_id = p.id)
     and not exists (select 1 from public.payments pay where pay.user_id = p.id)
     and (p_user is null or p.id = p_user)
     and (
       (p_stage = 'day4' and p.owner_nudge4_at is null and p.owner_final_notice_at is null
          and u.created_at < now() - interval '4 days')
       or (p_stage = 'final' and p.owner_final_notice_at is null
          and u.created_at < now() - interval '10 days')
       or (p_stage = 'delete' and p.owner_final_notice_at is not null
          and p.owner_final_notice_at < now() - interval '4 days'
          and u.created_at < now() - interval '14 days')
     )
   order by u.created_at
   limit greatest(1, least(coalesce(p_limit, 15), 50));
$$;
revoke all on function public.owner_apartment_candidates(text, int, uuid) from public, anon, authenticated;
grant execute on function public.owner_apartment_candidates(text, int, uuid) to service_role;

-- Day 4 and Day 10 emails (notifications are emailed by the existing system)
create or replace function public.send_owner_apartment_sequence()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
  v_today integer;
begin
  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 70 then return 0; end if;

  for r in select id from public.owner_apartment_candidates('final', 15) as id loop
    update public.profiles set owner_final_notice_at = now() where id = r.id;
    perform public.group_notify(
      r.id, 'owner_final_notice',
      'Final notice: you registered as an owner but have not posted an apartment. Post your apartment, or switch to a seeker account from your profile if you no longer have an apartment. If you do neither, your account will be deleted in 4 days.',
      '/listings/new');
    n := n + 1;
  end loop;

  for r in select id from public.owner_apartment_candidates('day4', 15) as id loop
    update public.profiles set owner_nudge4_at = now() where id = r.id;
    perform public.group_notify(
      r.id, 'owner_apartment_reminder',
      'Seekers are searching on VerifiedRoomie now. You registered as someone who already owns an apartment and is willing to share it, and posting your apartment takes just a few minutes.',
      '/listings/new');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.send_owner_apartment_sequence() from public, anon, authenticated;

-- Day 14 deletion: re-checks the person, then runs the same routine as "Delete account"
create or replace function public.system_delete_owner_no_apartment(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.owner_apartment_candidates('delete', 1, p_user)) then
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
revoke all on function public.system_delete_owner_no_apartment(uuid) from public, anon, authenticated;
grant execute on function public.system_delete_owner_no_apartment(uuid) to service_role;

-- Day 1 reminder: same rules as before, wording now says "apartment"
create or replace function public.send_listing_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_sent integer := 0;
  v_today integer;
begin
  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 70 then return 0; end if;

  for r in
    select p.id, p.user_type
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.user_type in ('owner', 'agent')
       and p.avatar_url is not null
       and coalesce(p.is_admin, false) = false
       and coalesce(p.is_suspended, false) = false
       and p.listing_reminded_at is null
       and (p.signup_reminded_at is null or p.signup_reminded_at < now() - interval '24 hours')
       and u.email_confirmed_at is not null
       and u.created_at < now() - interval '24 hours'
       and (
         (p.user_type = 'owner' and not exists (select 1 from public.listings l where l.owner_id = p.id))
         or (p.user_type = 'agent' and not exists (select 1 from public.vacant_apartments v where v.agent_id = p.id))
       )
     order by u.created_at
     limit 30
  loop
    update public.profiles set listing_reminded_at = now() where id = r.id;
    if r.user_type = 'agent' then
      perform public.group_notify(
        r.id, 'post_apartment_reminder',
        'You joined VerifiedRoomie as an agent, but you have not posted a vacant apartment yet. Groups and seekers can only find you once an apartment is live. Posting is free, and our team checks each apartment before it shows.',
        '/agent/new');
    else
      perform public.group_notify(
        r.id, 'post_listing_reminder',
        'You joined VerifiedRoomie as someone with an apartment, but your apartment is not posted yet. Seekers can only find you once it is live.',
        '/listings/new');
    end if;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;
revoke all on function public.send_listing_reminders() from public, anon, authenticated;

-- Daily at 07:45 UTC (08:45 Lagos), after the Day 1 reminder at 08:35
do $$
begin
  perform cron.unschedule('owner-apartment-sequence');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('owner-apartment-sequence', '45 7 * * *', 'select public.send_owner_apartment_sequence()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
