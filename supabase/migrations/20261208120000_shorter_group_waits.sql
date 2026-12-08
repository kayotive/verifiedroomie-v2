-- Looking Together: shorter waiting times, by request (8 Dec 2026)
--  * A group's past-group card (housemates and the WhatsApp chat) stays for 7 days after the group ends, not 30.
--  * A full group's owner gets the reminder to mark it housed or close it after 7 days of being full, then every
--    7 days (it was 14).
-- Safe to run more than once. It only replaces three functions; no data is changed.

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
        'Congratulations! Your group has found a place. You can still see your housemates and your WhatsApp chat on your past group card for 7 days.',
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


-- A person's ended groups from the last 7 days (newest first, at most 3)
create or replace function public.my_past_groups()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_out jsonb;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select coalesce(jsonb_agg(x.item order by x.ended_at desc), '[]'::jsonb)
    into v_out
    from (
      select
        g.last_refreshed_at as ended_at,
        jsonb_build_object(
          'id', g.id,
          'state', g.state,
          'area', g.area,
          'apartment_type', g.apartment_type,
          'gender', g.gender,
          'people_needed', g.people_needed,
          'total_rent', g.total_rent,
          'per_person', round(g.total_rent / g.people_needed),
          'status', g.status,
          'closed_by_admin', g.closed_by_admin,
          'ended_at', g.last_refreshed_at,
          'days_left', greatest(0, 7 - floor(extract(epoch from (now() - g.last_refreshed_at)) / 86400))::int,
          'my_role', h.role,
          'link', case
                    when g.closed_by_admin then null
                    else (select l.whatsapp_link from public.group_links l where l.group_id = g.id)
                  end,
          'members', (
            select coalesce(jsonb_agg(jsonb_build_object(
                     'user_id', p.id,
                     'role', h2.role,
                     'first_name', split_part(p.full_name, ' ', 1),
                     'age', case when p.birth_year is null then null
                                 else extract(year from now())::int - p.birth_year end,
                     'gender', p.gender,
                     'occupation', p.occupation,
                     'avatar_url', p.avatar_url
                   ) order by h2.joined_at nulls last), '[]'::jsonb)
              from public.group_history h2
              join public.profiles p on p.id = h2.user_id
             where h2.group_id = g.id
               and not public.blocked_between(v_me, h2.user_id)
          )
        ) as item
      from public.group_history h
      join public.search_groups g on g.id = h.group_id
     where h.user_id = v_me
       and g.status in ('housed', 'closed')
       and g.last_refreshed_at > now() - interval '7 days'
     order by g.last_refreshed_at desc
     limit 3
    ) x;

  return v_out;
end;
$$;
revoke all on function public.my_past_groups() from public, anon;
grant execute on function public.my_past_groups() to authenticated;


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
       and g.full_since < now() - interval '7 days'
       and (g.last_full_reminder_at is null or g.last_full_reminder_at < now() - interval '7 days')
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
