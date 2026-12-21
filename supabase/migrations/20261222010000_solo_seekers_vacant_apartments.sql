-- Seekers who are NOT in a group can now look at agents' vacant apartments and contact an agent
-- on their own, for 1 Connect Point (21 Dec 2026). Safe to run more than once.
-- Groups work exactly as before. A seeker who is in a group still leaves it to the group leader.
-- "On their own" = a seeker who is not a member of any open, full or paused group.

begin;

-- 1. A contact can now come from one person (no group)
alter table public.vacant_contacts alter column group_id drop not null;
create unique index if not exists vacant_contacts_solo_unique
  on public.vacant_contacts (apartment_id, requested_by) where group_id is null;

-- 2. Is the signed-in person a seeker renting on their own?
create or replace function public.my_is_solo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.profiles p
            where p.id = auth.uid() and p.user_type = 'seeker' and not coalesce(p.is_suspended, false))
     and not exists (
           select 1 from public.group_members m
             join public.search_groups g on g.id = m.group_id
            where m.user_id = auth.uid() and g.status in ('open', 'full', 'paused'));
$$;
revoke all on function public.my_is_solo() from public, anon;
grant execute on function public.my_is_solo() to authenticated;

-- 3. Status for the Vacant apartments page
create or replace function public.my_vacant_status()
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
  if public.my_is_solo() then
    return jsonb_build_object('mode', 'solo',
      'state', (select p.looking_state from public.profiles p where p.id = auth.uid()));
  end if;
  return jsonb_build_object('mode', 'none');
end;
$$;
revoke all on function public.my_vacant_status() from public, anon;
grant execute on function public.my_vacant_status() to authenticated;

-- 4. Browse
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
  v_solo boolean := public.my_is_solo();
  v_state text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if v_group is null and not v_solo then
    raise exception 'Join or start a group, and be its leader, to see vacant apartments.';
  end if;
  if v_group is not null then
    select g.state into v_state from public.search_groups g where g.id = v_group;
  else
    select p.looking_state into v_state from public.profiles p where p.id = v_me;
  end if;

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

-- 5. One apartment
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
  v_can_contact boolean := public.my_vacant_unlock() is not null or public.my_is_solo();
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
  if v_group is null and not v_contacted and not public.my_is_solo() then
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
    'solo', (public.my_vacant_unlock() is null and public.my_is_solo()),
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

-- 6. Contact an agent: a full group's leader (as before), or a seeker on their own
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
  if v_group is null and not public.my_is_solo() then
    raise exception 'Vacant apartments open when your group is complete.';
  end if;

  if v_group is not null then
    select * into g from public.search_groups where id = v_group for update;
    if not found or g.status <> 'full' then
      raise exception 'Vacant apartments open when your group is complete.';
    end if;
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

  if v_group is not null then
    if exists (select 1 from public.vacant_contacts c where c.apartment_id = p_id and c.group_id = v_group) then
      raise exception 'Your group has already contacted this agent about this apartment.';
    end if;
  else
    if exists (select 1 from public.vacant_contacts c
                where c.apartment_id = p_id and c.requested_by = v_me and c.group_id is null) then
      raise exception 'You have already contacted this agent about this apartment.';
    end if;
  end if;

  select connect_points, split_part(full_name, ' ', 1) into v_points, v_first
    from public.profiles where id = v_me for update;
  if coalesce(v_points, 0) < 1 then
    raise exception 'You have no Connect Points left.';
  end if;

  update public.profiles set connect_points = connect_points - 1 where id = v_me;
  insert into public.vacant_contacts (apartment_id, group_id, requested_by)
  values (p_id, v_group, v_me);

  if v_group is not null then
    perform public.group_notify(
      a.agent_id, 'vacant_contact',
      v_first || ', the leader of a ' || g.gender || ' group of ' || g.people_needed::text
        || ', asked about your apartment in ' || a.area
        || '. They have your WhatsApp number and will message you.',
      '/agent'
    );
  else
    perform public.group_notify(
      a.agent_id, 'vacant_contact',
      v_first || ', who is looking to rent on their own, asked about your apartment in ' || a.area
        || '. They have your WhatsApp number and will message you.',
      '/agent'
    );
  end if;
end;
$$;
revoke all on function public.contact_vacant(uuid) from public, anon;
grant execute on function public.contact_vacant(uuid) to authenticated;

-- 7. The agent's list of people who asked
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
  created_at timestamptz,
  replied_at timestamptz,
  refunded boolean,
  solo boolean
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
    coalesce(g.people_needed, 1)::int,   -- a group was complete when it asked, so this never drops to 0
    coalesce(g.gender::text, p.gender::text)::text,
    g.total_rent::numeric,
    g.state::text,
    g.area::text,
    g.apartment_type::text,
    split_part(p.full_name, ' ', 1)::text,
    p.avatar_url::text,
    c.created_at,
    c.replied_at,
    (c.refunded_at is not null),
    (c.group_id is null)
  from public.vacant_contacts c
  join public.vacant_apartments a on a.id = c.apartment_id
  left join public.search_groups g on g.id = c.group_id
  join public.profiles p on p.id = c.requested_by
  where a.agent_id = auth.uid()
    and not public.blocked_between(c.requested_by, auth.uid())
  order by c.created_at desc
  limit 100;
end;
$$;
revoke all on function public.agent_contacts() from public, anon;
grant execute on function public.agent_contacts() to authenticated;

-- 8. Taking a point back after 3 days without a reply (wording for the agent)
create or replace function public.claim_contact_refund(p_contact uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  c public.vacant_contacts%rowtype;
  a public.vacant_apartments%rowtype;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into c from public.vacant_contacts x where x.id = p_contact and x.requested_by = v_me for update;
  if not found then
    raise exception 'This contact could not be found.';
  end if;
  if c.refunded_at is not null then
    raise exception 'You already got your Connect Point back for this one.';
  end if;
  if c.replied_at is not null then
    raise exception 'The agent says they replied to your group. Please check your WhatsApp.';
  end if;
  if c.outcome is not null then
    raise exception 'This apartment was taken by your group.';
  end if;
  if c.created_at > now() - interval '3 days' then
    raise exception 'Please give the agent 3 days to reply first.';
  end if;
  -- A limit, so the point cannot be taken back again and again
  if (select count(*) from public.vacant_contacts x
       where x.requested_by = v_me and x.refunded_at > now() - interval '30 days') >= 2 then
    raise exception 'You can take back at most 2 Connect Points in 30 days for agents who did not reply. Please write to us if you need help.';
  end if;

  update public.vacant_contacts set refunded_at = now() where id = c.id;
  update public.profiles set connect_points = connect_points + 1 where id = v_me;

  select * into a from public.vacant_apartments x where x.id = c.apartment_id;
  perform public.group_notify(
    a.agent_id, 'vacant_refund',
    case when c.group_id is null
      then 'A seeker asked for their Connect Point back because they had no reply about your apartment in ' || a.area || '. Please reply to people who contact you, and tap "I replied".'
      else 'A group asked for its Connect Point back because it had no reply about your apartment in ' || a.area || '. Please reply to groups that contact you, and tap "I replied".'
    end,
    '/agent'
  );
end;
$$;

-- 9. Two-day nudge to the agent (wording)
create or replace function public.remind_silent_agents()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select c.id, a.agent_id, a.area, c.group_id
      from public.vacant_contacts c
      join public.vacant_apartments a on a.id = c.apartment_id
     where c.replied_at is null and c.refunded_at is null and c.outcome is null
       and c.reply_nudged_at is null
       and c.created_at < now() - interval '2 days'
       and c.created_at > now() - interval '3 days'
  loop
    update public.vacant_contacts set reply_nudged_at = now() where id = r.id;
    perform public.group_notify(
      r.agent_id, 'vacant_reply_nudge',
      case when r.group_id is null
        then 'A seeker contacted you about your apartment in ' || r.area || ' two days ago. Please reply to them on WhatsApp, then tap "I replied". After 3 days they can ask for their Connect Point back.'
        else 'A group contacted you about your apartment in ' || r.area || ' two days ago. Please reply to them on WhatsApp, then tap "I replied". After 3 days the group can ask for its Connect Point back.'
      end,
      '/agent'
    );
  end loop;
end;
$$;

-- 10. Reporting an agent
create or replace function public.report_agent(p_apartment uuid, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_agent uuid;
  v_text text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if p_reason is null or p_reason not in ('fake_listing', 'fraud', 'scam', 'harassment', 'other') then
    raise exception 'Please choose a reason.';
  end if;

  select a.agent_id into v_agent from public.vacant_apartments a where a.id = p_apartment;
  if v_agent is null or v_agent = v_me then
    raise exception 'Apartment not found.';
  end if;
  if public.my_vacant_unlock() is null and not public.my_is_solo()
     and not exists (select 1 from public.vacant_contacts c where c.apartment_id = p_apartment and c.requested_by = v_me) then
    raise exception 'Apartment not found.';
  end if;

  v_text := left(btrim('[Vacant ' || p_apartment::text || '] ' || btrim(coalesce(p_details, ''))), 1100);

  if exists (
    select 1 from public.reports r
    where r.reporter_id = v_me and r.reported_user_id = v_agent
      and r.status = 'open' and r.details like '[Vacant ' || p_apartment::text || ']%'
  ) then
    raise exception 'You already reported this apartment. Our team will review it.';
  end if;

  insert into public.reports (reporter_id, reported_user_id, listing_id, type, details)
  values (v_me, v_agent, null, p_reason, v_text);
end;
$$;

-- 11. A seeker on their own says "I rented this": the apartment is marked rented and the agent is told
create or replace function public.mark_rented_solo(p_contact uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  c public.vacant_contacts%rowtype;
  a public.vacant_apartments%rowtype;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into c from public.vacant_contacts x
   where x.id = p_contact and x.requested_by = v_me and x.group_id is null for update;
  if not found then
    raise exception 'This button is only for apartments you contacted on your own, not through a group.';
  end if;
  if c.outcome is not null then
    raise exception 'You already marked this apartment as rented.';
  end if;
  if c.refunded_at is not null then
    raise exception 'You took your Connect Point back for this apartment, so it cannot be marked as rented by you.';
  end if;
  -- A limit, so nobody can close many apartments
  if (select count(*) from public.vacant_contacts x
       where x.requested_by = v_me and x.group_id is null and x.outcome is not null
         and x.created_at > now() - interval '30 days') >= 3 then
    raise exception 'You have marked 3 apartments as rented in the last 30 days. Please write to us if you need help.';
  end if;

  update public.vacant_contacts set outcome = 'rented_to_group' where id = c.id;
  select * into a from public.vacant_apartments x where x.id = c.apartment_id for update;
  if a.status in ('published', 'paused') then
    update public.vacant_apartments set status = 'rented' where id = a.id;
  end if;
  perform public.group_notify(
    a.agent_id, 'vacant_rented_by_group',
    'Congratulations! A seeker you talked to took your apartment in ' || a.area || ', so we marked it as rented.',
    '/agent'
  );
end;
$$;
revoke all on function public.mark_rented_solo(uuid) from public, anon;
grant execute on function public.mark_rented_solo(uuid) to authenticated;

commit;
