-- Decline with an optional reason (28 Dec 2026). Safe to run more than once.
--  * The person who gets a request can accept, or decline and (if they want) say why.
--  * Works for owner <-> seeker requests and seeker <-> seeker roommate requests.
--  * Only the person who SENT the request sees the reason (in the app and in the email). Never other users.
--  * The reason is short (200 characters at most), with no numbers, links or contact details.
--  * Nothing else changes: a decline still is not refunded and the two people still stay hidden from each other.

-- 1. Where the reason is kept
alter table public.connections       add column if not exists decline_reason text;
alter table public.roommate_requests add column if not exists decline_reason text;
alter table public.notifications     add column if not exists detail text;

-- 2. One place that checks and cleans a reason
create or replace function public.clean_decline_reason(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), '');
begin
  if v is null then
    return null;
  end if;
  if char_length(v) > 200 then
    raise exception 'Please keep the reason to 200 characters or less.';
  end if;
  if v ~ '[0-9]' then
    raise exception 'Please do not put numbers or phone numbers in the reason.';
  end if;
  if v ~* '(https?:|www\.|\.com|\.ng\M|\.net|\.org|@|whatsapp|telegram|instagram|snapchat|facebook|tiktok)' then
    raise exception 'Please do not put links or contact details in the reason.';
  end if;
  return v;
end;
$$;
revoke all on function public.clean_decline_reason(text) from public, anon, authenticated;

-- 3. The reason can only be written by the functions below, never straight from the browser
create or replace function public.connection_reason_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.decline_reason is distinct from old.decline_reason and current_user in ('authenticated', 'anon') then
    raise exception 'This request cannot be changed.';
  end if;
  return new;
end;
$$;
drop trigger if exists connection_reason_guard_trg on public.connections;
create trigger connection_reason_guard_trg
  before update of decline_reason on public.connections
  for each row execute function public.connection_reason_guard();

-- 4. Owner <-> seeker: decline with an optional reason
drop function if exists public.decline_connection(uuid, text);
create function public.decline_connection(p_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  c public.connections%rowtype;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  select * into c from public.connections x
   where x.id = p_id and x.receiver_id = v_me for update;
  if not found or c.status <> 'pending' then
    raise exception 'This request could not be found or was already answered.';
  end if;
  update public.connections
     set status = 'rejected', decline_reason = public.clean_decline_reason(p_reason)
   where id = c.id;
end;
$$;
revoke all on function public.decline_connection(uuid, text) from public, anon;
grant execute on function public.decline_connection(uuid, text) to authenticated;

-- 5. The "declined" notice now carries the reason (everything else in this function is unchanged)
create or replace function public.notify_connection_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' then
    select split_part(full_name, ' ', 1) into v_name
      from public.profiles where id = new.requester_id;
    insert into public.notifications (user_id, kind, message, link)
    values (
      new.receiver_id,
      'request_received',
      coalesce(nullif(v_name, ''), 'Someone') || ' sent you a connection request.',
      '/requests'
    );
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    select split_part(full_name, ' ', 1) into v_name
      from public.profiles where id = new.receiver_id;
    if new.status = 'accepted' then
      insert into public.notifications (user_id, kind, message, link)
      values (
        new.requester_id,
        'request_accepted',
        coalesce(nullif(v_name, ''), 'Someone')
          || ' accepted your connection request. Their phone number is now on your Requests page.',
        '/requests'
      );
    elsif new.status = 'rejected' then
      insert into public.notifications (user_id, kind, message, link, detail)
      values (
        new.requester_id,
        'request_declined',
        coalesce(nullif(v_name, ''), 'Someone') || ' declined your connection request.',
        '/requests',
        new.decline_reason
      );
    end if;
  end if;
  return new;
end;
$$;

-- 6. Seeker <-> seeker: the same, with an optional reason
drop function if exists public.respond_roommate_request(uuid, boolean);
drop function if exists public.respond_roommate_request(uuid, boolean, text);
create function public.respond_roommate_request(p_id uuid, p_accept boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  r public.roommate_requests%rowtype;
  v_name text;
  v_reason text;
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
    v_reason := public.clean_decline_reason(p_reason);
    update public.roommate_requests
       set status = 'declined', responded_at = now(), decline_reason = v_reason
     where id = r.id;
    insert into public.notifications (user_id, kind, message, link, detail)
    values (
      r.requester_id, 'roommate_request_declined',
      coalesce(nullif(v_name, ''), 'Someone') || ' declined your roommate request.',
      '/roommates', v_reason
    );
  end if;
end;
$$;
revoke all on function public.respond_roommate_request(uuid, boolean, text) from public, anon;
grant execute on function public.respond_roommate_request(uuid, boolean, text) to authenticated;

-- 7. My roommate requests: the person who sent a declined request also gets the reason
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
