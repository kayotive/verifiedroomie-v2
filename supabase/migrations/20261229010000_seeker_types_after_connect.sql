-- Apartment types between seekers are revealed only after a connection (29 Dec 2026). Safe to run more than once.
--  * Find a roommate (browse) no longer sends looking_types at all.
--  * my_roommate_requests sends looking_types only for ACCEPTED requests; waiting, sent and declined get null.
--  * Owners are unaffected: they never received it. Run AFTER 20261228110000_seekers_see_apartment_types.sql.

drop function if exists public.list_roommates(text, text, int, int);
drop function if exists public.list_roommates(text, text, text, int, int);
create function public.list_roommates(
  p_state text default null,
  p_area text default null,
  p_gender text default null,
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
  v_type text;
  v_state text;
  v jsonb;
  v_total int;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select p.user_type, p.looking_state into v_type, v_state
    from public.profiles p where p.id = v_me and not p.is_suspended;
  if not found or v_type is distinct from 'seeker' then
    return jsonb_build_object('total', 0, 'people', '[]'::jsonb);
  end if;

  select count(*)::int into v_total
    from public.profiles p
   where p.user_type = 'seeker' and p.visible_to_seekers
     and p.photo_status is distinct from 'flagged'
     and not p.is_suspended and not coalesce(p.is_paused, false)
     and p.id <> v_me
     and not coalesce(p.is_admin, false)
     and coalesce(p.last_active_at, p.created_at) > now() - interval '90 days'
     and (p_gender is null or p_gender = '' or p.gender = p_gender)
     and (p_state is null or p_state = '' or p.looking_state = p_state)
     and (p_area is null or p_area = '' or p.looking_area = p_area or p.looking_area is null)
     and not public.blocked_between(p.id, v_me)
     and not exists (select 1 from public.roommate_requests r
                      where r.status = 'declined'
                        and ((r.requester_id = v_me and r.receiver_id = p.id)
                          or (r.requester_id = p.id and r.receiver_id = v_me)));

  select coalesce(jsonb_agg(x.j order by x.o1 desc, x.o2 desc), '[]'::jsonb) into v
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
      (p.looking_state is not distinct from v_state) as o1,
      p.created_at as o2
    from public.profiles p
   where p.user_type = 'seeker' and p.visible_to_seekers
     and p.photo_status is distinct from 'flagged'
     and not p.is_suspended and not coalesce(p.is_paused, false)
     and p.id <> v_me
     and not coalesce(p.is_admin, false)
     and coalesce(p.last_active_at, p.created_at) > now() - interval '90 days'
     and (p_gender is null or p_gender = '' or p.gender = p_gender)
     and (p_state is null or p_state = '' or p.looking_state = p_state)
     and (p_area is null or p_area = '' or p.looking_area = p_area or p.looking_area is null)
     and not public.blocked_between(p.id, v_me)
     and not exists (select 1 from public.roommate_requests r
                      where r.status = 'declined'
                        and ((r.requester_id = v_me and r.receiver_id = p.id)
                          or (r.requester_id = p.id and r.receiver_id = v_me)))
   order by (p.looking_state is not distinct from v_state) desc, p.created_at desc
   limit greatest(1, least(coalesce(p_limit, 12), 50))
  offset greatest(0, coalesce(p_offset, 0))
  ) x;

  return jsonb_build_object('total', v_total, 'people', v);
end;
$$;
revoke all on function public.list_roommates(text, text, text, int, int) from public, anon;
grant execute on function public.list_roommates(text, text, text, int, int) to authenticated;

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
           -- Apartment types are shown to the other seeker only AFTER the request is accepted
           'looking_types', case when r.status = 'accepted' then coalesce(to_jsonb(o.looking_types), '[]'::jsonb) end,
           -- The phone number only exists in the answer once both sides have agreed
           'phone', case when r.status = 'accepted'
                         then (select d.phone from public.private_details d where d.id = o.id) end,
           -- The reason goes only to the person who sent the request
           'decline_reason', case when r.status = 'declined' and r.requester_id = v_me
                                  then r.decline_reason end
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
