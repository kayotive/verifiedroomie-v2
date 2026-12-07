-- Looking Together, Phase 3: group leaders invite seekers.
--  * A seeker can switch on "Open to being invited" (off by default). Only then do leaders see them.
--  * The leader of an OPEN group sees seekers who are open to invites, of the same gender, looking in the
--    same city or town, with an approved photo, and not already in a group. Inviting costs the leader 1 Connect Point.
--  * The invited seeker accepts (joins the group, free) or declines. A decline is not refunded.
--  * Refunds to the leader: the invitation is not answered in 7 days; the group is closed, housed or deleted;
--    the group fills up; the invited person joins another group or deletes their account.
--    The leader cancelling their own invitation is not refunded (same as cancelling a request).
--  * Joining any group clears the person's other waiting invitations and switches the setting off.
-- Safe to run more than once. Nothing is nobody-readable: the new table is only reachable through the functions.

alter table public.profiles add column if not exists open_to_invites boolean not null default false;

create table if not exists public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.search_groups(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  reminded_at timestamptz,
  unique (group_id, invitee_id)
);
create index if not exists group_invites_group_idx on public.group_invites (group_id, status);
create index if not exists group_invites_invitee_idx on public.group_invites (invitee_id, status);

alter table public.group_invites enable row level security;
revoke all on public.group_invites from anon, authenticated;

-- ---------------------------------------------------------------------------
-- The seeker's switch
-- ---------------------------------------------------------------------------
drop function if exists public.set_open_to_invites(boolean);
create function public.set_open_to_invites(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_type text;
  v_photo text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select p.user_type, p.photo_status into v_type, v_photo
    from public.profiles p where p.id = v_me and not p.is_suspended;
  if v_type is distinct from 'seeker' then
    raise exception 'Only people looking for an apartment can be invited to a group.';
  end if;
  if p_on then
    if v_photo is distinct from 'approved' then
      raise exception 'Your profile photo must be approved before groups can invite you.';
    end if;
    if exists (select 1 from public.group_members m where m.user_id = v_me) then
      raise exception 'You are already in a group.';
    end if;
  end if;
  update public.profiles set open_to_invites = coalesce(p_on, false) where id = v_me;
  return coalesce(p_on, false);
end;
$$;
revoke all on function public.set_open_to_invites(boolean) from public, anon;
grant execute on function public.set_open_to_invites(boolean) to authenticated;

drop function if exists public.my_open_to_invites();
create function public.my_open_to_invites()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.open_to_invites from public.profiles p where p.id = auth.uid()), false);
$$;
revoke all on function public.my_open_to_invites() from public, anon;
grant execute on function public.my_open_to_invites() to authenticated;

-- ---------------------------------------------------------------------------
-- The leader's side: who can I invite, who did I invite
-- ---------------------------------------------------------------------------
drop function if exists public.list_invitable_seekers(uuid);
create function public.list_invitable_seekers(p_group uuid)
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
    order by (p.looking_area is not distinct from g.area and g.area is not null) desc, p.created_at desc
    limit 30
  ) x;
  return v;
end;
$$;
revoke all on function public.list_invitable_seekers(uuid) from public, anon;
grant execute on function public.list_invitable_seekers(uuid) to authenticated;

drop function if exists public.group_sent_invites(uuid);
create function public.group_sent_invites(p_group uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v jsonb;
begin
  if v_me is null or not exists (select 1 from public.search_groups s where s.id = p_group and s.owner_id = v_me) then
    raise exception 'This group is not available.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'invite_id', i.id,
           'user_id', p.id,
           'first_name', split_part(p.full_name, ' ', 1),
           'avatar_url', p.avatar_url,
           'age', case when p.birth_year is null then null else extract(year from now())::int - p.birth_year end,
           'created_at', i.created_at
         ) order by i.created_at), '[]'::jsonb)
    into v
    from public.group_invites i
    join public.profiles p on p.id = i.invitee_id
   where i.group_id = p_group and i.status = 'pending';
  return v;
end;
$$;
revoke all on function public.group_sent_invites(uuid) from public, anon;
grant execute on function public.group_sent_invites(uuid) to authenticated;

drop function if exists public.invite_to_group(uuid, uuid);
create function public.invite_to_group(p_group uuid, p_user uuid)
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

drop function if exists public.cancel_group_invite(uuid);
create function public.cancel_group_invite(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Please log in first.';
  end if;
  -- No refund when you cancel your own invitation
  delete from public.group_invites i
   where i.id = p_invite and i.status = 'pending' and i.invited_by = auth.uid();
  if not found then
    raise exception 'There is no waiting invitation to cancel.';
  end if;
end;
$$;
revoke all on function public.cancel_group_invite(uuid) from public, anon;
grant execute on function public.cancel_group_invite(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The seeker's side: invitations I received, answer one
-- ---------------------------------------------------------------------------
drop function if exists public.my_group_invites();
create function public.my_group_invites()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v jsonb;
begin
  if auth.uid() is null then
    raise exception 'Please log in first.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'invite_id', i.id,
           'created_at', i.created_at,
           'group_id', g.id,
           'state', g.state,
           'area', g.area,
           'apartment_type', g.apartment_type,
           'total_rent', g.total_rent,
           'per_person', round(g.total_rent / g.people_needed),
           'people_needed', g.people_needed,
           'about', g.about,
           'leader_name', split_part(o.full_name, ' ', 1),
           'leader_age', case when o.birth_year is null then null else extract(year from now())::int - o.birth_year end,
           'leader_photo', o.avatar_url,
           'members', (select coalesce(jsonb_agg(jsonb_build_object(
                         'first_name', split_part(mp.full_name, ' ', 1),
                         'avatar_url', mp.avatar_url,
                         'role', m.role) order by m.joined_at), '[]'::jsonb)
                       from public.group_members m
                       join public.profiles mp on mp.id = m.user_id
                      where m.group_id = g.id)
         ) order by i.created_at desc), '[]'::jsonb)
    into v
    from public.group_invites i
    join public.search_groups g on g.id = i.group_id
    join public.profiles o on o.id = g.owner_id
   where i.invitee_id = auth.uid()
     and i.status = 'pending'
     and g.status = 'open'
     and not g.admin_hidden
     and not o.is_suspended
     and not coalesce(o.is_paused, false)
     and not public.blocked_between(auth.uid(), g.owner_id);
  return v;
end;
$$;
revoke all on function public.my_group_invites() from public, anon;
grant execute on function public.my_group_invites() to authenticated;

drop function if exists public.respond_group_invite(uuid, boolean);
create function public.respond_group_invite(p_invite uuid, p_accept boolean)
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

  -- One commitment at a time: clear this person's other waiting group requests (refunded) ...
  for c in
    select q.id from public.group_requests q where q.seeker_id = v_me and q.status = 'pending'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = v_me;
    delete from public.group_requests where id = c.id;
    perform public.group_notify(
      v_me, 'refund',
      'You joined a group, so your other waiting group request was cancelled and your Connect Point returned.',
      '/groups'
    );
  end loop;

  -- ... and their waiting requests with apartment owners, in either direction (the sender is refunded)
  for c in
    select cn.id, cn.requester_id from public.connections cn
     where cn.status = 'pending' and (cn.requester_id = v_me or cn.receiver_id = v_me)
  loop
    update public.profiles set connect_points = connect_points + 1 where id = c.requester_id;
    delete from public.connections where id = c.id;
    perform public.group_notify(
      c.requester_id, 'refund',
      'A waiting connection request was cancelled because that person joined a group, so your Connect Point was returned.',
      '/requests'
    );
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
revoke all on function public.respond_group_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_group_invite(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Clean-up that happens by itself (the leader gets the Connect Point back)
-- ---------------------------------------------------------------------------
-- A person joins a group (any way): their other invitations end, the setting switches off,
-- and if the group is now full its remaining invitations end.
create or replace function public.group_invites_after_join()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  g public.search_groups%rowtype;
  v_name text;
  v_count int;
begin
  update public.profiles set open_to_invites = false where id = new.user_id and open_to_invites;

  select split_part(p.full_name, ' ', 1) into v_name from public.profiles p where p.id = new.user_id;
  for r in
    select i.id, i.invited_by from public.group_invites i
     where i.invitee_id = new.user_id and i.status = 'pending'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.invited_by;
    delete from public.group_invites where id = r.id;
    perform public.group_notify(
      r.invited_by, 'refund',
      coalesce(nullif(v_name, ''), 'The person you invited') || ' joined another group, so your invitation ended and your Connect Point was returned.',
      '/groups'
    );
  end loop;

  select * into g from public.search_groups s where s.id = new.group_id;
  if found then
    select count(*)::int into v_count from public.group_members m where m.group_id = g.id;
    if v_count >= g.people_needed then
      for r in
        select i.id, i.invited_by from public.group_invites i where i.group_id = g.id and i.status = 'pending'
      loop
        update public.profiles set connect_points = connect_points + 1 where id = r.invited_by;
        delete from public.group_invites where id = r.id;
        perform public.group_notify(
          r.invited_by, 'refund',
          'Your group is complete, so your waiting invitation ended and your Connect Point was returned.',
          '/groups/' || g.id::text
        );
      end loop;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.group_invites_after_join() from public, anon, authenticated;

drop trigger if exists group_invites_after_join_trg on public.group_members;
create trigger group_invites_after_join_trg
  after insert on public.group_members
  for each row execute function public.group_invites_after_join();

-- A group is housed or closed: waiting invitations end and are refunded
create or replace function public.group_invites_on_group_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select i.id, i.invited_by from public.group_invites i where i.group_id = new.id and i.status = 'pending'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.invited_by;
    delete from public.group_invites where id = r.id;
    perform public.group_notify(
      r.invited_by, 'refund',
      'Your group has closed, so your waiting invitation ended and your Connect Point was returned.',
      '/groups'
    );
  end loop;
  return new;
end;
$$;
revoke all on function public.group_invites_on_group_end() from public, anon, authenticated;

drop trigger if exists group_invites_on_group_end_trg on public.search_groups;
create trigger group_invites_on_group_end_trg
  after update of status on public.search_groups
  for each row
  when (new.status in ('housed', 'closed') and old.status is distinct from new.status)
  execute function public.group_invites_on_group_end();

-- A group is deleted outright
create or replace function public.group_invites_on_group_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles p
     set connect_points = p.connect_points + 1
   where p.id = any (select i.invited_by from public.group_invites i where i.group_id = old.id and i.status = 'pending');
  return old;
end;
$$;
revoke all on function public.group_invites_on_group_delete() from public, anon, authenticated;

drop trigger if exists group_invites_on_group_delete_trg on public.search_groups;
create trigger group_invites_on_group_delete_trg
  before delete on public.search_groups
  for each row execute function public.group_invites_on_group_delete();

-- The invited person deletes their account
create or replace function public.group_invites_on_account_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles p
     set connect_points = p.connect_points + 1
   where p.id = any (select i.invited_by from public.group_invites i where i.invitee_id = old.id and i.status = 'pending')
     and p.id <> old.id;
  return old;
end;
$$;
revoke all on function public.group_invites_on_account_delete() from public, anon, authenticated;

-- (on the sign-in account itself, so it runs before the invitations are removed along with it)
drop trigger if exists group_invites_on_account_delete_trg on auth.users;
create trigger group_invites_on_account_delete_trg
  before delete on auth.users
  for each row execute function public.group_invites_on_account_delete();

-- ---------------------------------------------------------------------------
-- Day 5 reminder to the invited person, day 7 refund to the leader
-- ---------------------------------------------------------------------------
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
       and i.created_at < now() - interval '5 days' and i.created_at >= now() - interval '7 days'
  loop
    perform public.group_notify(
      r.invitee_id, 'group_invite_reminder',
      'A group is still waiting for your answer. Their invitation ends in about two days.',
      '/groups'
    );
    update public.group_invites set reminded_at = now() where id = r.id;
  end loop;

  for r in
    select i.id, i.invited_by, split_part(p.full_name, ' ', 1) as invitee_name
      from public.group_invites i
      join public.profiles p on p.id = i.invitee_id
     where i.status = 'pending' and i.created_at < now() - interval '7 days'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.invited_by;
    delete from public.group_invites where id = r.id;
    perform public.group_notify(
      r.invited_by, 'refund',
      'Your invitation to ' || coalesce(nullif(r.invitee_name, ''), 'someone') ||
        ' was not answered in 7 days, so your Connect Point was returned.',
      '/groups'
    );
  end loop;
end;
$$;
revoke all on function public.expire_group_invites() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('expire-group-invites', '40 * * * *', 'select public.expire_group_invites()');
exception when others then
  raise notice 'The automatic expiry job could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;
