-- Looking Together, Phase 2: agents and vacant apartments.
--
-- * A third role: 'agent' (posts vacant apartments, cannot look for roommates, cannot switch role).
-- * Vacant apartments live in their own tables, so the roommate feed, saved listings and sitemap
--   are not touched.
-- * Only the OWNER of a FULL, open group can see them. The unlock ends by itself when the group is
--   no longer full (closed, housed, hidden, paused, or someone leaves).
-- * A group reaches an apartment with ONE contact request from the group owner: costs 1 Connect
--   Point and shows the agent's WhatsApp number. The agent is told a group asked.
-- * Agents must have an approved ID (the existing /verify flow) before posting. Their FIRST
--   apartment waits for admin approval; after that they publish straight away. Posting is free.
--
-- Safe to run more than once. It only ADDS tables and functions, and widens one check constraint.

-- ---------------------------------------------------------------------------
-- 1. The agent role
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_user_type_check;
alter table public.profiles
  add constraint profiles_user_type_check check (user_type in ('owner', 'seeker', 'agent'));

-- An agent stays an agent, and nobody turns into one after choosing another role
create or replace function public.agent_role_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_type is distinct from old.user_type
     and old.user_type is not null
     and (old.user_type = 'agent' or new.user_type = 'agent') then
    raise exception 'Agent accounts cannot change role. Please register a new account for a different role.';
  end if;
  return new;
end;
$$;

drop trigger if exists agent_role_lock_trg on public.profiles;
create trigger agent_role_lock_trg
  before update of user_type on public.profiles
  for each row execute function public.agent_role_lock();

-- ---------------------------------------------------------------------------
-- 2. Tables (nobody reads or writes them directly; everything goes through the functions below)
-- ---------------------------------------------------------------------------
create table if not exists public.vacant_apartments (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references auth.users(id) on delete cascade,
  apartment_type text not null
    check (apartment_type in ('self_contained', '1_bedroom', '2_bedroom', '3_bedroom', 'other')),
  state text not null references public.group_areas(state),
  area text not null check (char_length(area) between 2 and 60),
  yearly_rent numeric not null check (yearly_rent between 10000 and 1000000000),
  description text not null check (char_length(description) between 10 and 1000),
  available_from date,
  whatsapp text not null check (whatsapp ~ '^234[0-9]{10}$'),
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'published', 'paused', 'rented', 'rejected')),
  admin_note text,
  approved_at timestamptz,
  approved_by uuid,
  last_confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists vacant_apartments_browse_idx
  on public.vacant_apartments (status, state, created_at desc);
create index if not exists vacant_apartments_agent_idx
  on public.vacant_apartments (agent_id, status);

create table if not exists public.vacant_media (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.vacant_apartments(id) on delete cascade,
  kind text not null check (kind in ('photo', 'video')),
  category text,
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists vacant_media_apartment_idx on public.vacant_media (apartment_id);

create table if not exists public.vacant_contacts (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.vacant_apartments(id) on delete cascade,
  group_id uuid not null references public.search_groups(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (apartment_id, group_id)
);
create index if not exists vacant_contacts_user_idx on public.vacant_contacts (requested_by);

alter table public.vacant_apartments enable row level security;
alter table public.vacant_media enable row level security;
alter table public.vacant_contacts enable row level security;
revoke all on public.vacant_apartments, public.vacant_media, public.vacant_contacts
  from anon, authenticated;

-- When a picture row goes (apartment deleted, agent account deleted), the file goes too
create or replace function public.vacant_media_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from storage.objects where bucket_id = 'listing-media' and name = old.path;
  return old;
end;
$$;

drop trigger if exists vacant_media_cleanup_trg on public.vacant_media;
create trigger vacant_media_cleanup_trg
  after delete on public.vacant_media
  for each row execute function public.vacant_media_cleanup();

-- ---------------------------------------------------------------------------
-- 3. The group owner's "complete" notice doubles as the unlock message
-- ---------------------------------------------------------------------------
create or replace function public.owner_full_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
begin
  if new.kind = 'group_full' and new.link like '/groups/%' then
    begin
      v_group := substr(new.link, 9)::uuid;
    exception when others then
      return new;
    end;
    if exists (select 1 from public.search_groups g where g.id = v_group and g.owner_id = new.user_id) then
      new.kind := 'group_apartments_open';
      new.message := 'Congratulations, your group is now complete. The vacant apartments are now open for you.';
      new.link := '/vacant';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists owner_full_notice_trg on public.notifications;
create trigger owner_full_notice_trg
  before insert on public.notifications
  for each row execute function public.owner_full_notice();

-- ---------------------------------------------------------------------------
-- 4. Who is unlocked
-- ---------------------------------------------------------------------------
-- The group the caller owns, but only while it is full and not hidden. Otherwise null.
create or replace function public.my_vacant_unlock()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id
  from public.search_groups g
  join public.group_members m on m.group_id = g.id and m.user_id = g.owner_id
  join public.profiles p on p.id = g.owner_id
  where g.owner_id = auth.uid()
    and g.status = 'full'
    and not g.admin_hidden
    and not p.is_suspended
  limit 1;
$$;
revoke all on function public.my_vacant_unlock() from public, anon;
grant execute on function public.my_vacant_unlock() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Group owner: browse and contact
-- ---------------------------------------------------------------------------
drop function if exists public.list_vacant(text, text);
create function public.list_vacant(p_state text default null, p_type text default null)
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
  order by (a.state = v_state) desc, a.created_at desc
  limit 100;
end;
$$;
revoke all on function public.list_vacant(text, text) from public, anon;
grant execute on function public.list_vacant(text, text) to authenticated;

drop function if exists public.get_vacant(uuid);
create function public.get_vacant(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_group uuid := public.my_vacant_unlock();
  v_contacted boolean;
  v jsonb;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  v_contacted := exists (
    select 1 from public.vacant_contacts c where c.apartment_id = p_id and c.requested_by = v_me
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
    'contacted', v_contacted,
    'whatsapp', case when v_contacted and not p.is_suspended then a.whatsapp end,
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

drop function if exists public.contact_vacant(uuid);
create function public.contact_vacant(p_id uuid)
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
  v_members int;
  v_suspended boolean;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if v_group is null then
    raise exception 'Vacant apartments open when your group is complete.';
  end if;

  -- lock order: group, then the person's points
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

  select connect_points into v_points from public.profiles where id = v_me for update;
  if coalesce(v_points, 0) < 1 then
    raise exception 'You have no Connect Points left.';
  end if;

  update public.profiles set connect_points = connect_points - 1 where id = v_me;
  insert into public.vacant_contacts (apartment_id, group_id, requested_by)
  values (p_id, v_group, v_me);

  select count(*)::int into v_members from public.group_members where group_id = v_group;
  perform public.group_notify(
    a.agent_id, 'vacant_contact',
    'A group of ' || v_members::text || ' ' || g.gender || ' people asked about your apartment in '
      || a.area || '. They have your WhatsApp number and will message you.',
    '/agent'
  );
end;
$$;
revoke all on function public.contact_vacant(uuid) from public, anon;
grant execute on function public.contact_vacant(uuid) to authenticated;

-- Apartments my group already contacted (kept even after the group ends, so the number is not lost)
drop function if exists public.my_vacant_contacts();
create function public.my_vacant_contacts()
returns table (
  apartment_id uuid,
  area text,
  state text,
  apartment_type text,
  yearly_rent numeric,
  whatsapp text,
  contacted_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.area::text, a.state::text, a.apartment_type::text, a.yearly_rent::numeric,
         (case when not p.is_suspended then a.whatsapp end)::text, c.created_at
  from public.vacant_contacts c
  join public.vacant_apartments a on a.id = c.apartment_id
  join public.profiles p on p.id = a.agent_id
  where c.requested_by = auth.uid()
  order by c.created_at desc
  limit 50;
$$;
revoke all on function public.my_vacant_contacts() from public, anon;
grant execute on function public.my_vacant_contacts() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Agent: post and manage
-- ---------------------------------------------------------------------------
create or replace function public.agent_check(p_need_id boolean default true)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found or p.user_type is distinct from 'agent' then
    raise exception 'This is only for agent accounts.';
  end if;
  if p.is_suspended then
    raise exception 'This account is not available.';
  end if;
  if p_need_id and not p.id_verified then
    raise exception 'Please verify your ID first. Agents can post once their ID is approved.';
  end if;
end;
$$;
revoke all on function public.agent_check(boolean) from public, anon, authenticated;

drop function if exists public.create_vacant(text, text, text, numeric, text, date, text);
create function public.create_vacant(
  p_type text, p_state text, p_area text, p_rent numeric,
  p_description text, p_available_from date, p_whatsapp text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_digits text;
  v_desc text := btrim(coalesce(p_description, ''));
  v_id uuid;
begin
  perform public.agent_check(true);

  if (select count(*) from public.vacant_apartments
       where agent_id = v_me and status in ('draft', 'pending', 'published', 'paused')) >= 10 then
    raise exception 'You can have up to 10 apartments at a time. Mark one as rented or delete it first.';
  end if;

  v_digits := regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g');
  if v_digits like '0%' then
    v_digits := '234' || substr(v_digits, 2);
  end if;
  if v_digits !~ '^234[0-9]{10}$' then
    raise exception 'Please enter a valid Nigerian WhatsApp number, for example 0803 123 4567.';
  end if;

  if v_desc ~* '(whatsapp|wa\.me|telegram|http|www\.|@)' or v_desc ~ '([0-9][ .-]?){9,}' then
    raise exception 'Please do not put phone numbers, links or emails in the description. Your WhatsApp number is shared safely when a group contacts you.';
  end if;

  insert into public.vacant_apartments
    (agent_id, apartment_type, state, area, yearly_rent, description, available_from, whatsapp)
  values
    (v_me, p_type, p_state, btrim(p_area), p_rent, v_desc, p_available_from, v_digits)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_vacant(text, text, text, numeric, text, date, text) from public, anon;
grant execute on function public.create_vacant(text, text, text, numeric, text, date, text) to authenticated;

drop function if exists public.add_vacant_media(uuid, text, text, text);
create function public.add_vacant_media(p_id uuid, p_kind text, p_category text, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  perform public.agent_check(true);
  if not exists (
    select 1 from public.vacant_apartments a
    where a.id = p_id and a.agent_id = v_me and a.status = 'draft'
  ) then
    raise exception 'Apartment not found.';
  end if;
  if p_path is null or split_part(p_path, '/', 1) <> v_me::text then
    raise exception 'That file does not belong to you.';
  end if;
  if (select count(*) from public.vacant_media where apartment_id = p_id) >= 12 then
    raise exception 'You can add up to 12 photos and videos.';
  end if;
  insert into public.vacant_media (apartment_id, kind, category, path)
  values (p_id, p_kind, p_category, p_path);
end;
$$;
revoke all on function public.add_vacant_media(uuid, text, text, text) from public, anon;
grant execute on function public.add_vacant_media(uuid, text, text, text) to authenticated;

-- Finish posting: trusted agents go live at once, a first apartment waits for an admin
drop function if exists public.submit_vacant(uuid);
create function public.submit_vacant(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  a public.vacant_apartments%rowtype;
  v_trusted boolean;
  v_new text;
  r record;
begin
  perform public.agent_check(true);
  select * into a from public.vacant_apartments where id = p_id and agent_id = v_me for update;
  if not found or a.status <> 'draft' then
    raise exception 'Apartment not found.';
  end if;
  if (select count(*) from public.vacant_media where apartment_id = p_id and kind = 'photo') < 3 then
    raise exception 'Please add at least 3 photos.';
  end if;

  v_trusted := exists (
    select 1 from public.vacant_apartments x where x.agent_id = v_me and x.approved_at is not null
  );
  if v_trusted then
    v_new := 'published';
    update public.vacant_apartments
       set status = 'published', approved_at = now(), last_confirmed_at = now() where id = p_id;
  else
    v_new := 'pending';
    update public.vacant_apartments set status = 'pending' where id = p_id;
    for r in select pr.id as admin_id from public.profiles pr where pr.is_admin loop
      perform public.group_notify(
        r.admin_id, 'vacant_pending',
        'An agent posted a first vacant apartment. It is waiting for your check.',
        '/admin/vacant'
      );
    end loop;
  end if;
  return v_new;
end;
$$;
revoke all on function public.submit_vacant(uuid) from public, anon;
grant execute on function public.submit_vacant(uuid) to authenticated;

-- published, paused or rented. Rejected and never-approved apartments cannot be pushed live this way.
drop function if exists public.set_vacant_status(uuid, text);
create function public.set_vacant_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  perform public.agent_check(true);
  if p_status not in ('published', 'paused', 'rented') then
    raise exception 'Not allowed.';
  end if;
  update public.vacant_apartments
     set status = p_status,
         last_confirmed_at = case when p_status = 'published' then now() else last_confirmed_at end
   where id = p_id
     and agent_id = v_me
     and approved_at is not null
     and status in ('published', 'paused', 'rented');
  if not found then
    raise exception 'Apartment not found, or it is still waiting for approval.';
  end if;
end;
$$;
revoke all on function public.set_vacant_status(uuid, text) from public, anon;
grant execute on function public.set_vacant_status(uuid, text) to authenticated;

drop function if exists public.delete_vacant(uuid);
create function public.delete_vacant(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.agent_check(false);
  delete from public.vacant_apartments where id = p_id and agent_id = auth.uid();
  if not found then
    raise exception 'Apartment not found.';
  end if;
end;
$$;
revoke all on function public.delete_vacant(uuid) from public, anon;
grant execute on function public.delete_vacant(uuid) to authenticated;

drop function if exists public.my_vacant();
create function public.my_vacant()
returns table (
  id uuid,
  apartment_type text,
  state text,
  area text,
  yearly_rent numeric,
  status text,
  admin_note text,
  approved boolean,
  stale boolean,
  cover_path text,
  contact_count int,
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
    a.id,
    a.apartment_type::text,
    a.state::text,
    a.area::text,
    a.yearly_rent::numeric,
    a.status::text,
    a.admin_note::text,
    (a.approved_at is not null),
    (a.status = 'published' and a.last_confirmed_at < now() - interval '30 days'),
    (select m.path::text from public.vacant_media m
      where m.apartment_id = a.id and m.kind = 'photo'
      order by (m.category = 'living_room') desc, m.created_at limit 1),
    (select count(*)::int from public.vacant_contacts c where c.apartment_id = a.id),
    a.created_at
  from public.vacant_apartments a
  where a.agent_id = auth.uid()
  order by a.created_at desc;
end;
$$;
revoke all on function public.my_vacant() from public, anon;
grant execute on function public.my_vacant() to authenticated;

-- Asks that came in (the agent sees the group, never their WhatsApp link)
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
  asker_first_name text,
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
    (select count(*)::int from public.group_members m where m.group_id = c.group_id),
    g.gender::text,
    g.total_rent::numeric,
    split_part(p.full_name, ' ', 1)::text,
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

-- ---------------------------------------------------------------------------
-- 7. Admin
-- ---------------------------------------------------------------------------
drop function if exists public.admin_list_vacant(text);
create function public.admin_list_vacant(p_status text default 'pending')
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
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb) into v
  from (
    select
      a.id, a.agent_id, p.full_name as agent_name, p.id_verified as agent_id_verified,
      a.apartment_type, a.state, a.area, a.yearly_rent, a.description, a.available_from,
      a.whatsapp, a.status, a.admin_note, a.created_at,
      (select count(*) from public.vacant_contacts c where c.apartment_id = a.id) as contact_count,
      coalesce((
        select jsonb_agg(jsonb_build_object('kind', m.kind, 'category', m.category, 'path', m.path)
                         order by m.created_at)
        from public.vacant_media m where m.apartment_id = a.id
      ), '[]'::jsonb) as media
    from public.vacant_apartments a
    join public.profiles p on p.id = a.agent_id
    where (p_status = 'all' and a.status <> 'draft') or a.status = p_status
    order by a.created_at desc
    limit 200
  ) x;
  return v;
end;
$$;
revoke all on function public.admin_list_vacant(text) from public, anon;
grant execute on function public.admin_list_vacant(text) to authenticated;

drop function if exists public.admin_review_vacant(uuid, boolean, text);
create function public.admin_review_vacant(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  a public.vacant_apartments%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select * into a from public.vacant_apartments where id = p_id for update;
  if not found or a.status not in ('pending', 'published') then
    raise exception 'Apartment not found, or not waiting for a check.';
  end if;

  if p_approve then
    update public.vacant_apartments
       set status = 'published', approved_at = coalesce(approved_at, now()), approved_by = auth.uid(),
           admin_note = null, last_confirmed_at = now()
     where id = p_id;
    perform public.group_notify(
      a.agent_id, 'vacant_approved',
      'Your vacant apartment in ' || a.area || ' is approved and live. Your next apartments will go live straight away.',
      '/agent'
    );
  else
    update public.vacant_apartments
       set status = 'rejected', admin_note = v_note
     where id = p_id;
    perform public.group_notify(
      a.agent_id, 'vacant_rejected',
      case when v_note is not null
        then 'Your vacant apartment in ' || a.area || ' was not approved. Reason: ' || v_note
        else 'Your vacant apartment in ' || a.area || ' was not approved.' end,
      '/agent'
    );
  end if;
end;
$$;
revoke all on function public.admin_review_vacant(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_vacant(uuid, boolean, text) to authenticated;