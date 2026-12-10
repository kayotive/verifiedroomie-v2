-- Vacant apartments: browse early, clearer messages, and agent totals (10 Dec 2026)
-- 1. The leader of a group that is still gathering people can now LOOK at vacant apartments.
--    Contacting an agent still needs a full group.
-- 2. my_vacant_status() tells the screen which message to show: ready, building, member or none.
-- 3. agent_contact_stats() gives an agent their totals (contacts, replied, waiting, points taken back).
-- Safe to run more than once.

-- The group the caller leads while it is still open or full (for browsing only)
create or replace function public.my_vacant_browse()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id
  from public.search_groups g
  join public.profiles p on p.id = g.owner_id
  where g.owner_id = auth.uid()
    and g.status in ('open', 'full')
    and not g.admin_hidden
    and not p.is_suspended
  limit 1;
$$;
revoke all on function public.my_vacant_browse() from public, anon;
grant execute on function public.my_vacant_browse() to authenticated;

drop function if exists public.my_vacant_status();
create function public.my_vacant_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ready uuid := public.my_vacant_unlock();
  v_build uuid := public.my_vacant_browse();
  v_id uuid := coalesce(v_ready, v_build);
begin
  if auth.uid() is null then
    return jsonb_build_object('mode', 'none');
  end if;
  if v_id is not null then
    return (
      select jsonb_build_object(
        'mode', case when v_ready is not null then 'ready' else 'building' end,
        'id', g.id, 'state', g.state, 'area', g.area, 'apartment_type', g.apartment_type,
        'total_rent', g.total_rent, 'people_needed', g.people_needed, 'gender', g.gender,
        'member_count', (select count(*) from public.group_members m where m.group_id = g.id)
      )
      from public.search_groups g where g.id = v_id
    );
  end if;
  if exists (
    select 1 from public.group_members m
      join public.search_groups g on g.id = m.group_id
     where m.user_id = auth.uid() and g.status in ('open', 'full', 'paused')
  ) then
    return jsonb_build_object('mode', 'member');
  end if;
  return jsonb_build_object('mode', 'none');
end;
$$;
revoke all on function public.my_vacant_status() from public, anon;
grant execute on function public.my_vacant_status() to authenticated;

create or replace function public.list_vacant(p_state text default null, p_type text default null, p_max_rent numeric default null)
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
  v_group uuid := coalesce(public.my_vacant_unlock(), public.my_vacant_browse());
  v_state text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if v_group is null then
    raise exception 'Join or start a group, and be its leader, to see vacant apartments.';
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

create or replace function public.get_vacant(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_group uuid := coalesce(public.my_vacant_unlock(), public.my_vacant_browse());
  v_can_contact boolean := public.my_vacant_unlock() is not null;
  v_contacted boolean;
  v_refunded boolean;
  v jsonb;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  v_contacted := exists (
    select 1 from public.vacant_contacts c where c.apartment_id = p_id and c.requested_by = v_me
  );
  v_refunded := exists (
    select 1 from public.vacant_contacts c
     where c.apartment_id = p_id and c.requested_by = v_me and c.refunded_at is not null
  );
  if v_group is null and not v_contacted then
    raise exception 'Vacant apartments open when your group is complete.';
  end if;

  select jsonb_build_object(
    'id', a.id,
    'apartment_type', a.apartment_type,
    'state', a.state,
    'area', a.area,
    'yearly_rent', a.yearly_rent,
    'description', a.description,
    'available_from', a.available_from,
    'status', a.status,
    'agent_name', split_part(p.full_name, ' ', 1),
    'agent_id_verified', p.id_verified,
    'agent_photo', p.avatar_url,
    'can_contact', v_can_contact,
    'contacted', v_contacted,
    'refunded', v_refunded,
    'whatsapp', case when v_contacted and not v_refunded and not p.is_suspended then a.whatsapp end,
    'media', coalesce((
      select jsonb_agg(jsonb_build_object('kind', m.kind, 'category', m.category, 'path', m.path)
                       order by (m.kind = 'video'), m.created_at)
      from public.vacant_media m where m.apartment_id = a.id
    ), '[]'::jsonb)
  ) into v
  from public.vacant_apartments a
  join public.profiles p on p.id = a.agent_id
  where a.id = p_id
    and not p.is_suspended
    and not public.blocked_between(a.agent_id, v_me)
    and (
      v_contacted
      or (a.status = 'published' and a.last_confirmed_at >= now() - interval '30 days')
    );

  if v is null then
    raise exception 'This apartment is no longer available.';
  end if;
  return v;
end;
$$;
revoke all on function public.get_vacant(uuid) from public, anon;
grant execute on function public.get_vacant(uuid) to authenticated;

-- An agent's own totals
drop function if exists public.agent_contact_stats();
create function public.agent_contact_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'received', count(*),
    'replied', count(*) filter (where c.replied_at is not null),
    'waiting', count(*) filter (where c.replied_at is null and c.refunded_at is null and c.outcome is null),
    'taken_back', count(*) filter (where c.refunded_at is not null),
    'rented', count(*) filter (where c.outcome = 'rented_to_group')
  )
  from public.vacant_contacts c
  join public.vacant_apartments a on a.id = c.apartment_id
  where a.agent_id = auth.uid();
$$;
revoke all on function public.agent_contact_stats() from public, anon;
grant execute on function public.agent_contact_stats() to authenticated;
