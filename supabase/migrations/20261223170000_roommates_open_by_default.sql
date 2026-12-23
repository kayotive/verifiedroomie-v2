-- Change of plan for "Find roommates":
--  * Seekers see each other by default (men and women together). The switch stays, so anyone can hide themselves.
--  * A pending profile photo does not stop anyone from opening the page or being listed (a flagged photo still hides a person).
--  * "Similar listings" for owners now also returns the first photo of each listing (never the owner's own face photo).
-- Safe to run more than once. Run after 20261223150000_roommate_requests.sql.

alter table public.profiles alter column visible_to_seekers set default true;
update public.profiles set visible_to_seekers = true where user_type = 'seeker' and not visible_to_seekers;

-- The switch: any seeker can turn it on or off
drop function if exists public.set_visible_to_seekers(boolean);
create function public.set_visible_to_seekers(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_type text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select p.user_type into v_type from public.profiles p where p.id = v_me and not p.is_suspended;
  if v_type is distinct from 'seeker' then
    raise exception 'Only people looking for an apartment can use this.';
  end if;
  update public.profiles set visible_to_seekers = coalesce(p_on, true) where id = v_me;
  return coalesce(p_on, true);
end;
$$;
revoke all on function public.set_visible_to_seekers(boolean) from public, anon;
grant execute on function public.set_visible_to_seekers(boolean) to authenticated;

-- Browse seekers (any seeker, any gender; optional gender filter)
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

-- Send a request (any seeker to any visible seeker)
drop function if exists public.send_roommate_request(uuid);
create function public.send_roommate_request(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_points int;
  v_name text;
  v_type text;
  e record;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if p_user is null or p_user = v_me then
    raise exception 'This person is not available.';
  end if;

  select p.connect_points, split_part(p.full_name, ' ', 1), p.user_type
    into v_points, v_name, v_type
    from public.profiles p where p.id = v_me and not p.is_suspended for update;
  if not found or v_type is distinct from 'seeker' then
    raise exception 'Only people looking for an apartment can send a roommate request.';
  end if;

  select p.user_type, p.photo_status, p.visible_to_seekers, p.is_suspended,
         coalesce(p.is_paused, false) as is_paused
    into e from public.profiles p where p.id = p_user;
  if not found or e.user_type is distinct from 'seeker' or not e.visible_to_seekers
     or e.photo_status = 'flagged' or e.is_suspended or e.is_paused
     or public.blocked_between(p_user, v_me) then
    raise exception 'This person is not available.';
  end if;

  if exists (select 1 from public.roommate_requests r
              where (r.requester_id = v_me and r.receiver_id = p_user)
                 or (r.requester_id = p_user and r.receiver_id = v_me)) then
    raise exception 'You already have a request or connection with this person.';
  end if;
  if v_points < 1 then
    raise exception 'You have no Connect Points left.';
  end if;

  update public.profiles set connect_points = connect_points - 1 where id = v_me;
  insert into public.roommate_requests (requester_id, receiver_id) values (v_me, p_user);

  perform public.group_notify(
    p_user, 'roommate_request_received',
    coalesce(nullif(v_name, ''), 'Another seeker') || ' wants to connect with you as a possible roommate.',
    '/roommates/requests'
  );
end;
$$;
revoke all on function public.send_roommate_request(uuid) from public, anon;
grant execute on function public.send_roommate_request(uuid) to authenticated;

-- Someone becomes a seeker again: visible by default again (leaving "seeker" still hides them)
create or replace function public.roommate_requests_on_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if old.user_type = 'seeker' and new.user_type is distinct from 'seeker' then
    update public.profiles set visible_to_seekers = false where id = new.id and visible_to_seekers;
    for r in
      select x.id, x.requester_id from public.roommate_requests x
       where x.status = 'pending' and (x.requester_id = new.id or x.receiver_id = new.id)
    loop
      update public.profiles set connect_points = connect_points + 1 where id = r.requester_id;
      delete from public.roommate_requests where id = r.id;
      perform public.group_notify(
        r.requester_id, 'refund',
        'A waiting roommate request ended because that person is no longer looking for an apartment, so your Connect Point was returned.',
        '/roommates'
      );
    end loop;
  elsif new.user_type = 'seeker' and old.user_type is distinct from 'seeker' then
    update public.profiles set visible_to_seekers = true where id = new.id and not visible_to_seekers;
  end if;
  return new;
end;
$$;
revoke all on function public.roommate_requests_on_role_change() from public, anon, authenticated;

-- Similar listings for owners: now with the first photo (never the owner's own face photo)
drop function if exists public.market_listings(text, text, text, int, int);
create function public.market_listings(
  p_state text default null,
  p_area text default null,
  p_type text default null,
  p_limit int default 12,
  p_offset int default 0
)
returns table (
  apartment_type text,
  state text,
  area text,
  contribution_amount numeric,
  move_in_date date,
  created_at timestamptz,
  cover_path text,
  total_count bigint,
  avg_rent numeric,
  min_rent numeric,
  max_rent numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_type text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select p.user_type into v_type
    from public.profiles p
   where p.id = v_me and not p.is_suspended;

  -- Only owners see this page
  if v_type is distinct from 'owner' then
    return;
  end if;

  return query
  select
    l.apartment_type::text,
    l.state::text,
    l.area::text,
    l.contribution_amount::numeric,
    l.move_in_date::date,
    l.created_at::timestamptz,
    (select m.path::text
       from public.listing_media m
      where m.listing_id = l.id and m.kind = 'photo' and m.category is distinct from 'owner_in_room'
      order by (m.category = 'living_room') desc, m.path
      limit 1),
    (count(*) over ())::bigint,
    (avg(l.contribution_amount) over ())::numeric,
    (min(l.contribution_amount) over ())::numeric,
    (max(l.contribution_amount) over ())::numeric
  from public.listings l
  join public.profiles o on o.id = l.owner_id
  where l.status = 'published'
    and l.room_available = true
    and l.last_confirmed_at >= now() - interval '30 days'
    and l.owner_id <> v_me
    and not o.is_suspended
    and not o.is_paused
    and (p_state is null or p_state = '' or l.state = p_state)
    and (p_area is null or p_area = '' or l.area = p_area)
    and (p_type is null or p_type = '' or l.apartment_type = p_type)
  order by l.created_at desc
  limit greatest(1, least(coalesce(p_limit, 12), 50))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;
revoke all on function public.market_listings(text, text, text, int, int) from public, anon;
grant execute on function public.market_listings(text, text, text, int, int) to authenticated;
