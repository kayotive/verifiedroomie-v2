-- Groups: the WhatsApp group link is now optional (23 Dec 2026). Safe to run more than once.
-- The leader sees the WhatsApp number of each member they accept. If the leader allows it, accepted members see the LEADER's number.
-- Members never see each other's numbers.

begin;

alter table public.search_groups add column if not exists share_leader_number boolean not null default true;

-- Turns a typed Nigerian number into WhatsApp digits (2348012345678), or null if it does not look right
create or replace function public.wa_digits(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when x.d ~ '^234[0-9]{10}$' then x.d
           when x.d ~ '^0[0-9]{10}$' then '234' || substr(x.d, 2)
           when x.d ~ '^[0-9]{10}$' then '234' || x.d
           else null
         end
    from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x;
$$;
revoke all on function public.wa_digits(text) from public, anon, authenticated;

drop function if exists public.create_group(text, text, text, numeric, int, text, text);
drop function if exists public.create_group(text, text, text, numeric, int, text, text, boolean);
create function public.create_group(
  p_state text,
  p_area text,
  p_type text,
  p_total_rent numeric,
  p_people_needed int,
  p_about text,
  p_link text default null,
  p_share_number boolean default true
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
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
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
  if v_link is not null and v_link !~* '^https://chat\.whatsapp\.com/[A-Za-z0-9_-]{15,40}(\?[A-Za-z0-9=&_%.-]{0,80})?$' then
    raise exception 'That does not look like a WhatsApp group invite link (it starts with https://chat.whatsapp.com/).';
  end if;

  insert into public.search_groups
    (owner_id, state, area, apartment_type, total_rent, people_needed, gender, about, share_leader_number)
  values
    (v_me, p_state, v_area, p_type, p_total_rent, p_people_needed, v_gender, v_about, coalesce(p_share_number, true))
  returning id into v_id;

  if v_link is not null then
    insert into public.group_links (group_id, whatsapp_link) values (v_id, v_link);
  end if;
  insert into public.group_members (group_id, user_id, role) values (v_id, v_me, 'owner');

  return v_id;
end;
$$;
revoke all on function public.create_group(text, text, text, numeric, int, text, text, boolean) from public, anon;
grant execute on function public.create_group(text, text, text, numeric, int, text, text, boolean) to authenticated;

drop function if exists public.update_group(uuid, text, numeric, int, text, text);
drop function if exists public.update_group(uuid, text, numeric, int, text, text, boolean);
create function public.update_group(
  p_group uuid,
  p_type text,
  p_total_rent numeric,
  p_people_needed int,
  p_about text,
  p_link text default null,
  p_share_number boolean default null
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
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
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
  if v_link is not null and v_link !~* '^https://chat\.whatsapp\.com/[A-Za-z0-9_-]{15,40}(\?[A-Za-z0-9=&_%.-]{0,80})?$' then
    raise exception 'That does not look like a WhatsApp group invite link (it starts with https://chat.whatsapp.com/).';
  end if;

  update public.search_groups
     set apartment_type = p_type,
         total_rent = p_total_rent,
         people_needed = p_people_needed,
         about = v_about,
         share_leader_number = coalesce(p_share_number, share_leader_number),
         last_refreshed_at = now()
   where id = g.id;

  -- A blank link leaves the current one as it is
  if v_link is not null then
    insert into public.group_links (group_id, whatsapp_link) values (g.id, v_link)
    on conflict (group_id) do update set whatsapp_link = excluded.whatsapp_link;
  end if;

  perform public.refresh_group_status(g.id);
end;
$$;
revoke all on function public.update_group(uuid, text, numeric, int, text, text, boolean) from public, anon;
grant execute on function public.update_group(uuid, text, numeric, int, text, text, boolean) to authenticated;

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
  v_leader_wa text;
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
           'photo_status', p.photo_status,
           'whatsapp', case when v_role = 'owner' and m.role = 'member' and not p.is_suspended
                            then public.wa_digits(pd.phone) end
         ) order by m.joined_at), '[]'::jsonb)
    into v_members
    from public.group_members m
    join public.profiles p on p.id = m.user_id
    left join public.private_details pd on pd.id = p.id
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

  -- If the leader allowed it, an accepted member may see the LEADER's WhatsApp number.
  -- Members never see each other's numbers.
  if v_role = 'member' and g.share_leader_number then
    select public.wa_digits(pd.phone)
      into v_leader_wa
      from public.private_details pd
      join public.profiles op on op.id = pd.id
     where pd.id = g.owner_id and not op.is_suspended;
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
    'has_link', (v_link is not null),
    'share_leader_number', case when v_role = 'owner' or v_admin then g.share_leader_number else null end,
    'leader_whatsapp', v_leader_wa,
    'viewer_is_admin', v_admin
  );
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
  v_has_link boolean;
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

  v_has_link := exists (select 1 from public.group_links l where l.group_id = g.id);
  perform public.group_notify(
    r.seeker_id, 'group_request_accepted',
    coalesce(nullif(v_owner_name, ''), 'The group owner') || ' accepted you into their group. ' ||
      case
        when v_has_link then 'The WhatsApp link is on the group page.'
        when g.share_leader_number then 'The group chat is not ready yet. The leader''s WhatsApp number is on the group page, so you can message them.'
        else 'The group chat is not ready yet. The leader will add it soon.'
      end,
    '/groups/' || g.id::text
  );

  -- First person accepted and there is still no group chat: remind the leader once
  if not v_has_link and v_count = 1 then
    perform public.group_notify(
      v_me, 'group_chat_reminder',
      'Your first person has joined your group. Create your WhatsApp group now and paste its invite link on your group page, so everyone can chat together.',
      '/groups/' || g.id::text
    );
  end if;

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

commit;
