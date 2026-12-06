-- Looking Together: admin tools for full groups that nobody closes
--  1. remembers since when a group has been full
--  2. admin list now also shows the apartment type, "full since" and who closed an ended group
--  3. admin can send the owner a reminder (once a day at most)
--  4. every day, a full group that has been full for 14 days gets an automatic reminder (then every 14 days)
-- Safe to run more than once.

alter table public.search_groups add column if not exists full_since timestamptz;
alter table public.search_groups add column if not exists last_full_reminder_at timestamptz;

-- Groups that are full right now start counting from today
update public.search_groups set full_since = now() where status = 'full' and full_since is null;

-- Same as before, but it also notes when a group became full (and forgets it when a place frees up)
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
    update public.search_groups
       set status = v_new,
           full_since = case when v_new = 'full' then coalesce(g.full_since, now()) else null end
     where id = p_group;
  end if;
end;
$$;
revoke all on function public.refresh_group_status(uuid) from public, anon, authenticated;

-- Admin list: a few more columns
drop function if exists public.admin_list_groups();
create function public.admin_list_groups()
returns table (
  id uuid,
  owner_id uuid,
  owner_name text,
  state text,
  area text,
  apartment_type text,
  gender text,
  status text,
  admin_hidden boolean,
  closed_by_admin boolean,
  people_needed int,
  member_count int,
  pending_count int,
  created_at timestamptz,
  full_since timestamptz,
  last_full_reminder_at timestamptz,
  ended_at timestamptz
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
    g.apartment_type::text,
    g.gender::text,
    g.status::text,
    g.admin_hidden,
    coalesce(g.closed_by_admin, false),
    g.people_needed::int,
    (select count(*)::int from public.group_members m where m.group_id = g.id),
    (select count(*)::int from public.group_requests q where q.group_id = g.id and q.status = 'pending'),
    g.created_at::timestamptz,
    g.full_since::timestamptz,
    g.last_full_reminder_at::timestamptz,
    (case when g.status in ('housed', 'closed') then g.last_refreshed_at else null end)::timestamptz
  from public.search_groups g
  join public.profiles o on o.id = g.owner_id
  order by g.created_at desc
  limit 500;
end;
$$;
revoke all on function public.admin_list_groups() from public, anon;
grant execute on function public.admin_list_groups() to authenticated;

-- Admin: ask the owner of a full group to close it or mark it housed
create or replace function public.admin_remind_group(p_group uuid)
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
  if g.last_full_reminder_at is not null and g.last_full_reminder_at > now() - interval '1 day' then
    raise exception 'A reminder was already sent in the last 24 hours.';
  end if;

  update public.search_groups set last_full_reminder_at = now() where id = g.id;
  perform public.group_notify(
    g.owner_id, 'group_full_reminder',
    'Is your group still looking? If you have found a place, or you no longer need this group on VerifiedRoomie, please mark it as housed or close it. That frees you and your members to use the app again.',
    '/groups/' || g.id::text
  );
end;
$$;
revoke all on function public.admin_remind_group(uuid) from public, anon;
grant execute on function public.admin_remind_group(uuid) to authenticated;

-- Every day: a group that has been full for 14 days gets a gentle reminder (then every 14 days)
create or replace function public.remind_full_groups()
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
     where g.status = 'full'
       and g.admin_hidden = false
       and g.full_since < now() - interval '14 days'
       and (g.last_full_reminder_at is null or g.last_full_reminder_at < now() - interval '14 days')
       for update
  loop
    update public.search_groups set last_full_reminder_at = now() where id = r.group_id;
    perform public.group_notify(
      r.owner_id, 'group_full_reminder',
      'Your group has been full for a while. If you have found a place, or you no longer need this group on VerifiedRoomie, please mark it as housed or close it. That frees you and your members to use the app again.',
      '/groups/' || r.group_id::text
    );
  end loop;
end;
$$;
revoke all on function public.remind_full_groups() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('remind-full-groups', '30 3 * * *', 'select public.remind_full_groups()');
exception when others then
  raise notice 'The automatic reminder job could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;