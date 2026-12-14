-- Waits shortened from 7 days to 3 days, and two refund rules tightened (14 Dec 2026)
--
--   1. A connection request, a group request or a group invitation nobody answers now ends after 3 days
--      (reminder on day 2) and the point is returned. Before it was 7 days (reminder on day 5).
--      NOTE: anything already waiting for more than 3 days is returned at the next hourly run.
--   2. A person who joins a group no longer gets back the points they spent on THEIR OWN other waiting
--      requests (group requests and requests to apartment owners). A request somebody else sent to them is
--      still returned to the sender, because it was not the sender's choice.
--   3. Taking a point back from an agent who did not reply: at most 2 times in 30 days.
--
-- Run this once in the Supabase SQL editor. It is safe to run twice.

begin;

-- The connection-request clean-up is changed in place: its own text is read, 7 days becomes 3 days and
-- the day-5 reminder becomes day 2. If the text does not look as expected, nothing is changed.
do $$
declare
  v_def text;
  v_new text;
begin
  select pg_get_functiondef('public.expire_requests'::regproc) into v_def;
  if v_def is null then
    raise exception 'public.expire_requests was not found';
  end if;
  if v_def like '%interval ''3 days''%' and v_def not like '%interval ''7 days''%' then
    raise notice 'expire_requests already uses 3 days. Nothing to change.';
    return;
  end if;
  v_new := v_def;
  v_new := replace(v_new, 'interval ''5 days''', 'interval ''2 days''');
  v_new := replace(v_new, 'interval ''7 days''', 'interval ''3 days''');
  v_new := replace(v_new, 'in 7 days', 'in 3 days');
  v_new := replace(v_new, 'after 7 days', 'after 3 days');
  v_new := replace(v_new, 'about two days', 'about a day');
  if v_new = v_def or v_new like '%7 days%' or v_new not like '%interval ''3 days''%' then
    raise exception 'expire_requests has an unexpected shape. Nothing was changed. Please send the result of the first query in the P33 check file to Claude.';
  end if;
  execute v_new;
end;
$$;

-- Group join requests: 2-day reminder, 3-day end
create or replace function public.expire_group_requests()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select q.id as request_id, g.owner_id, g.id as group_id
      from public.group_requests q
      join public.search_groups g on g.id = q.group_id
     where q.status = 'pending'
       and q.reminded_at is null
       and q.created_at < now() - interval '2 days'
       and q.created_at >= now() - interval '3 days'
  loop
    perform public.group_notify(
      r.owner_id, 'group_request_reminder',
      'Someone is still waiting for your answer. Their request ends in about a day.',
      '/groups/' || r.group_id::text
    );
    update public.group_requests set reminded_at = now() where id = r.request_id;
  end loop;

  for r in
    select q.id as request_id, q.seeker_id
      from public.group_requests q
     where q.status = 'pending'
       and q.created_at < now() - interval '3 days'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.seeker_id;
    delete from public.group_requests where id = r.request_id;
    perform public.group_notify(
      r.seeker_id, 'refund',
      'Your request to join a group was not answered in 3 days, so your Connect Point was returned.',
      '/groups'
    );
  end loop;
end;
$$;

-- Group invitations: 2-day reminder, 3-day end
create or replace function public.expire_group_invites()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select i.id, i.invitee_id from public.group_invites i
     where i.status = 'pending' and i.reminded_at is null
       and i.created_at < now() - interval '2 days' and i.created_at >= now() - interval '3 days'
  loop
    perform public.group_notify(
      r.invitee_id, 'group_invite_reminder',
      'A group is still waiting for your answer. Their invitation ends in about a day.',
      '/groups'
    );
    update public.group_invites set reminded_at = now() where id = r.id;
  end loop;

  for r in
    select i.id, i.invited_by, split_part(p.full_name, ' ', 1) as invitee_name
      from public.group_invites i
      join public.profiles p on p.id = i.invitee_id
     where i.status = 'pending' and i.created_at < now() - interval '3 days'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.invited_by;
    delete from public.group_invites where id = r.id;
    perform public.group_notify(
      r.invited_by, 'refund',
      'Your invitation to ' || coalesce(nullif(r.invitee_name, ''), 'someone') ||
        ' was not answered in 3 days, so your Connect Point was returned.',
      '/groups'
    );
  end loop;
end;
$$;

-- A joiner's own other waiting requests are no longer refunded
create or replace function public.respond_join(p_request uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  r public.group_requests%rowtype;
  g public.search_groups%rowtype;
  v_owner_name text;
  v_count int;
  c record;
  m record;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select q.* into r from public.group_requests q where q.id = p_request;
  if not found then
    raise exception 'This request could not be found.';
  end if;

  select * into g from public.search_groups s where s.id = r.group_id for update;
  if not found or g.owner_id <> v_me then
    raise exception 'This request could not be found.';
  end if;
  if g.status in ('housed', 'closed') or g.admin_hidden then
    raise exception 'This group is closed.';
  end if;

  select q.* into r from public.group_requests q where q.id = p_request for update;
  if not found or r.status <> 'pending' then
    raise exception 'This request has already been answered.';
  end if;

  select split_part(p.full_name, ' ', 1) into v_owner_name from public.profiles p where p.id = v_me;

  if not p_accept then
    update public.group_requests set status = 'rejected', responded_at = now() where id = r.id;
    perform public.group_notify(
      r.seeker_id, 'group_request_declined',
      coalesce(nullif(v_owner_name, ''), 'The group owner') || ' declined your request to join their group.',
      '/groups'
    );
    return;
  end if;

  select count(*)::int into v_count from public.group_members gm where gm.group_id = g.id;
  if v_count >= g.people_needed then
    raise exception 'Your group is already full. Raise the group size first if you want one more person.';
  end if;

  -- The person joined another group in the meantime: give the point back and clear the request
  if exists (select 1 from public.group_members gm where gm.user_id = r.seeker_id) then
    update public.profiles set connect_points = connect_points + 1 where id = r.seeker_id;
    delete from public.group_requests where id = r.id;
    perform public.group_notify(
      r.seeker_id, 'refund',
      'A group you asked to join was filled by someone else, so your Connect Point was returned.',
      '/groups'
    );
    return;
  end if;

  insert into public.group_members (group_id, user_id, role) values (g.id, r.seeker_id, 'member');
  update public.group_requests set status = 'accepted', responded_at = now() where id = r.id;
  update public.search_groups set last_refreshed_at = now() where id = g.id;

  -- One commitment at a time: clear the new member's other waiting group requests.
  -- They chose to join this group, so those points are NOT returned.
  for c in
    select q.id from public.group_requests q
     where q.seeker_id = r.seeker_id and q.status = 'pending' and q.id <> r.id
  loop
    delete from public.group_requests where id = c.id;
    perform public.group_notify(
      r.seeker_id, 'request_cancelled',
      'You joined a group, so your other waiting group request was cancelled. Connect Points spent on it are not returned.',
      '/groups'
    );
  end loop;

  -- ... and their waiting requests with apartment owners, in either direction.
  -- A request they sent is not refunded (their choice). A request someone else sent to them is refunded.
  for c in
    select cn.id, cn.requester_id from public.connections cn
     where cn.status = 'pending'
       and (cn.requester_id = r.seeker_id or cn.receiver_id = r.seeker_id)
  loop
    delete from public.connections where id = c.id;
    if c.requester_id = r.seeker_id then
      perform public.group_notify(
        c.requester_id, 'request_cancelled',
        'You joined a group, so your waiting request to an apartment owner was cancelled. Connect Points spent on it are not returned.',
        '/requests'
      );
    else
      update public.profiles set connect_points = connect_points + 1 where id = c.requester_id;
      perform public.group_notify(
        c.requester_id, 'refund',
        'A waiting connection request was cancelled because that person joined a group, so your Connect Point was returned.',
        '/requests'
      );
    end if;
  end loop;

  perform public.group_notify(
    r.seeker_id, 'group_request_accepted',
    coalesce(nullif(v_owner_name, ''), 'The group owner') || ' accepted you into their group. The WhatsApp link is on the group page.',
    '/groups/' || g.id::text
  );

  perform public.refresh_group_status(g.id);

  -- Group complete: tell everyone in it
  if v_count + 1 >= g.people_needed then
    for m in select gm.user_id from public.group_members gm where gm.group_id = g.id loop
      perform public.group_notify(
        m.user_id, 'group_full',
        'Your group is now complete.',
        '/groups/' || g.id::text
      );
    end loop;
  end if;
end;
$$;

create or replace function public.respond_group_invite(p_invite uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  i public.group_invites%rowtype;
  g public.search_groups%rowtype;
  v_name text;
  v_count int;
  v_type text;
  v_photo text;
  v_owner_ok boolean;
  c record;
  m record;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select * into i from public.group_invites x where x.id = p_invite and x.invitee_id = v_me;
  if not found then
    raise exception 'This invitation could not be found.';
  end if;

  -- Lock the group first (same order as everywhere else), then the invitation
  select * into g from public.search_groups s where s.id = i.group_id for update;
  if not found then
    raise exception 'This invitation could not be found.';
  end if;
  select * into i from public.group_invites x where x.id = p_invite for update;
  if not found or i.status <> 'pending' then
    raise exception 'This invitation has already been answered.';
  end if;

  select split_part(p.full_name, ' ', 1), p.user_type, p.photo_status
    into v_name, v_type, v_photo
    from public.profiles p where p.id = v_me and not p.is_suspended for update;
  if not found then
    raise exception 'Your account is not available.';
  end if;

  if not p_accept then
    update public.group_invites set status = 'declined', responded_at = now() where id = i.id;
    perform public.group_notify(
      g.owner_id, 'group_invite_declined',
      coalesce(nullif(v_name, ''), 'Someone') || ' declined your invitation to join your group.',
      '/groups/' || g.id::text
    );
    return;
  end if;

  if v_type is distinct from 'seeker' then
    raise exception 'Only people looking for an apartment can join a group.';
  end if;
  if v_photo is distinct from 'approved' then
    raise exception 'Your profile photo must be approved before you can join a group.';
  end if;
  if exists (select 1 from public.group_members gm where gm.user_id = v_me) then
    raise exception 'You are already in a group.';
  end if;
  select (not o.is_suspended and not coalesce(o.is_paused, false)) into v_owner_ok
    from public.profiles o where o.id = g.owner_id;
  if g.status <> 'open' or g.admin_hidden or coalesce(v_owner_ok, false) = false
     or public.blocked_between(v_me, g.owner_id) then
    raise exception 'This invitation is no longer available.';
  end if;
  select count(*)::int into v_count from public.group_members gm where gm.group_id = g.id;
  if v_count >= g.people_needed then
    raise exception 'This group is already full.';
  end if;

  -- Mark it accepted first, so the clean-up that runs when someone joins leaves this invitation alone
  update public.group_invites set status = 'accepted', responded_at = now() where id = i.id;
  insert into public.group_members (group_id, user_id, role) values (g.id, v_me, 'member');
  update public.search_groups set last_refreshed_at = now() where id = g.id;

  -- One commitment at a time: clear this person's other waiting group requests.
  -- They chose to join this group, so those points are NOT returned.
  for c in
    select q.id from public.group_requests q where q.seeker_id = v_me and q.status = 'pending'
  loop
    delete from public.group_requests where id = c.id;
    perform public.group_notify(
      v_me, 'request_cancelled',
      'You joined a group, so your other waiting group request was cancelled. Connect Points spent on it are not returned.',
      '/groups'
    );
  end loop;

  -- ... and their waiting requests with apartment owners, in either direction.
  -- A request they sent is not refunded (their choice). A request someone else sent to them is refunded.
  for c in
    select cn.id, cn.requester_id from public.connections cn
     where cn.status = 'pending' and (cn.requester_id = v_me or cn.receiver_id = v_me)
  loop
    delete from public.connections where id = c.id;
    if c.requester_id = v_me then
      perform public.group_notify(
        c.requester_id, 'request_cancelled',
        'You joined a group, so your waiting request to an apartment owner was cancelled. Connect Points spent on it are not returned.',
        '/requests'
      );
    else
      update public.profiles set connect_points = connect_points + 1 where id = c.requester_id;
      perform public.group_notify(
        c.requester_id, 'refund',
        'A waiting connection request was cancelled because that person joined a group, so your Connect Point was returned.',
        '/requests'
      );
    end if;
  end loop;

  perform public.group_notify(
    g.owner_id, 'group_invite_accepted',
    coalesce(nullif(v_name, ''), 'Someone') || ' accepted your invitation and joined your group.',
    '/groups/' || g.id::text
  );
  perform public.refresh_group_status(g.id);

  if v_count + 1 >= g.people_needed then
    for m in select gm.user_id from public.group_members gm where gm.group_id = g.id loop
      perform public.group_notify(m.user_id, 'group_full', 'Your group is now complete.', '/groups/' || g.id::text);
    end loop;
  end if;
end;
$$;

-- Agent no-reply refund: at most 2 in 30 days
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
    'A group asked for its Connect Point back because it had no reply about your apartment in ' || a.area || '. Please reply to groups that contact you, and tap "I replied".',
    '/agent'
  );
end;
$$;

commit;
