-- Looking Together: four gaps (9 Dec 2026)
-- 1. Leadership handover: a leader can make another member the leader, and then leave.
-- 2. Housed follow-up: when a group is marked housed, the leader can say which agent's apartment they took.
--    That apartment is marked rented, the agent is told, and admins can see who delivers.
-- 3. A silent agent: an agent taps "I replied" on a group's contact. After 3 days with no reply the leader
--    can take the Connect Point back. The agent gets a reminder on day 2.
-- 4. Leaving and rejoining: someone who leaves the same group twice cannot ask to join it again.
-- Safe to run more than once. Nothing is deleted from your data by running this file.

alter table public.group_departures add column if not exists times_left int not null default 1;

alter table public.vacant_contacts
  add column if not exists outcome text check (outcome in ('rented_to_group')),
  add column if not exists replied_at timestamptz,
  add column if not exists reply_nudged_at timestamptz,
  add column if not exists refunded_at timestamptz;

-- ---------------------------------------------------------------------------
-- 4. Leaving twice is final
-- ---------------------------------------------------------------------------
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
    raise exception 'You started this group. Make another member the leader first, and then you can leave. Or close the group.';
  end if;

  select split_part(p.full_name, ' ', 1) into v_name from public.profiles p where p.id = v_me;

  delete from public.group_members where group_id = g.id and user_id = v_me;
  delete from public.group_requests where group_id = g.id and seeker_id = v_me;

  -- Leaving is their own choice: they can ask to join again, but this leader cannot invite them
  insert into public.group_departures (group_id, user_id, kind) values (g.id, v_me, 'left')
  on conflict (group_id, user_id) do update
    set kind = 'left', at = now(), times_left = public.group_departures.times_left + 1;

  perform public.group_notify(
    g.owner_id, 'group_member_left',
    coalesce(nullif(v_name, ''), 'Someone') || ' left your group. A place is free again.',
    '/groups/' || g.id::text
  );
end;
$$;

create or replace function public.request_join(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_gender text;
  v_type text;
  v_photo text;
  v_points int;
  v_name text;
  v_pending int;
  v_owner_ok boolean;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  -- Lock the group first, then the person (the same order is used when an owner answers)
  select * into g from public.search_groups s where s.id = p_group for update;
  if not found or g.status <> 'open' or g.admin_hidden then
    raise exception 'This group is not available.';
  end if;

  select p.gender, p.user_type, p.photo_status, p.connect_points, split_part(p.full_name, ' ', 1)
    into v_gender, v_type, v_photo, v_points, v_name
    from public.profiles p
   where p.id = v_me and not p.is_suspended
   for update;

  if v_type is distinct from 'seeker' then
    raise exception 'Only people looking for an apartment can join a group.';
  end if;
  if v_photo is distinct from 'approved' then
    raise exception 'Your profile photo must be approved before you can join a group.';
  end if;
  if v_gender is distinct from g.gender then
    raise exception 'This group is not available.';
  end if;
  if exists (select 1 from public.group_members m where m.user_id = v_me) then
    raise exception 'You are already in a group.';
  end if;

  select (not o.is_suspended and not o.is_paused) into v_owner_ok
    from public.profiles o where o.id = g.owner_id;
  if coalesce(v_owner_ok, false) = false then
    raise exception 'This group is not available.';
  end if;
  if public.blocked_between(v_me, g.owner_id) then
    raise exception 'You cannot join this group.';
  end if;
  if exists (select 1 from public.group_requests q where q.group_id = g.id and q.seeker_id = v_me) then
    raise exception 'You already have a request for this group.';
  end if;

  if exists (select 1 from public.group_departures d
              where d.group_id = g.id and d.user_id = v_me and d.kind = 'left' and d.times_left >= 2) then
    raise exception 'You have left this group twice, so you cannot ask to join it again.';
  end if;

  select count(*)::int into v_pending
    from public.group_requests q where q.seeker_id = v_me and q.status = 'pending';
  if v_pending >= 5 then
    raise exception 'You can have up to five waiting group requests at a time.';
  end if;
  if v_points < 1 then
    raise exception 'You have no Connect Points left.';
  end if;

  update public.profiles set connect_points = connect_points - 1 where id = v_me;
  insert into public.group_requests (group_id, seeker_id) values (g.id, v_me);

  perform public.group_notify(
    g.owner_id, 'group_request_received',
    coalesce(nullif(v_name, ''), 'Someone') || ' asked to join your group.',
    '/groups/' || g.id::text
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Leadership handover
-- ---------------------------------------------------------------------------
drop function if exists public.transfer_group_leadership(uuid, uuid);
create function public.transfer_group_leadership(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_old text;
  r record;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into g from public.search_groups s where s.id = p_group for update;
  if not found or g.owner_id <> v_me then
    raise exception 'This group could not be found.';
  end if;
  if g.status in ('housed', 'closed') then
    raise exception 'This group is closed.';
  end if;
  if p_user is null or p_user = v_me
     or not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = p_user and m.role = 'member') then
    raise exception 'Choose a member of your group.';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user and (p.is_suspended or coalesce(p.is_paused, false))) then
    raise exception 'That person cannot lead the group right now.';
  end if;

  -- Invitations the old leader paid for are withdrawn and the points come back to them
  for r in select i.id, i.invited_by from public.group_invites i where i.group_id = g.id and i.status = 'pending' loop
    update public.profiles set connect_points = connect_points + 1 where id = r.invited_by;
    delete from public.group_invites where id = r.id;
  end loop;

  update public.group_members set role = 'member' where group_id = g.id and user_id = v_me;
  update public.group_members set role = 'owner' where group_id = g.id and user_id = p_user;
  update public.search_groups set owner_id = p_user, last_refreshed_at = now() where id = g.id;
  -- The agents the group contacted now belong to the new leader
  update public.vacant_contacts set requested_by = p_user where group_id = g.id and refunded_at is null;

  select split_part(p.full_name, ' ', 1) into v_old from public.profiles p where p.id = v_me;
  perform public.group_notify(
    p_user, 'group_leader_changed',
    coalesce(nullif(v_old, ''), 'Your group leader') || ' made you the leader of your group. You can now answer requests, invite people and manage the group.',
    '/groups/' || g.id::text
  );
end;
$$;
revoke all on function public.transfer_group_leadership(uuid, uuid) from public, anon;
grant execute on function public.transfer_group_leadership(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Housed follow-up
-- ---------------------------------------------------------------------------
drop function if exists public.group_contacted_apartments(uuid);
create function public.group_contacted_apartments(p_group uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not exists (select 1 from public.search_groups s where s.id = p_group and s.owner_id = auth.uid()) then
    raise exception 'This group could not be found.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'apartment_id', a.id, 'area', a.area, 'state', a.state, 'apartment_type', a.apartment_type,
           'yearly_rent', a.yearly_rent, 'agent_name', split_part(p.full_name, ' ', 1), 'status', a.status
         ) order by c.created_at desc), '[]'::jsonb) into v
    from public.vacant_contacts c
    join public.vacant_apartments a on a.id = c.apartment_id
    join public.profiles p on p.id = a.agent_id
   where c.group_id = p_group;
  return v;
end;
$$;
revoke all on function public.group_contacted_apartments(uuid) from public, anon;
grant execute on function public.group_contacted_apartments(uuid) to authenticated;

drop function if exists public.close_group_housed(uuid, uuid);
create function public.close_group_housed(p_group uuid, p_apartment uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_contact uuid;
  a public.vacant_apartments%rowtype;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into g from public.search_groups s where s.id = p_group;
  if not found or g.owner_id <> v_me then
    raise exception 'This group could not be found.';
  end if;
  if g.status in ('housed', 'closed') then
    raise exception 'This group is already closed.';
  end if;
  if p_apartment is not null then
    select c.id into v_contact from public.vacant_contacts c where c.apartment_id = p_apartment and c.group_id = g.id;
    if not found then
      raise exception 'Choose one of the apartments your group contacted.';
    end if;
  end if;

  perform public.end_group(g.id, 'housed', false);

  if v_contact is not null then
    update public.vacant_contacts set outcome = 'rented_to_group' where id = v_contact;
    select * into a from public.vacant_apartments x where x.id = p_apartment for update;
    if a.status in ('published', 'paused') then
      update public.vacant_apartments set status = 'rented' where id = a.id;
    end if;
    perform public.group_notify(
      a.agent_id, 'vacant_rented_by_group',
      'Congratulations! A group you talked to took your apartment in ' || a.area || ', so we marked it as rented.',
      '/agent'
    );
  end if;
end;
$$;
revoke all on function public.close_group_housed(uuid, uuid) from public, anon;
grant execute on function public.close_group_housed(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. A silent agent
-- ---------------------------------------------------------------------------
drop function if exists public.mark_contact_replied(uuid);
create function public.mark_contact_replied(p_contact uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.agent_check(false);
  update public.vacant_contacts c set replied_at = coalesce(c.replied_at, now())
   where c.id = p_contact
     and exists (select 1 from public.vacant_apartments a where a.id = c.apartment_id and a.agent_id = auth.uid());
  if not found then
    raise exception 'This group could not be found.';
  end if;
end;
$$;
revoke all on function public.mark_contact_replied(uuid) from public, anon;
grant execute on function public.mark_contact_replied(uuid) to authenticated;

drop function if exists public.claim_contact_refund(uuid);
create function public.claim_contact_refund(p_contact uuid)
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

  update public.vacant_contacts set refunded_at = now() where id = c.id;
  update public.profiles set connect_points = connect_points + 1 where id = v_me;

  select * into a from public.vacant_apartments x where x.id = c.apartment_id;
  perform public.group_notify(
    a.agent_id, 'vacant_refund',
    'A group asked for its Connect Point back because it had no reply about your apartment in ' || a.area || '. Please reply to groups that contact you, and tap "I replied".',
    '/agent'
  );
end;
$$;
revoke all on function public.claim_contact_refund(uuid) from public, anon;
grant execute on function public.claim_contact_refund(uuid) to authenticated;

-- Day 2: a gentle reminder to the agent, once per contact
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
    select c.id, a.agent_id, a.area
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
      'A group contacted you about your apartment in ' || r.area || ' two days ago. Please reply to them on WhatsApp, then tap "I replied". After 3 days the group can ask for its Connect Point back.',
      '/agent'
    );
  end loop;
end;
$$;
revoke all on function public.remind_silent_agents() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('remind-silent-agents', '15 8 * * *', 'select public.remind_silent_agents()');
exception when others then
  raise notice 'The automatic reminder job could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;

-- What the leader and the agent see
drop function if exists public.my_vacant_contacts();
create function public.my_vacant_contacts()
returns table (
  contact_id uuid,
  apartment_id uuid,
  area text,
  state text,
  apartment_type text,
  yearly_rent numeric,
  whatsapp text,
  agent_name text,
  agent_photo text,
  agent_id_verified boolean,
  contacted_at timestamptz,
  replied_at timestamptz,
  refunded boolean,
  outcome text,
  can_claim boolean,
  days_left int
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, a.id, a.area::text, a.state::text, a.apartment_type::text, a.yearly_rent::numeric,
         (case when not p.is_suspended then a.whatsapp end)::text,
         split_part(p.full_name, ' ', 1)::text, p.avatar_url::text, p.id_verified, c.created_at,
         c.replied_at, (c.refunded_at is not null), c.outcome::text,
         (c.replied_at is null and c.refunded_at is null and c.outcome is null
            and c.created_at <= now() - interval '3 days'),
         greatest(0, ceil(extract(epoch from (c.created_at + interval '3 days' - now())) / 86400))::int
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
  created_at timestamptz,
  replied_at timestamptz,
  refunded boolean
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
    c.created_at,
    c.replied_at,
    (c.refunded_at is not null)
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

-- Admin: the find-a-person page also shows how an agent does with groups
drop function if exists public.admin_person(uuid);
create function public.admin_person(p_id uuid)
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
  select jsonb_build_object(
    'id', p.id,
    'name', p.full_name,
    'email', u.email,
    'user_type', p.user_type,
    'photo', p.avatar_url,
    'points', p.connect_points,
    'is_admin', coalesce(p.is_admin, false),
    'is_suspended', coalesce(p.is_suspended, false),
    'suspended_reason', p.suspended_reason,
    'is_paused', coalesce(p.is_paused, false),
    'id_verified', coalesce(p.id_verified, false),
    'id_check_status', (select i.status from public.id_verifications i where i.user_id = p.id
                         order by i.created_at desc limit 1),
    'joined_at', p.created_at,
    'listings', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', l.id, 'area', l.area, 'status', l.status, 'created_at', l.created_at,
                  'apartment_verified', coalesce(l.apartment_verified, false)) order by l.created_at desc)
                from public.listings l where l.owner_id = p.id), '[]'::jsonb),
    'apartments', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', a.id, 'area', a.area, 'status', a.status, 'created_at', a.created_at) order by a.created_at desc)
                from public.vacant_apartments a where a.agent_id = p.id and a.status <> 'draft'), '[]'::jsonb),
    'reports_against', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', r.id, 'type', r.type, 'details', r.details, 'status', r.status, 'created_at', r.created_at)
                  order by r.created_at desc)
                from public.reports r where r.reported_user_id = p.id), '[]'::jsonb),
    'reports_made', (select count(*) from public.reports r where r.reporter_id = p.id),
    'group_contacts', (select count(*) from public.vacant_contacts c
                         join public.vacant_apartments a on a.id = c.apartment_id where a.agent_id = p.id),
    'group_took_it', (select count(*) from public.vacant_contacts c
                         join public.vacant_apartments a on a.id = c.apartment_id
                        where a.agent_id = p.id and c.outcome = 'rented_to_group'),
    'group_refunds', (select count(*) from public.vacant_contacts c
                         join public.vacant_apartments a on a.id = c.apartment_id
                        where a.agent_id = p.id and c.refunded_at is not null),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', pay.id, 'points', pay.points, 'amount_kobo', pay.amount_kobo, 'status', pay.status,
                  'created_at', pay.created_at, 'credited_by_hand', pay.credited_by is not null)
                  order by pay.created_at desc)
                from public.payments pay where pay.user_id = p.id), '[]'::jsonb)
  ) into v
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.id = p_id;
  return v;
end;
$$;
revoke all on function public.admin_person(uuid) from public, anon;
grant execute on function public.admin_person(uuid) to authenticated;
