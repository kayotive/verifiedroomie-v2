-- "This is not true" for a group marked as housed (10 Dec 2026)
-- A member (not the leader) can tell us, with one tap, that the leader said the group found a place but it did
-- not. It lands in the admin inbox. One report per person per group, within the 7 days the past group card shows.
-- Safe to run more than once.

create or replace function public.report_group_not_housed(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  g public.search_groups%rowtype;
  v_role text;
  v_name text;
  v_leader text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into g from public.search_groups s where s.id = p_group;
  select h.role into v_role from public.group_history h where h.group_id = p_group and h.user_id = v_me;
  if not found or g.id is null or g.status <> 'housed' or g.last_refreshed_at <= now() - interval '7 days' then
    raise exception 'This group could not be found.';
  end if;
  if v_role = 'owner' then
    raise exception 'You started this group, so you cannot report it.';
  end if;
  if exists (
    select 1 from public.messages m
     where m.user_id = v_me and m.page = '/groups/' || p_group::text and m.topic = 'other'
       and m.message like 'Group marked as housed, member says not true.%'
  ) then
    raise exception 'You already told us about this group. Our team will look into it.';
  end if;

  select split_part(p.full_name, ' ', 1) into v_name from public.profiles p where p.id = v_me;
  select split_part(p.full_name, ' ', 1) into v_leader from public.profiles p where p.id = g.owner_id;

  insert into public.messages (kind, topic, name, message, user_id, page)
  values (
    'contact', 'other', v_name,
    'Group marked as housed, member says not true. Member: ' || coalesce(v_name, '?') ||
    '. Group leader: ' || coalesce(v_leader, '?') || '. Group id: ' || p_group::text ||
    '. Please look at the group and the leader (admin: People, then the leader''s page).',
    v_me, '/groups/' || p_group::text
  );
end;
$$;
revoke all on function public.report_group_not_housed(uuid) from public, anon;
grant execute on function public.report_group_not_housed(uuid) to authenticated;
