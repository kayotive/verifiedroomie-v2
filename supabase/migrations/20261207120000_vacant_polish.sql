-- Looking Together, Phase 2 polish:
--  * "Group of 0" fix: the agent's list now shows the size the group had when it was complete,
--    even after the group is housed or closed.
--  * Agents also see the group leader's profile photo and what the group was looking for.
--  * Browsing vacant apartments can be filtered by a budget, and the screen can start at the group's own place.
--  * Cards show the agent's photo and name.
-- Safe to run more than once. It only replaces functions.

-- The group the caller owns while it is complete (what the vacant screen starts from)
drop function if exists public.my_vacant_group();
create function public.my_vacant_group()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', g.id, 'state', g.state, 'area', g.area, 'apartment_type', g.apartment_type,
    'total_rent', g.total_rent, 'people_needed', g.people_needed, 'gender', g.gender
  )
  from public.search_groups g
  where g.id = public.my_vacant_unlock();
$$;
revoke all on function public.my_vacant_group() from public, anon;
grant execute on function public.my_vacant_group() to authenticated;

drop function if exists public.list_vacant(text, text);
drop function if exists public.list_vacant(text, text, numeric);
create function public.list_vacant(p_state text default null, p_type text default null, p_max_rent numeric default null)
returns table (
  id uuid,
  apartment_type text,
  state text,
  area text,
  yearly_rent numeric,
  available_from date,
  cover_path text,
  photo_count int,
  agent_name text,
  agent_photo text,
  agent_id_verified boolean,
  contacted boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_group uuid := public.my_vacant_unlock();
  v_state text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if v_group is null then
    raise exception 'Vacant apartments open when your group is complete.';
  end if;
  select g.state into v_state from public.search_groups g where g.id = v_group;

  return query
  select
    a.id,
    a.apartment_type::text,
    a.state::text,
    a.area::text,
    a.yearly_rent::numeric,
    a.available_from::date,
    (select m.path::text from public.vacant_media m
      where m.apartment_id = a.id and m.kind = 'photo'
      order by (m.category = 'living_room') desc, m.created_at limit 1),
    (select count(*)::int from public.vacant_media m where m.apartment_id = a.id and m.kind = 'photo'),
    split_part(p.full_name, ' ', 1)::text,
    p.avatar_url::text,
    p.id_verified,
    exists (select 1 from public.vacant_contacts c where c.apartment_id = a.id and c.requested_by = v_me),
    a.created_at
  from public.vacant_apartments a
  join public.profiles p on p.id = a.agent_id
  where a.status = 'published'
    and a.last_confirmed_at >= now() - interval '30 days'
    and not p.is_suspended
    and not public.blocked_between(a.agent_id, v_me)
    and (p_state is null or a.state = p_state)
    and (p_type is null or a.apartment_type = p_type)
    and (p_max_rent is null or a.yearly_rent <= p_max_rent)
  order by (a.state = v_state) desc, a.created_at desc
  limit 100;
end;
$$;
revoke all on function public.list_vacant(text, text, numeric) from public, anon;
grant execute on function public.list_vacant(text, text, numeric) to authenticated;

drop function if exists public.my_vacant_contacts();
create function public.my_vacant_contacts()
returns table (
  apartment_id uuid,
  area text,
  state text,
  apartment_type text,
  yearly_rent numeric,
  whatsapp text,
  agent_name text,
  agent_photo text,
  agent_id_verified boolean,
  contacted_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.area::text, a.state::text, a.apartment_type::text, a.yearly_rent::numeric,
         (case when not p.is_suspended then a.whatsapp end)::text,
         split_part(p.full_name, ' ', 1)::text, p.avatar_url::text, p.id_verified, c.created_at
  from public.vacant_contacts c
  join public.vacant_apartments a on a.id = c.apartment_id
  join public.profiles p on p.id = a.agent_id
  where c.requested_by = auth.uid()
  order by c.created_at desc
  limit 50;
$$;
revoke all on function public.my_vacant_contacts() from public, anon;
grant execute on function public.my_vacant_contacts() to authenticated;

drop function if exists public.agent_contacts();
create function public.agent_contacts()
returns table (
  id uuid,
  apartment_id uuid,
  area text,
  state text,
  group_size int,
  group_gender text,
  group_total_rent numeric,
  group_hub text,
  group_area text,
  group_type text,
  asker_first_name text,
  asker_photo text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.agent_check(false);
  return query
  select
    c.id,
    a.id,
    a.area::text,
    a.state::text,
    g.people_needed::int,            -- the group was complete when it asked, so this never drops to 0
    g.gender::text,
    g.total_rent::numeric,
    g.state::text,
    g.area::text,
    g.apartment_type::text,
    split_part(p.full_name, ' ', 1)::text,
    p.avatar_url::text,
    c.created_at
  from public.vacant_contacts c
  join public.vacant_apartments a on a.id = c.apartment_id
  join public.search_groups g on g.id = c.group_id
  join public.profiles p on p.id = c.requested_by
  where a.agent_id = auth.uid()
    and not public.blocked_between(c.requested_by, auth.uid())
  order by c.created_at desc
  limit 100;
end;
$$;
revoke all on function public.agent_contacts() from public, anon;
grant execute on function public.agent_contacts() to authenticated;

-- Same wording as the agent's list: "A female group of 2 ..."
create or replace function public.contact_vacant(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_group uuid := public.my_vacant_unlock();
  g public.search_groups%rowtype;
  a public.vacant_apartments%rowtype;
  v_points int;
  v_suspended boolean;
  v_first text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if v_group is null then
    raise exception 'Vacant apartments open when your group is complete.';
  end if;

  select * into g from public.search_groups where id = v_group for update;
  if not found or g.status <> 'full' then
    raise exception 'Vacant apartments open when your group is complete.';
  end if;

  select * into a from public.vacant_apartments where id = p_id;
  if not found
     or a.status <> 'published'
     or a.last_confirmed_at < now() - interval '30 days'
     or public.blocked_between(a.agent_id, v_me) then
    raise exception 'This apartment is no longer available.';
  end if;
  select p.is_suspended into v_suspended from public.profiles p where p.id = a.agent_id;
  if coalesce(v_suspended, true) then
    raise exception 'This apartment is no longer available.';
  end if;

  if exists (select 1 from public.vacant_contacts c where c.apartment_id = p_id and c.group_id = v_group) then
    raise exception 'Your group has already contacted this agent about this apartment.';
  end if;

  select connect_points, split_part(full_name, ' ', 1) into v_points, v_first
    from public.profiles where id = v_me for update;
  if coalesce(v_points, 0) < 1 then
    raise exception 'You have no Connect Points left.';
  end if;

  update public.profiles set connect_points = connect_points - 1 where id = v_me;
  insert into public.vacant_contacts (apartment_id, group_id, requested_by)
  values (p_id, v_group, v_me);

  perform public.group_notify(
    a.agent_id, 'vacant_contact',
    v_first || ', the leader of a ' || g.gender || ' group of ' || g.people_needed::text
      || ', asked about your apartment in ' || a.area
      || '. They have your WhatsApp number and will message you.',
    '/agent'
  );
end;
$$;
revoke all on function public.contact_vacant(uuid) from public, anon;
grant execute on function public.contact_vacant(uuid) to authenticated;