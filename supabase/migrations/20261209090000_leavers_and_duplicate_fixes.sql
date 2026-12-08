-- Fixes after testing (9 Dec 2026)
-- 1. Groups: a person who LEFT a group can ask to join again on their own terms, but that group's leader
--    can no longer see them in the invite list or invite them (we do not know why they left).
--    A person who was REMOVED stays fully blocked, as before.
-- 2. Duplicate listings: "Not a duplicate, both are fine" removes a pair from the roommate list,
--    like the apartment list already had.
-- 3. The duplicate cards can show that proof was already received.
-- Safe to run more than once. Nothing is deleted from your data by running this file.

create table if not exists public.group_departures (
  group_id uuid not null references public.search_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('left', 'removed')),
  at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_departures enable row level security;
revoke all on public.group_departures from anon, authenticated;

create table if not exists public.listing_pair_dismissals (
  listing_a uuid not null,
  listing_b uuid not null,
  admin_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (listing_a, listing_b),
  check (listing_a < listing_b)
);
alter table public.listing_pair_dismissals enable row level security;
revoke all on public.listing_pair_dismissals from anon, authenticated;

-- People removed before this fix are already blocked through their rejected request.
-- People who left before this fix were not recorded, so they can still show up once.

create or replace function public.leave_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_role text;
  v_name text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select * into g from public.search_groups s where s.id = p_group for update;
  if not found then
    raise exception 'This group could not be found.';
  end if;

  select m.role into v_role from public.group_members m where m.group_id = g.id and m.user_id = v_me;
  if v_role is null then
    raise exception 'You are not in this group.';
  end if;
  if v_role = 'owner' then
    raise exception 'You started this group. Close the group instead.';
  end if;

  select split_part(p.full_name, ' ', 1) into v_name from public.profiles p where p.id = v_me;

  delete from public.group_members where group_id = g.id and user_id = v_me;
  delete from public.group_requests where group_id = g.id and seeker_id = v_me;

  -- Leaving is their own choice: they can ask to join again, but this leader cannot invite them
  insert into public.group_departures (group_id, user_id, kind) values (g.id, v_me, 'left')
  on conflict (group_id, user_id) do update set kind = 'left', at = now();

  perform public.group_notify(
    g.owner_id, 'group_member_left',
    coalesce(nullif(v_name, ''), 'Someone') || ' left your group. A place is free again.',
    '/groups/' || g.id::text
  );
end;
$$;

create or replace function public.remove_member(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select * into g from public.search_groups s where s.id = p_group for update;
  if not found or g.owner_id <> v_me then
    raise exception 'This group could not be found.';
  end if;
  if p_user = v_me then
    raise exception 'You started this group. Close the group instead.';
  end if;
  if g.status in ('housed', 'closed') then
    raise exception 'This group is closed.';
  end if;

  delete from public.group_members where group_id = g.id and user_id = p_user;
  if not found then
    raise exception 'That person is not in your group.';
  end if;

  insert into public.group_departures (group_id, user_id, kind) values (g.id, p_user, 'removed')
  on conflict (group_id, user_id) do update set kind = 'removed', at = now();

  -- They cannot ask to join this group again, and no Connect Point is returned
  update public.group_requests set status = 'rejected', responded_at = now()
   where group_id = g.id and seeker_id = p_user;

  perform public.group_notify(
    p_user, 'group_removed',
    'You were removed from a group.',
    '/groups'
  );
end;
$$;

create or replace function public.list_invitable_seekers(p_group uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v jsonb;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into g from public.search_groups s where s.id = p_group and s.owner_id = v_me;
  if not found then
    raise exception 'This group is not available.';
  end if;
  if g.status <> 'open' or g.admin_hidden then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb) into v
  from (
    select
      p.id as user_id,
      split_part(p.full_name, ' ', 1) as first_name,
      case when p.birth_year is null then null else extract(year from now())::int - p.birth_year end as age,
      p.gender, p.occupation, p.smoking, p.avatar_url, p.bio,
      (p.looking_area is not distinct from g.area and g.area is not null) as same_area
    from public.profiles p
    where p.user_type = 'seeker'
      and p.open_to_invites
      and p.photo_status = 'approved'
      and not p.is_suspended
      and not coalesce(p.is_paused, false)
      and p.gender = g.gender
      and p.looking_state = g.state
      and p.id <> v_me
      and not exists (select 1 from public.group_members m where m.user_id = p.id)
      and not public.blocked_between(p.id, v_me)
      and not exists (select 1 from public.group_invites i where i.group_id = g.id and i.invitee_id = p.id)
      and not exists (select 1 from public.group_requests q where q.group_id = g.id and q.seeker_id = p.id)
      and not exists (select 1 from public.group_departures d where d.group_id = g.id and d.user_id = p.id)
    order by (p.looking_area is not distinct from g.area and g.area is not null) desc, p.created_at desc
    limit 30
  ) x;
  return v;
end;
$$;
revoke all on function public.list_invitable_seekers(uuid) from public, anon;
grant execute on function public.list_invitable_seekers(uuid) to authenticated;

create or replace function public.invite_to_group(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_points int;
  v_name text;
  v_members int;
  v_pending int;
  e record;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  -- Lock the group first, then the person who pays
  select * into g from public.search_groups s where s.id = p_group and s.owner_id = v_me for update;
  if not found then
    raise exception 'This group is not available.';
  end if;
  if g.status <> 'open' or g.admin_hidden then
    raise exception 'You can only invite people while your group has free places and is open.';
  end if;

  select p.connect_points, split_part(p.full_name, ' ', 1) into v_points, v_name
    from public.profiles p where p.id = v_me and not p.is_suspended for update;
  if not found then
    raise exception 'This group is not available.';
  end if;

  select p.id, p.user_type, p.photo_status, p.gender, p.looking_state, p.open_to_invites,
         p.is_suspended, coalesce(p.is_paused, false) as is_paused
    into e from public.profiles p where p.id = p_user;
  if not found or e.user_type is distinct from 'seeker' or not e.open_to_invites
     or e.photo_status is distinct from 'approved' or e.is_suspended or e.is_paused
     or e.gender is distinct from g.gender or e.looking_state is distinct from g.state
     or p_user = v_me
     or exists (select 1 from public.group_members m where m.user_id = p_user)
     or exists (select 1 from public.group_departures d where d.group_id = g.id and d.user_id = p_user)
     or public.blocked_between(p_user, v_me) then
    raise exception 'This person is not available to invite.';
  end if;
  if exists (select 1 from public.group_invites i where i.group_id = g.id and i.invitee_id = p_user) then
    raise exception 'You already invited this person.';
  end if;
  if exists (select 1 from public.group_requests q where q.group_id = g.id and q.seeker_id = p_user) then
    raise exception 'This person already asked to join. Please answer their request instead.';
  end if;

  select count(*)::int into v_members from public.group_members m where m.group_id = g.id;
  select count(*)::int into v_pending from public.group_invites i where i.group_id = g.id and i.status = 'pending';
  if v_members + v_pending >= g.people_needed then
    raise exception 'You have already invited enough people to fill your group. Wait for answers, or cancel an invitation.';
  end if;
  if v_points < 1 then
    raise exception 'You have no Connect Points left.';
  end if;

  update public.profiles set connect_points = connect_points - 1 where id = v_me;
  insert into public.group_invites (group_id, invitee_id, invited_by) values (g.id, p_user, v_me);

  perform public.group_notify(
    p_user, 'group_invite_received',
    coalesce(nullif(v_name, ''), 'A group leader') || ' invited you to join their group in '
      || coalesce(g.area || ', ', '') || g.state || '.',
    '/groups'
  );
end;
$$;
revoke all on function public.invite_to_group(uuid, uuid) from public, anon;
grant execute on function public.invite_to_group(uuid, uuid) to authenticated;

create or replace function public.duplicate_listing_report()
returns table (
  listing_a uuid,
  listing_b uuid,
  same_photos int,
  similar_photos int,
  same_text boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;

  return query
  with exact_pairs as (
    select a.listing_id as la, b.listing_id as lb, count(*)::int as n
    from public.listing_media a
    join public.listing_media b
      on a.photo_hash = b.photo_hash and a.listing_id < b.listing_id
    join public.listings x on x.id = a.listing_id
    join public.listings y on y.id = b.listing_id
    where a.photo_hash is not null
      and x.owner_id <> y.owner_id
    group by a.listing_id, b.listing_id
  ),
  visual_pairs as (
    select a.listing_id as la, b.listing_id as lb, count(*)::int as n
    from public.listing_media a
    join public.listing_media b
      on a.listing_id < b.listing_id
     and a.visual_hash is not null and b.visual_hash is not null
     and bit_count(('x' || a.visual_hash)::bit(64) # ('x' || b.visual_hash)::bit(64)) <= 5
    join public.listings x on x.id = a.listing_id
    join public.listings y on y.id = b.listing_id
    where x.owner_id <> y.owner_id
    group by a.listing_id, b.listing_id
  ),
  text_pairs as (
    select x.id as la, y.id as lb
    from public.listings x
    join public.listings y
      on x.id < y.id
     and x.owner_id <> y.owner_id
     and length(trim(coalesce(x.description, ''))) >= 30
     and lower(regexp_replace(x.description, '\s+', ' ', 'g'))
       = lower(regexp_replace(y.description, '\s+', ' ', 'g'))
  ),
  all_pairs as (
    select la, lb from exact_pairs
    union select la, lb from visual_pairs
    union select la, lb from text_pairs
  )
  select p.la, p.lb,
         coalesce(e.n, 0),
         coalesce(v.n, 0),
         (t.la is not null)
  from all_pairs p
  left join exact_pairs e on e.la = p.la and e.lb = p.lb
  left join visual_pairs v on v.la = p.la and v.lb = p.lb
  left join text_pairs t on t.la = p.la and t.lb = p.lb
  where not exists (select 1 from public.listing_pair_dismissals d
                     where d.listing_a = p.la and d.listing_b = p.lb)
  order by coalesce(e.n, 0) desc, coalesce(v.n, 0) desc;
end;
$$;
revoke all on function public.duplicate_listing_report() from public;
grant execute on function public.duplicate_listing_report() to authenticated;

create or replace function public.admin_dismiss_listing_pair(p_a uuid, p_b uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_a is null or p_b is null or p_a = p_b then
    raise exception 'Something went wrong. Please try again.';
  end if;
  insert into public.listing_pair_dismissals (listing_a, listing_b, admin_id)
  values (least(p_a, p_b), greatest(p_a, p_b), auth.uid())
  on conflict do nothing;
end;
$$;
revoke all on function public.admin_dismiss_listing_pair(uuid, uuid) from public, anon;
grant execute on function public.admin_dismiss_listing_pair(uuid, uuid) to authenticated;

drop function if exists public.admin_listing_facts(uuid[]);
create function public.admin_listing_facts(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id,
           'owner_id', l.owner_id,
           'owner_name', p.full_name,
           'owner_photo', p.avatar_url,
           'owner_joined_at', p.created_at,
           'id_verified', coalesce(p.id_verified, false),
           'apartment_verified', coalesce(l.apartment_verified, false),
           'area', l.area,
           'listed_at', l.created_at,
           'earlier_removals', (select count(*) from public.admin_listing_actions a
                                 where a.owner_id = l.owner_id and a.action = 'removed'),
           'proof_requested_at', (select max(a.created_at) from public.admin_listing_actions a
                                   where a.listing_id = l.id and a.action = 'proof_requested'),
           'proof_resolved_at', (select max(a.resolved_at) from public.admin_listing_actions a
                                  where a.listing_id = l.id and a.action = 'proof_requested')
         )), '[]'::jsonb) into v
    from public.listings l
    join public.profiles p on p.id = l.owner_id
   where l.id = any (coalesce(p_ids, '{}'));
  return v;
end;
$$;
revoke all on function public.admin_listing_facts(uuid[]) from public, anon;
grant execute on function public.admin_listing_facts(uuid[]) to authenticated;

drop function if exists public.admin_vacant_pair_facts(uuid[]);
create function public.admin_vacant_pair_facts(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id,
           'agent_id', a.agent_id,
           'agent_name', p.full_name,
           'agent_photo', p.avatar_url,
           'agent_joined_at', p.created_at,
           'id_verified', coalesce(p.id_verified, false),
           'apartment_type', a.apartment_type,
           'state', a.state,
           'area', a.area,
           'yearly_rent', a.yearly_rent,
           'status', a.status,
           'posted_at', a.created_at,
           'proof_requested_at', (select max(x.created_at) from public.admin_vacant_actions x
                                   where x.apartment_id = a.id and x.action = 'proof_requested'),
           'proof_resolved_at', (select max(x.resolved_at) from public.admin_vacant_actions x
                                  where x.apartment_id = a.id and x.action = 'proof_requested'),
           'earlier_rejections', (select count(*) from public.vacant_apartments o
                                   where o.agent_id = a.agent_id and o.status = 'rejected'),
           'media', coalesce((
             select jsonb_agg(jsonb_build_object('category', m.category, 'path', m.path) order by m.created_at)
               from public.vacant_media m where m.apartment_id = a.id and m.kind = 'photo'
           ), '[]'::jsonb)
         )), '[]'::jsonb) into v
    from public.vacant_apartments a
    join public.profiles p on p.id = a.agent_id
   where a.id = any (coalesce(p_ids, '{}'));
  return v;
end;
$$;
revoke all on function public.admin_vacant_pair_facts(uuid[]) from public, anon;
grant execute on function public.admin_vacant_pair_facts(uuid[]) to authenticated;
