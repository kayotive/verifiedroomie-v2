-- Looking together: clearer leader rules (10 Dec 2026)
-- 1. A leader cannot close a group that other people have joined (they hand over and leave, or tap
--    "We found a place"). A leader who is alone can close it, or leave, which closes it.
-- 2. If a leader is away for 14 days (or is suspended), leadership passes by itself to the member who has
--    been in the group longest and was active this week. Everyone is told. Runs daily at 08:30 Lagos time.
-- 3. The "found a place" notice says the leader reported it and how to tell us if it is wrong.
-- Safe to run more than once.

create or replace function public.close_group(p_group uuid, p_status text)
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
  if p_status not in ('housed', 'closed') then
    raise exception 'Please choose a valid option.';
  end if;

  select * into g from public.search_groups s where s.id = p_group;
  if not found or g.owner_id <> v_me then
    raise exception 'This group could not be found.';
  end if;
  if g.status in ('housed', 'closed') then
    raise exception 'This group is already closed.';
  end if;
  -- A leader cannot end a group that other people have joined
  if p_status = 'closed'
     and (select count(*) from public.group_members m where m.group_id = g.id) > 1 then
    raise exception 'Other people are in your group, so you cannot close it. Make another member the leader and leave, or tap We found a place if you are all housed.';
  end if;

  perform public.end_group(g.id, p_status, false);
end;
$$;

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
    if (select count(*) from public.group_members m where m.group_id = g.id) = 1 then
      -- Nobody else is in the group: leaving simply closes it
      perform public.end_group(g.id, 'closed', false);
      return;
    end if;
    raise exception 'You lead this group. Make another member the leader first, and then you can leave.';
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

create or replace function public.end_group(p_group uuid, p_status text, p_by_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.search_groups%rowtype;
  r record;
begin
  select * into g from public.search_groups where id = p_group for update;
  if not found then
    return;
  end if;

  update public.search_groups
     set status = p_status, closed_by_admin = p_by_admin, last_refreshed_at = now()
   where id = p_group;

  for r in
    select q.seeker_id from public.group_requests q
     where q.group_id = p_group and q.status = 'pending'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.seeker_id;
    perform public.group_notify(
      r.seeker_id, 'refund',
      'A group you asked to join has closed, so your Connect Point was returned.',
      '/groups'
    );
  end loop;
  delete from public.group_requests where group_id = p_group and status = 'pending';

  -- Keep a record of who was in the group
  insert into public.group_history (group_id, user_id, role, joined_at)
  select m.group_id, m.user_id, m.role, m.joined_at
    from public.group_members m
   where m.group_id = p_group
  on conflict (group_id, user_id) do nothing;

  for r in
    select m.user_id, m.role from public.group_members m
     where m.group_id = p_group
  loop
    if p_status = 'housed' then
      perform public.group_notify(
        r.user_id, 'group_housed',
        'Congratulations! Your group leader says your group has found a place. You can still see your housemates and your WhatsApp chat on your past group card for 7 days. If this is not right, please contact us.',
        '/groups'
      );
    elsif r.role <> 'owner' then
      perform public.group_notify(
        r.user_id, 'group_closed',
        case when p_by_admin
          then 'Your group has closed. You can join or start another group.'
          else 'Your group has closed. You can see it on your past group card for 7 days, and you can join or start another group.'
        end,
        '/groups'
      );
    end if;
  end loop;
  delete from public.group_members where group_id = p_group;
end;
$$;
revoke all on function public.end_group(uuid, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pass leadership on by itself when the leader has gone quiet
-- ---------------------------------------------------------------------------
create or replace function public.pass_idle_leaders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  g record;
  v_new uuid;
  v_new_name text;
  v_old_name text;
  r record;
  v_count int := 0;
begin
  for g in
    select s.id, s.owner_id
      from public.search_groups s
      join public.profiles o on o.id = s.owner_id
     where s.status in ('open', 'full', 'paused')
       and (o.is_suspended or coalesce(o.last_active_at, o.created_at) < now() - interval '14 days')
       and (select count(*) from public.group_members m where m.group_id = s.id) > 1
  loop
    select m.user_id into v_new
      from public.group_members m
      join public.profiles p on p.id = m.user_id
     where m.group_id = g.id and m.role = 'member'
       and not p.is_suspended and not coalesce(p.is_paused, false)
       and coalesce(p.last_active_at, p.created_at) > now() - interval '7 days'
     order by m.joined_at asc
     limit 1;
    if v_new is null then
      continue;
    end if;

    -- Invitations the old leader paid for are withdrawn and the points go back to them
    for r in select i.id, i.invited_by from public.group_invites i where i.group_id = g.id and i.status = 'pending' loop
      update public.profiles set connect_points = connect_points + 1 where id = r.invited_by;
      delete from public.group_invites where id = r.id;
    end loop;

    update public.group_members set role = 'member' where group_id = g.id and user_id = g.owner_id;
    update public.group_members set role = 'owner' where group_id = g.id and user_id = v_new;
    update public.search_groups set owner_id = v_new, last_refreshed_at = now() where id = g.id;
    update public.vacant_contacts set requested_by = v_new where group_id = g.id and refunded_at is null;

    select split_part(p.full_name, ' ', 1) into v_new_name from public.profiles p where p.id = v_new;
    select split_part(p.full_name, ' ', 1) into v_old_name from public.profiles p where p.id = g.owner_id;

    perform public.group_notify(
      v_new, 'group_leader_changed',
      'Your group leader has been away for a while, so you are now the leader. You can answer requests, invite people and manage the group.',
      '/groups/' || g.id::text
    );
    perform public.group_notify(
      g.owner_id, 'group_leader_changed',
      'You were away for 14 days, so we passed the leadership of your group to ' || coalesce(nullif(v_new_name, ''), 'another member') || '. You are still in the group.',
      '/groups/' || g.id::text
    );
    for r in
      select m.user_id from public.group_members m
       where m.group_id = g.id and m.user_id not in (v_new, g.owner_id)
    loop
      perform public.group_notify(
        r.user_id, 'group_leader_changed',
        coalesce(nullif(v_old_name, ''), 'The leader') || ' has been away for a while, so ' || coalesce(nullif(v_new_name, ''), 'another member') || ' is now the leader of your group.',
        '/groups/' || g.id::text
      );
    end loop;
    v_count := v_count + 1;
    v_new := null;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.pass_idle_leaders() from public, anon, authenticated;

-- Every morning at 07:30 UTC (08:30 in Lagos)
do $$
begin
  perform cron.unschedule('pass-idle-leaders');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('pass-idle-leaders', '30 7 * * *', 'select public.pass_idle_leaders()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- The health checker now also watches the new job
-- ---------------------------------------------------------------------------
create or replace function public.health_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected text[] := array['expire-requests', 'notify-email-retry', 'expire-group-requests', 'expire-group-invites',
                           'auto-pause-groups', 'remind-full-groups', 'remind-stale-vacant', 'remind-overdue-proofs',
                           'remind-silent-agents', 'daily-health-email', 'pass-idle-leaders'];
  v_jobs jsonb;
  v_unsent int;
  v_stuck int;
begin
  select coalesce(jsonb_agg(x.j order by (x.j ->> 'state') = 'ok', x.j ->> 'name'), '[]'::jsonb) into v_jobs
  from (
    select jsonb_build_object(
      'name', e.name,
      'schedule', cj.schedule,
      'last_run_at', lr.start_time,
      'last_status', lr.status,
      'last_message', left(coalesce(lr.return_message, ''), 200),
      'last_success_at', ls.start_time,
      'runs_7d', coalesce(st.runs, 0),
      'failed_7d', coalesce(st.failed, 0),
      'state', case
        when cj.jobid is null then 'missing'
        when not cj.active then 'off'
        when lr.status is not null and lr.status <> 'succeeded' then 'failed'
        when lr.start_time is null then 'new'
        when cj.schedule ~ '^\*/[0-9]+ ' and lr.start_time < now() - interval '30 minutes' then 'late'
        when cj.schedule ~ '^[0-9]+ \* \* \* \*$' and lr.start_time < now() - interval '3 hours' then 'late'
        when cj.schedule ~ '^[0-9]+ [0-9]+ \* \* \*$' and lr.start_time < now() - interval '26 hours' then 'late'
        else 'ok' end
    ) as j
    from unnest(expected) as e(name)
    left join cron.job cj on cj.jobname = e.name
    left join lateral (
      select d.start_time, d.status, d.return_message from cron.job_run_details d
       where d.jobid = cj.jobid order by d.start_time desc limit 1
    ) lr on true
    left join lateral (
      select d.start_time from cron.job_run_details d
       where d.jobid = cj.jobid and d.status = 'succeeded' order by d.start_time desc limit 1
    ) ls on true
    left join lateral (
      select count(*) as runs, count(*) filter (where d.status <> 'succeeded') as failed
        from cron.job_run_details d
       where d.jobid = cj.jobid and d.start_time > now() - interval '7 days'
    ) st on true
  ) x;

  select count(*) into v_unsent from public.notifications
   where emailed_at is null and created_at < now() - interval '15 minutes' and created_at > now() - interval '2 days';
  select count(*) into v_stuck from public.payments
   where status <> 'paid' and created_at < now() - interval '15 minutes' and created_at > now() - interval '7 days';

  return jsonb_build_object('checked_at', now(), 'jobs', v_jobs, 'emails_unsent', v_unsent, 'payments_stuck', v_stuck);
end;
$$;
revoke all on function public.health_snapshot() from public, anon, authenticated;
