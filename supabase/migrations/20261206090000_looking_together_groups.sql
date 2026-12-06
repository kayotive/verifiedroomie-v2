-- Looking Together, part 1: search groups for seekers.
--
-- A seeker without an apartment starts a group, other seekers of the same gender ask to join
-- (1 Connect Point), the group owner accepts or declines, and the WhatsApp link is shown only
-- to the owner and accepted members.
--
-- Safe to run more than once. It only ADDS new tables, functions and two triggers; the existing
-- owner and seeker request tables are not changed.

-- ---------------------------------------------------------------------------
-- 1. Where groups are switched on (add a row here to open another city or town)
-- ---------------------------------------------------------------------------
create table if not exists public.group_areas (
  state text primary key
);

insert into public.group_areas (state) values
  ('FCT'),
  ('Lagos Mainland'),
  ('Lagos Island and Lekki'),
  ('Ikorodu and Epe'),
  ('Ojo and Badagry')
on conflict (state) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.search_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  state text not null references public.group_areas(state),
  area text,                                   -- empty = anywhere in that city or town
  apartment_type text not null
    check (apartment_type in ('self_contained', '1_bedroom', '2_bedroom', '3_bedroom', 'other')),
  total_rent numeric not null check (total_rent between 10000 and 1000000000),
  people_needed int not null check (people_needed between 2 and 6),  -- including the owner
  gender text not null check (gender in ('male', 'female', 'other')),
  about text not null check (char_length(about) between 10 and 500),
  status text not null default 'open'
    check (status in ('open', 'full', 'paused', 'housed', 'closed')),
  admin_hidden boolean not null default false,
  closed_by_admin boolean not null default false,
  last_refreshed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists search_groups_browse_idx
  on public.search_groups (status, gender, state, created_at desc);

-- The WhatsApp link lives in its own table so it is never sent to people who have not been accepted
create table if not exists public.group_links (
  group_id uuid primary key references public.search_groups(id) on delete cascade,
  whatsapp_link text not null
    check (whatsapp_link ~* '^https://chat\.whatsapp\.com/[A-Za-z0-9_-]{15,40}(\?[A-Za-z0-9=&_%.-]{0,80})?$')
);

create table if not exists public.group_members (
  group_id uuid not null references public.search_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id),
  unique (user_id)                             -- a person is in one group at a time
);

create table if not exists public.group_requests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.search_groups(id) on delete cascade,
  seeker_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  reminded_at timestamptz,
  unique (group_id, seeker_id)
);

create index if not exists group_requests_group_idx on public.group_requests (group_id, status);
create index if not exists group_requests_seeker_idx on public.group_requests (seeker_id, status);

-- Nobody reads or writes these tables directly. Everything goes through the functions below.
alter table public.group_areas enable row level security;
alter table public.search_groups enable row level security;
alter table public.group_links enable row level security;
alter table public.group_members enable row level security;
alter table public.group_requests enable row level security;

revoke all on public.search_groups, public.group_links, public.group_members, public.group_requests
  from anon, authenticated;
revoke all on public.group_areas from anon, authenticated;
grant select on public.group_areas to authenticated;

drop policy if exists "group_areas: read" on public.group_areas;
create policy "group_areas: read" on public.group_areas
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- 3. Small internal helpers (not callable by app users)
-- ---------------------------------------------------------------------------
create or replace function public.blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks x
    where (x.blocker_id = a and x.blocked_id = b)
       or (x.blocker_id = b and x.blocked_id = a)
  );
$$;

create or replace function public.group_notify(p_user uuid, p_kind text, p_message text, p_link text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, message, link)
  values (p_user, p_kind, p_message, p_link);
$$;

-- Works out open or full from the number of members (paused, housed and closed are left alone)
create or replace function public.refresh_group_status(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.search_groups%rowtype;
  n int;
  v_new text;
begin
  select * into g from public.search_groups where id = p_group for update;
  if not found then
    return;
  end if;
  if g.status in ('paused', 'housed', 'closed') then
    return;
  end if;

  select count(*)::int into n from public.group_members where group_id = p_group;
  v_new := case when n >= g.people_needed then 'full' else 'open' end;

  if v_new is distinct from g.status then
    update public.search_groups set status = v_new where id = p_group;
  end if;
end;
$$;

-- Ends a group for good: gives back waiting requests, frees the members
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

  for r in
    select m.user_id from public.group_members m
     where m.group_id = p_group and m.user_id <> g.owner_id
  loop
    perform public.group_notify(
      r.user_id, 'group_closed',
      'Your group has closed. You can join or start another group.',
      '/groups'
    );
  end loop;
  delete from public.group_members where group_id = p_group;
end;
$$;

revoke all on function public.blocked_between(uuid, uuid) from public, anon, authenticated;
revoke all on function public.group_notify(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.refresh_group_status(uuid) from public, anon, authenticated;
revoke all on function public.end_group(uuid, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------------
-- A member leaves or their account is deleted: the group may have a free slot again
create or replace function public.group_members_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_group_status(old.group_id);
  return old;
end;
$$;

drop trigger if exists group_members_after_delete_trg on public.group_members;
create trigger group_members_after_delete_trg
  after delete on public.group_members
  for each row execute function public.group_members_after_delete();

-- A group is deleted outright (for example the owner deletes their account): refund waiting requests
create or replace function public.refund_pending_on_group_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles p
     set connect_points = p.connect_points + r.n
    from (
      select q.seeker_id, count(*)::int as n
        from public.group_requests q
       where q.group_id = old.id and q.status = 'pending'
       group by q.seeker_id
    ) r
   where p.id = r.seeker_id;
  return old;
end;
$$;

drop trigger if exists refund_pending_on_group_delete_trg on public.search_groups;
create trigger refund_pending_on_group_delete_trg
  before delete on public.search_groups
  for each row execute function public.refund_pending_on_group_delete();

-- A seeker in a group cannot switch to apartment owner until they leave or close the group
create or replace function public.block_role_switch_in_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_type is distinct from old.user_type
     and old.user_type = 'seeker'
     and exists (select 1 from public.group_members m where m.user_id = old.id) then
    raise exception 'Please leave or close your group before you switch to apartment owner.';
  end if;
  return new;
end;
$$;

drop trigger if exists block_role_switch_in_group_trg on public.profiles;
create trigger block_role_switch_in_group_trg
  before update of user_type on public.profiles
  for each row execute function public.block_role_switch_in_group();

-- ---------------------------------------------------------------------------
-- 5. Reading: groups and one group
-- ---------------------------------------------------------------------------
create or replace function public.my_group_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.group_id from public.group_members m where m.user_id = auth.uid() limit 1;
$$;

create or replace function public.list_groups(
  p_state text default null,
  p_area text default null,
  p_type text default null,
  p_sort text default 'recent',
  p_limit int default 12,
  p_offset int default 0
)
returns table (
  id uuid,
  owner_id uuid,
  owner_name text,
  owner_age int,
  owner_avatar text,
  owner_photo_status text,
  state text,
  area text,
  apartment_type text,
  total_rent numeric,
  per_person numeric,
  people_needed int,
  member_count int,
  about text,
  created_at timestamptz,
  my_request text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_gender text;
  v_type text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select p.gender, p.user_type into v_gender, v_type
    from public.profiles p
   where p.id = v_me and not p.is_suspended;

  -- Only seekers browse groups, and people already in a group see no others
  if v_type is distinct from 'seeker' or v_gender is null then
    return;
  end if;
  if exists (select 1 from public.group_members m where m.user_id = v_me) then
    return;
  end if;

  return query
  select
    g.id,
    g.owner_id,
    split_part(o.full_name, ' ', 1)::text,
    (case when o.birth_year is null then null
          else extract(year from now())::int - o.birth_year end)::int,
    o.avatar_url::text,
    o.photo_status::text,
    g.state::text,
    g.area::text,
    g.apartment_type::text,
    g.total_rent::numeric,
    round(g.total_rent / g.people_needed)::numeric,
    g.people_needed::int,
    (select count(*)::int from public.group_members m where m.group_id = g.id),
    g.about::text,
    g.created_at::timestamptz,
    (select q.status::text from public.group_requests q
      where q.group_id = g.id and q.seeker_id = v_me),
    (count(*) over ())::bigint
  from public.search_groups g
  join public.profiles o on o.id = g.owner_id
  where g.status = 'open'
    and g.admin_hidden = false
    and g.gender = v_gender
    and not o.is_suspended
    and not o.is_paused
    and (p_state is null or p_state = '' or g.state = p_state)
    and (p_area is null or p_area = '' or g.area = p_area)
    and (p_type is null or p_type = '' or g.apartment_type = p_type)
    and not public.blocked_between(v_me, g.owner_id)
    and not exists (
      select 1 from public.group_requests q
       where q.group_id = g.id and q.seeker_id = v_me and q.status = 'rejected'
    )
  order by
    case when p_sort = 'oldest' then g.created_at end asc,
    g.created_at desc
  limit greatest(1, least(coalesce(p_limit, 12), 50))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create or replace function public.get_group_detail(p_group uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_role text;
  v_req text;
  v_admin boolean := coalesce(public.is_admin(), false);
  v_gender text;
  v_type text;
  v_owner_ok boolean;
  v_members jsonb;
  v_requests jsonb;
  v_link text;
  v_count int;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select * into g from public.search_groups s where s.id = p_group;
  if not found then
    return null;
  end if;

  select m.role into v_role
    from public.group_members m where m.group_id = g.id and m.user_id = v_me;
  select q.status into v_req
    from public.group_requests q where q.group_id = g.id and q.seeker_id = v_me;

  -- Who may see this group at all
  if v_role is null and not v_admin then
    if v_req = 'rejected' then
      return null;
    end if;
    if v_req is distinct from 'pending' then
      select p.gender, p.user_type into v_gender, v_type
        from public.profiles p where p.id = v_me and not p.is_suspended;
      select (not o.is_suspended and not o.is_paused) into v_owner_ok
        from public.profiles o where o.id = g.owner_id;
      if v_type is distinct from 'seeker'
         or v_gender is distinct from g.gender
         or g.status <> 'open'
         or g.admin_hidden
         or coalesce(v_owner_ok, false) = false
         or public.blocked_between(v_me, g.owner_id) then
        return null;
      end if;
    end if;
  end if;

  select count(*)::int into v_count from public.group_members m where m.group_id = g.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', p.id,
           'role', m.role,
           'first_name', split_part(p.full_name, ' ', 1),
           'age', case when p.birth_year is null then null
                       else extract(year from now())::int - p.birth_year end,
           'gender', p.gender,
           'occupation', p.occupation,
           'religion', p.religion,
           'smoking', p.smoking,
           'avatar_url', p.avatar_url,
           'bio', p.bio,
           'photo_status', p.photo_status
         ) order by m.joined_at), '[]'::jsonb)
    into v_members
    from public.group_members m
    join public.profiles p on p.id = m.user_id
   where m.group_id = g.id;

  -- Only the owner (and admins) see who is waiting
  if v_role = 'owner' or v_admin then
    select coalesce(jsonb_agg(jsonb_build_object(
             'request_id', q.id,
             'user_id', p.id,
             'first_name', split_part(p.full_name, ' ', 1),
             'age', case when p.birth_year is null then null
                         else extract(year from now())::int - p.birth_year end,
             'gender', p.gender,
             'occupation', p.occupation,
             'religion', p.religion,
             'smoking', p.smoking,
             'avatar_url', p.avatar_url,
             'bio', p.bio,
             'photo_status', p.photo_status,
             'created_at', q.created_at
           ) order by q.created_at), '[]'::jsonb)
      into v_requests
      from public.group_requests q
      join public.profiles p on p.id = q.seeker_id
     where q.group_id = g.id and q.status = 'pending';
  end if;

  -- The WhatsApp link: owner and accepted members only (and admins)
  if v_role is not null or v_admin then
    select l.whatsapp_link into v_link from public.group_links l where l.group_id = g.id;
  end if;

  return jsonb_build_object(
    'id', g.id,
    'owner_id', g.owner_id,
    'state', g.state,
    'area', g.area,
    'apartment_type', g.apartment_type,
    'total_rent', g.total_rent,
    'per_person', round(g.total_rent / g.people_needed),
    'people_needed', g.people_needed,
    'member_count', v_count,
    'slots_left', greatest(0, g.people_needed - v_count),
    'gender', g.gender,
    'about', g.about,
    'status', g.status,
    'admin_hidden', g.admin_hidden,
    'created_at', g.created_at,
    'my_role', v_role,
    'my_request', v_req,
    'members', v_members,
    'requests', v_requests,
    'link', v_link,
    'viewer_is_admin', v_admin
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Writing: start, change, join, answer, leave, remove, pause, close
-- ---------------------------------------------------------------------------
create or replace function public.create_group(
  p_state text,
  p_area text,
  p_type text,
  p_total_rent numeric,
  p_people_needed int,
  p_about text,
  p_link text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_gender text;
  v_user_type text;
  v_photo text;
  v_about text := btrim(coalesce(p_about, ''));
  v_area text := nullif(btrim(coalesce(p_area, '')), '');
  v_link text := btrim(coalesce(p_link, ''));
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select p.gender, p.user_type, p.photo_status into v_gender, v_user_type, v_photo
    from public.profiles p where p.id = v_me and not p.is_suspended;

  if v_user_type is distinct from 'seeker' then
    raise exception 'Only people looking for an apartment can start a group.';
  end if;
  if v_gender is null or v_gender not in ('male', 'female', 'other') then
    raise exception 'Please add your gender to your profile first.';
  end if;
  if v_photo is distinct from 'approved' then
    raise exception 'Your profile photo must be approved before you can start a group.';
  end if;
  if exists (select 1 from public.group_members m where m.user_id = v_me) then
    raise exception 'You are already in a group.';
  end if;
  if not exists (select 1 from public.group_areas a where a.state = p_state) then
    raise exception 'Groups are not open in that city or town yet.';
  end if;
  if v_area is not null and (char_length(v_area) > 80 or v_area ~ '[0-9]') then
    raise exception 'Please pick the area from the list.';
  end if;
  if p_type is null or p_type not in ('self_contained', '1_bedroom', '2_bedroom', '3_bedroom', 'other') then
    raise exception 'Please choose the apartment type.';
  end if;
  if p_total_rent is null or p_total_rent < 10000 or p_total_rent > 1000000000 then
    raise exception 'Please enter the total yearly rent in naira.';
  end if;
  if p_people_needed is null or p_people_needed < 2 or p_people_needed > 6 then
    raise exception 'A group is between 2 and 6 people, counting you.';
  end if;
  if char_length(v_about) < 10 or char_length(v_about) > 500 then
    raise exception 'Please write 10 to 500 characters about your group.';
  end if;
  if v_about ~ '[0-9]' then
    raise exception 'Numbers are not allowed in the group description. Write them in words instead.';
  end if;
  if v_link !~* '^https://chat\.whatsapp\.com/[A-Za-z0-9_-]{15,40}(\?[A-Za-z0-9=&_%.-]{0,80})?$' then
    raise exception 'Please paste a valid WhatsApp group invite link (it starts with https://chat.whatsapp.com/).';
  end if;

  insert into public.search_groups
    (owner_id, state, area, apartment_type, total_rent, people_needed, gender, about)
  values
    (v_me, p_state, v_area, p_type, p_total_rent, p_people_needed, v_gender, v_about)
  returning id into v_id;

  insert into public.group_links (group_id, whatsapp_link) values (v_id, v_link);
  insert into public.group_members (group_id, user_id, role) values (v_id, v_me, 'owner');

  return v_id;
end;
$$;

create or replace function public.update_group(
  p_group uuid,
  p_type text,
  p_total_rent numeric,
  p_people_needed int,
  p_about text,
  p_link text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_about text := btrim(coalesce(p_about, ''));
  v_link text := btrim(coalesce(p_link, ''));
  v_count int;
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
  if g.admin_hidden then
    raise exception 'This group was hidden by an admin.';
  end if;

  select count(*)::int into v_count from public.group_members m where m.group_id = g.id;

  if p_type is null or p_type not in ('self_contained', '1_bedroom', '2_bedroom', '3_bedroom', 'other') then
    raise exception 'Please choose the apartment type.';
  end if;
  if p_total_rent is null or p_total_rent < 10000 or p_total_rent > 1000000000 then
    raise exception 'Please enter the total yearly rent in naira.';
  end if;
  if p_people_needed is null or p_people_needed < 2 or p_people_needed > 6 then
    raise exception 'A group is between 2 and 6 people, counting you.';
  end if;
  if p_people_needed < v_count then
    raise exception 'You already have more people than that in your group.';
  end if;
  if char_length(v_about) < 10 or char_length(v_about) > 500 then
    raise exception 'Please write 10 to 500 characters about your group.';
  end if;
  if v_about ~ '[0-9]' then
    raise exception 'Numbers are not allowed in the group description. Write them in words instead.';
  end if;
  if v_link !~* '^https://chat\.whatsapp\.com/[A-Za-z0-9_-]{15,40}(\?[A-Za-z0-9=&_%.-]{0,80})?$' then
    raise exception 'Please paste a valid WhatsApp group invite link (it starts with https://chat.whatsapp.com/).';
  end if;

  update public.search_groups
     set apartment_type = p_type,
         total_rent = p_total_rent,
         people_needed = p_people_needed,
         about = v_about,
         last_refreshed_at = now()
   where id = g.id;

  update public.group_links set whatsapp_link = v_link where group_id = g.id;

  -- A bigger group reopens a full one, a smaller one may fill it
  perform public.refresh_group_status(g.id);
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

create or replace function public.cancel_join_request(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  -- No refund when you cancel your own request, the same as for owners' listings
  delete from public.group_requests q
   where q.group_id = p_group and q.seeker_id = v_me and q.status = 'pending';
  if not found then
    raise exception 'There is no waiting request to cancel.';
  end if;
end;
$$;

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

  -- One commitment at a time: clear the new member's other waiting group requests (refunded) ...
  for c in
    select q.id from public.group_requests q
     where q.seeker_id = r.seeker_id and q.status = 'pending' and q.id <> r.id
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.seeker_id;
    delete from public.group_requests where id = c.id;
    perform public.group_notify(
      r.seeker_id, 'refund',
      'You joined a group, so your other waiting group request was cancelled and your Connect Point returned.',
      '/groups'
    );
  end loop;

  -- ... and their waiting requests with apartment owners, in either direction (the sender is refunded)
  for c in
    select cn.id, cn.requester_id from public.connections cn
     where cn.status = 'pending'
       and (cn.requester_id = r.seeker_id or cn.receiver_id = r.seeker_id)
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

create or replace function public.set_group_paused(p_group uuid, p_paused boolean)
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
  if g.status in ('housed', 'closed') then
    raise exception 'This group is closed.';
  end if;
  if g.admin_hidden then
    raise exception 'This group was hidden by an admin.';
  end if;

  if p_paused then
    update public.search_groups set status = 'paused' where id = g.id;
  else
    update public.search_groups set status = 'open', last_refreshed_at = now() where id = g.id;
    perform public.refresh_group_status(g.id);
  end if;
end;
$$;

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

  perform public.end_group(g.id, p_status, false);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Admin
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_groups()
returns table (
  id uuid,
  owner_id uuid,
  owner_name text,
  state text,
  area text,
  gender text,
  status text,
  admin_hidden boolean,
  people_needed int,
  member_count int,
  pending_count int,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  return query
  select
    g.id,
    g.owner_id,
    o.full_name::text,
    g.state::text,
    g.area::text,
    g.gender::text,
    g.status::text,
    g.admin_hidden,
    g.people_needed::int,
    (select count(*)::int from public.group_members m where m.group_id = g.id),
    (select count(*)::int from public.group_requests q where q.group_id = g.id and q.status = 'pending'),
    g.created_at::timestamptz
  from public.search_groups g
  join public.profiles o on o.id = g.owner_id
  order by g.created_at desc
  limit 200;
end;
$$;

create or replace function public.admin_hide_group(p_group uuid, p_hide boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.search_groups%rowtype;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  select * into g from public.search_groups s where s.id = p_group for update;
  if not found then
    raise exception 'This group could not be found.';
  end if;
  if g.status in ('housed', 'closed') then
    raise exception 'This group is already closed.';
  end if;

  if p_hide then
    update public.search_groups set admin_hidden = true, status = 'paused' where id = g.id;
    perform public.group_notify(
      g.owner_id, 'group_hidden',
      'An admin has hidden your group while it is checked. Please check your email or contact us.',
      '/groups/' || g.id::text
    );
  else
    update public.search_groups set admin_hidden = false, status = 'open', last_refreshed_at = now() where id = g.id;
    perform public.refresh_group_status(g.id);
  end if;
end;
$$;

create or replace function public.admin_close_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.search_groups%rowtype;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  select * into g from public.search_groups s where s.id = p_group;
  if not found then
    raise exception 'This group could not be found.';
  end if;
  if g.status in ('housed', 'closed') then
    raise exception 'This group is already closed.';
  end if;

  perform public.end_group(g.id, 'closed', true);
  perform public.group_notify(
    g.owner_id, 'group_closed',
    'An admin has closed your group.',
    '/groups'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Automatic housekeeping (nobody has to remember anything)
-- ---------------------------------------------------------------------------
-- Waiting join requests: reminder to the owner on day 5, refund to the seeker on day 7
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
       and q.created_at < now() - interval '5 days'
       and q.created_at >= now() - interval '7 days'
  loop
    perform public.group_notify(
      r.owner_id, 'group_request_reminder',
      'Someone is still waiting for your answer. Their request ends in about two days.',
      '/groups/' || r.group_id::text
    );
    update public.group_requests set reminded_at = now() where id = r.request_id;
  end loop;

  for r in
    select q.id as request_id, q.seeker_id
      from public.group_requests q
     where q.status = 'pending'
       and q.created_at < now() - interval '7 days'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.seeker_id;
    delete from public.group_requests where id = r.request_id;
    perform public.group_notify(
      r.seeker_id, 'refund',
      'Your request to join a group was not answered in 7 days, so your Connect Point was returned.',
      '/groups'
    );
  end loop;
end;
$$;

-- An open group that is not full after 30 days pauses itself and the owner is told
create or replace function public.auto_pause_groups()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select g.id as group_id, g.owner_id
      from public.search_groups g
     where g.status = 'open'
       and g.admin_hidden = false
       and g.last_refreshed_at < now() - interval '30 days'
       for update
  loop
    update public.search_groups set status = 'paused' where id = r.group_id;
    perform public.group_notify(
      r.owner_id, 'group_paused',
      'Your group was paused because it has been open for 30 days. Open it again whenever you are ready.',
      '/groups/' || r.group_id::text
    );
  end loop;
end;
$$;

revoke all on function public.expire_group_requests() from public, anon, authenticated;
revoke all on function public.auto_pause_groups() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('expire-group-requests', '30 * * * *', 'select public.expire_group_requests()');
  perform cron.schedule('auto-pause-groups', '15 3 * * *', 'select public.auto_pause_groups()');
exception when others then
  raise notice 'The two automatic jobs could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Who may call what
-- ---------------------------------------------------------------------------
revoke all on function public.my_group_id() from public, anon;
revoke all on function public.list_groups(text, text, text, text, int, int) from public, anon;
revoke all on function public.get_group_detail(uuid) from public, anon;
revoke all on function public.create_group(text, text, text, numeric, int, text, text) from public, anon;
revoke all on function public.update_group(uuid, text, numeric, int, text, text) from public, anon;
revoke all on function public.request_join(uuid) from public, anon;
revoke all on function public.cancel_join_request(uuid) from public, anon;
revoke all on function public.respond_join(uuid, boolean) from public, anon;
revoke all on function public.leave_group(uuid) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.set_group_paused(uuid, boolean) from public, anon;
revoke all on function public.close_group(uuid, text) from public, anon;
revoke all on function public.admin_list_groups() from public, anon;
revoke all on function public.admin_hide_group(uuid, boolean) from public, anon;
revoke all on function public.admin_close_group(uuid) from public, anon;

grant execute on function public.my_group_id() to authenticated;
grant execute on function public.list_groups(text, text, text, text, int, int) to authenticated;
grant execute on function public.get_group_detail(uuid) to authenticated;
grant execute on function public.create_group(text, text, text, numeric, int, text, text) to authenticated;
grant execute on function public.update_group(uuid, text, numeric, int, text, text) to authenticated;
grant execute on function public.request_join(uuid) to authenticated;
grant execute on function public.cancel_join_request(uuid) to authenticated;
grant execute on function public.respond_join(uuid, boolean) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.set_group_paused(uuid, boolean) to authenticated;
grant execute on function public.close_group(uuid, text) to authenticated;
grant execute on function public.admin_list_groups() to authenticated;
grant execute on function public.admin_hide_group(uuid, boolean) to authenticated;
grant execute on function public.admin_close_group(uuid) to authenticated;