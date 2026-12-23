-- Find roommates: seekers can see each other and ask to connect (one-to-one, without a group).
--  * Off by default. A seeker switches on "Let other seekers find me". Only then can they see others.
--  * Same gender only (like groups), approved photo, not suspended or paused, not blocked.
--  * A request costs 1 Connect Point. Accepting is free. A decline or the sender's own cancel is not refunded.
--  * Refunds: not answered in 7 days (reminder on day 5), the other person deletes their account,
--    or either person switches away from "seeker".
--  * After the other person accepts, both see each other's phone number. Never before.
-- Safe to run more than once. The new table is only reachable through the functions below.

alter table public.profiles add column if not exists visible_to_seekers boolean not null default false;

create table if not exists public.roommate_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  reminded_at timestamptz,
  check (requester_id <> receiver_id)
);
create unique index if not exists roommate_requests_pair_uq
  on public.roommate_requests (least(requester_id, receiver_id), greatest(requester_id, receiver_id));
create index if not exists roommate_requests_receiver_idx on public.roommate_requests (receiver_id, status);
create index if not exists roommate_requests_requester_idx on public.roommate_requests (requester_id, status);

alter table public.roommate_requests enable row level security;
revoke all on public.roommate_requests from anon, authenticated;

-- ---------------------------------------------------------------------------
-- The switch
-- ---------------------------------------------------------------------------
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
  v_photo text;
  v_gender text;
  v_state text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select p.user_type, p.photo_status, p.gender, p.looking_state
    into v_type, v_photo, v_gender, v_state
    from public.profiles p where p.id = v_me and not p.is_suspended;
  if v_type is distinct from 'seeker' then
    raise exception 'Only people looking for an apartment can use this.';
  end if;
  if p_on then
    if v_photo is distinct from 'approved' then
      raise exception 'Your profile photo must be approved first.';
    end if;
    if v_gender is null or v_state is null then
      raise exception 'Please set your gender and where you are looking on your profile first.';
    end if;
  end if;
  update public.profiles set visible_to_seekers = coalesce(p_on, false) where id = v_me;
  return coalesce(p_on, false);
end;
$$;
revoke all on function public.set_visible_to_seekers(boolean) from public, anon;
grant execute on function public.set_visible_to_seekers(boolean) to authenticated;

drop function if exists public.my_visible_to_seekers();
create function public.my_visible_to_seekers()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.visible_to_seekers from public.profiles p where p.id = auth.uid()), false);
$$;
revoke all on function public.my_visible_to_seekers() from public, anon;
grant execute on function public.my_visible_to_seekers() to authenticated;

-- ---------------------------------------------------------------------------
-- Browse other seekers (only if I switched it on myself)
-- ---------------------------------------------------------------------------
drop function if exists public.list_roommates(text, text, int, int);
create function public.list_roommates(
  p_state text default null,
  p_area text default null,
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
  m record;
  v jsonb;
  v_total int;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select p.user_type, p.gender, p.photo_status, p.visible_to_seekers
    into m from public.profiles p where p.id = v_me and not p.is_suspended;
  if not found or m.user_type is distinct from 'seeker' or not m.visible_to_seekers
     or m.photo_status is distinct from 'approved' or m.gender is null then
    return jsonb_build_object('total', 0, 'people', '[]'::jsonb);
  end if;

  select count(*)::int into v_total
    from public.profiles p
   where p.user_type = 'seeker' and p.visible_to_seekers and p.photo_status = 'approved'
     and not p.is_suspended and not coalesce(p.is_paused, false)
     and p.gender = m.gender and p.id <> v_me
     and (p_state is null or p_state = '' or p.looking_state = p_state)
     and (p_area is null or p_area = '' or p.looking_area = p_area or p.looking_area is null)
     and not public.blocked_between(p.id, v_me)
     and not exists (select 1 from public.roommate_requests r
                      where r.status = 'declined'
                        and ((r.requester_id = v_me and r.receiver_id = p.id)
                          or (r.requester_id = p.id and r.receiver_id = v_me)));

  select coalesce(jsonb_agg(x.j order by x.ord), '[]'::jsonb) into v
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
      p.created_at as ord
    from public.profiles p
   where p.user_type = 'seeker' and p.visible_to_seekers and p.photo_status = 'approved'
     and not p.is_suspended and not coalesce(p.is_paused, false)
     and p.gender = m.gender and p.id <> v_me
     and (p_state is null or p_state = '' or p.looking_state = p_state)
     and (p_area is null or p_area = '' or p.looking_area = p_area or p.looking_area is null)
     and not public.blocked_between(p.id, v_me)
     and not exists (select 1 from public.roommate_requests r
                      where r.status = 'declined'
                        and ((r.requester_id = v_me and r.receiver_id = p.id)
                          or (r.requester_id = p.id and r.receiver_id = v_me)))
   order by p.created_at desc
   limit greatest(1, least(coalesce(p_limit, 12), 50))
  offset greatest(0, coalesce(p_offset, 0))
  ) x;

  return jsonb_build_object('total', v_total, 'people', v);
end;
$$;
revoke all on function public.list_roommates(text, text, int, int) from public, anon;
grant execute on function public.list_roommates(text, text, int, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Send, cancel, answer
-- ---------------------------------------------------------------------------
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
  v_gender text;
  v_photo text;
  v_visible boolean;
  e record;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if p_user is null or p_user = v_me then
    raise exception 'This person is not available.';
  end if;

  select p.connect_points, split_part(p.full_name, ' ', 1), p.user_type, p.gender, p.photo_status, p.visible_to_seekers
    into v_points, v_name, v_type, v_gender, v_photo, v_visible
    from public.profiles p where p.id = v_me and not p.is_suspended for update;
  if not found or v_type is distinct from 'seeker' or not v_visible
     or v_photo is distinct from 'approved' then
    raise exception 'Switch on "Let other seekers find me" first.';
  end if;

  select p.user_type, p.gender, p.photo_status, p.visible_to_seekers, p.is_suspended,
         coalesce(p.is_paused, false) as is_paused
    into e from public.profiles p where p.id = p_user;
  if not found or e.user_type is distinct from 'seeker' or not e.visible_to_seekers
     or e.photo_status is distinct from 'approved' or e.is_suspended or e.is_paused
     or e.gender is distinct from v_gender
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

drop function if exists public.cancel_roommate_request(uuid);
create function public.cancel_roommate_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Please log in first.';
  end if;
  -- No refund when you cancel your own request
  delete from public.roommate_requests r
   where r.id = p_id and r.status = 'pending' and r.requester_id = auth.uid();
  if not found then
    raise exception 'There is no waiting request to cancel.';
  end if;
end;
$$;
revoke all on function public.cancel_roommate_request(uuid) from public, anon;
grant execute on function public.cancel_roommate_request(uuid) to authenticated;

drop function if exists public.respond_roommate_request(uuid, boolean);
create function public.respond_roommate_request(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  r public.roommate_requests%rowtype;
  v_name text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into r from public.roommate_requests x
   where x.id = p_id and x.receiver_id = v_me for update;
  if not found or r.status <> 'pending' then
    raise exception 'This request could not be found or was already answered.';
  end if;
  select split_part(p.full_name, ' ', 1) into v_name
    from public.profiles p where p.id = v_me and not p.is_suspended;
  if not found then
    raise exception 'Your account is not available.';
  end if;
  if public.blocked_between(v_me, r.requester_id) then
    raise exception 'This request is no longer available.';
  end if;

  if p_accept then
    update public.roommate_requests set status = 'accepted', responded_at = now() where id = r.id;
    perform public.group_notify(
      r.requester_id, 'roommate_request_accepted',
      coalesce(nullif(v_name, ''), 'Someone') || ' accepted your request. You can now see each other''s phone number.',
      '/roommates/requests'
    );
  else
    update public.roommate_requests set status = 'declined', responded_at = now() where id = r.id;
    perform public.group_notify(
      r.requester_id, 'roommate_request_declined',
      coalesce(nullif(v_name, ''), 'Someone') || ' declined your roommate request.',
      '/roommates'
    );
  end if;
end;
$$;
revoke all on function public.respond_roommate_request(uuid, boolean) from public, anon;
grant execute on function public.respond_roommate_request(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- My requests: waiting for me, waiting for them, connected (with phone numbers)
-- ---------------------------------------------------------------------------
drop function if exists public.my_roommate_requests();
create function public.my_roommate_requests()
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
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'box', case when r.status = 'accepted' then 'connected'
                       when r.status = 'declined' then 'declined'
                       when r.receiver_id = v_me then 'incoming'
                       else 'sent' end,
           'created_at', r.created_at,
           'user_id', o.id,
           'first_name', split_part(o.full_name, ' ', 1),
           'age', case when o.birth_year is null then null else extract(year from now())::int - o.birth_year end,
           'occupation', o.occupation,
           'avatar_url', o.avatar_url,
           'bio', o.bio,
           'looking_state', o.looking_state,
           'looking_area', o.looking_area,
           -- The phone number only exists in the answer once both sides have agreed
           'phone', case when r.status = 'accepted'
                         then (select d.phone from public.private_details d where d.id = o.id) end
         ) order by r.created_at desc), '[]'::jsonb)
    into v
    from public.roommate_requests r
    join public.profiles o on o.id = case when r.requester_id = v_me then r.receiver_id else r.requester_id end
   where (r.requester_id = v_me or r.receiver_id = v_me)
     and not o.is_suspended
     and not public.blocked_between(v_me, o.id)
     and not (r.status = 'declined' and (r.requester_id <> v_me or r.responded_at < now() - interval '14 days'));
  return v;
end;
$$;
revoke all on function public.my_roommate_requests() from public, anon;
grant execute on function public.my_roommate_requests() to authenticated;

-- How many requests are waiting for me (for the menu badge)
drop function if exists public.my_roommate_pending_count();
create function public.my_roommate_pending_count()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.roommate_requests r
   where r.receiver_id = auth.uid() and r.status = 'pending';
$$;
revoke all on function public.my_roommate_pending_count() from public, anon;
grant execute on function public.my_roommate_pending_count() to authenticated;

-- ---------------------------------------------------------------------------
-- Clean-up that happens by itself (the sender gets the Connect Point back)
-- ---------------------------------------------------------------------------
-- Someone deletes their account: requests sent TO them are refunded (their own rows go with the account)
create or replace function public.roommate_requests_on_account_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select x.id, x.requester_id from public.roommate_requests x
     where x.receiver_id = old.id and x.status = 'pending'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.requester_id;
    perform public.group_notify(
      r.requester_id, 'refund',
      'Someone you asked to connect with left VerifiedRoomie, so your Connect Point was returned.',
      '/roommates'
    );
  end loop;
  return old;
end;
$$;
revoke all on function public.roommate_requests_on_account_delete() from public, anon, authenticated;

drop trigger if exists roommate_requests_on_account_delete_trg on auth.users;
create trigger roommate_requests_on_account_delete_trg
  before delete on auth.users
  for each row execute function public.roommate_requests_on_account_delete();

-- Someone stops being a seeker: they disappear from the list and their waiting requests end (refunded to the sender)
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
  end if;
  return new;
end;
$$;
revoke all on function public.roommate_requests_on_role_change() from public, anon, authenticated;

drop trigger if exists roommate_requests_on_role_change_trg on public.profiles;
create trigger roommate_requests_on_role_change_trg
  after update of user_type on public.profiles
  for each row execute function public.roommate_requests_on_role_change();

-- ---------------------------------------------------------------------------
-- Day 5 reminder to the person asked, day 7 refund to the sender
-- ---------------------------------------------------------------------------
create or replace function public.expire_roommate_requests()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select x.id, x.receiver_id from public.roommate_requests x
     where x.status = 'pending' and x.reminded_at is null
       and x.created_at < now() - interval '5 days' and x.created_at >= now() - interval '7 days'
  loop
    perform public.group_notify(
      r.receiver_id, 'roommate_request_reminder',
      'A seeker is still waiting for your answer to their roommate request. It ends in about two days.',
      '/roommates/requests'
    );
    update public.roommate_requests set reminded_at = now() where id = r.id;
  end loop;

  for r in
    select x.id, x.requester_id, split_part(p.full_name, ' ', 1) as other_name
      from public.roommate_requests x
      join public.profiles p on p.id = x.receiver_id
     where x.status = 'pending' and x.created_at < now() - interval '7 days'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.requester_id;
    delete from public.roommate_requests where id = r.id;
    perform public.group_notify(
      r.requester_id, 'refund',
      'Your roommate request to ' || coalesce(nullif(r.other_name, ''), 'someone') ||
        ' was not answered in 7 days, so your Connect Point was returned.',
      '/roommates'
    );
  end loop;
end;
$$;
revoke all on function public.expire_roommate_requests() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('expire-roommate-requests', '50 * * * *', 'select public.expire_roommate_requests()');
exception when others then
  raise notice 'The automatic expiry job could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;
