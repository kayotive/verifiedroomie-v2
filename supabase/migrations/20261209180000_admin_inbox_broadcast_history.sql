-- Admin tools round 3
--  1. Action history now also records ID approvals and rejections, suspensions and reinstatements,
--     appeal decisions and broadcasts. It is recorded by the database itself, so nothing can be forgotten.
--  2. "Who left or was removed": admin_group_departures.
--  3. Broadcast tool: tell everyone (or seekers, owners, agents) about pricing, downtime and so on.
--  4. Messages inbox: contact messages, feedback and appeals get a status (new, in progress, done).
--     Reinstating a person closes their open appeals by itself.
--  5. After a leader takes a Connect Point back, the agent's WhatsApp number is hidden from that leader.
-- Safe to run more than once. Nothing is deleted from your data by running this file.

-- ---------------------------------------------------------------------------
-- Admin log (ID decisions, suspensions, appeals, broadcasts)
-- ---------------------------------------------------------------------------
create table if not exists public.admin_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  admin_id uuid,
  person_id uuid,
  kind text not null,
  place text,
  reason text
);
create index if not exists admin_log_person_idx on public.admin_log (person_id, at desc);
alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Messages inbox: make sure the table exists, then add a status to it
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  kind text,
  topic text,
  name text,
  email text,
  message text,
  user_id uuid,
  page text,
  user_agent text,
  ip text,
  created_at timestamptz not null default now()
);
alter table public.messages add column if not exists status text not null default 'new';
alter table public.messages add column if not exists handled_by uuid;
alter table public.messages add column if not exists handled_at timestamptz;
alter table public.messages add column if not exists admin_note text;
do $$
begin
  alter table public.messages add constraint messages_status_check check (status in ('new', 'in_progress', 'done'));
exception when duplicate_object then null;
end $$;
create index if not exists messages_status_idx on public.messages (status, created_at);
-- Only the server (service key) and the admin functions below touch this table
alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Triggers that write the log by themselves
-- ---------------------------------------------------------------------------
create or replace function public.log_id_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    insert into public.admin_log (admin_id, person_id, kind, reason)
    values (coalesce(new.reviewed_by, auth.uid()), new.user_id,
            case new.status when 'approved' then 'id_approved' else 'id_rejected' end,
            nullif(btrim(coalesce(new.admin_note, '')), ''));
  end if;
  return new;
end;
$$;
drop trigger if exists log_id_decision on public.id_verifications;
create trigger log_id_decision after update of status on public.id_verifications
  for each row execute function public.log_id_decision();

create or replace function public.log_suspension()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(old.is_suspended, false) is distinct from coalesce(new.is_suspended, false) then
    insert into public.admin_log (admin_id, person_id, kind, reason)
    values (auth.uid(), new.id,
            case when coalesce(new.is_suspended, false) then 'suspended' else 'reinstated' end,
            case when coalesce(new.is_suspended, false) then nullif(btrim(coalesce(new.suspended_reason, '')), '') end);
    -- Reinstating a person closes their open appeals by itself
    if not coalesce(new.is_suspended, false) then
      update public.messages
         set status = 'done', handled_by = auth.uid(), handled_at = now(),
             admin_note = coalesce(admin_note, 'Closed automatically: the account was reinstated.')
       where user_id = new.id and topic = 'appeal' and status <> 'done';
    end if;
  elsif coalesce(new.is_suspended, false)
        and new.suspended_reason is distinct from old.suspended_reason then
    -- The reason is saved a moment after the suspension, so attach it to that log line
    update public.admin_log
       set reason = nullif(btrim(coalesce(new.suspended_reason, '')), '')
     where id = (select l.id from public.admin_log l
                  where l.person_id = new.id and l.kind = 'suspended' and l.at > now() - interval '10 minutes'
                  order by l.at desc limit 1);
  end if;
  return new;
end;
$$;
drop trigger if exists log_suspension on public.profiles;
create trigger log_suspension after update of is_suspended, suspended_reason on public.profiles
  for each row execute function public.log_suspension();

-- ---------------------------------------------------------------------------
-- Action history, now with the new kinds
-- ---------------------------------------------------------------------------
drop function if exists public.admin_action_history(text, uuid, int);
create function public.admin_action_history(p_filter text default 'all', p_person uuid default null, p_limit int default 200)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.at desc), '[]'::jsonb) into v
  from (
    select * from (
      select a.created_at as at,
             case a.action when 'removed' then 'listing_removed' else 'listing_proof_requested' end as kind,
             'listings' as grp, a.admin_id, a.owner_id as person_id, a.area as place, a.reason
        from public.admin_listing_actions a
      union all
      select a.created_at,
             case a.action when 'rejected' then 'vacant_rejected' when 'rented' then 'vacant_rented'
                           else 'vacant_proof_requested' end,
             'apartments', a.admin_id, a.agent_id, va.area, a.reason
        from public.admin_vacant_actions a
        left join public.vacant_apartments va on va.id = a.apartment_id
      union all
      select pay.paid_at, 'points_credited', 'payments', pay.credited_by, pay.user_id,
             pay.points || ' points', pay.credit_note
        from public.payments pay
       where pay.credited_by is not null
      union all
      select l.at, l.kind,
             case when l.kind = 'broadcast_sent' then 'announcements' else 'people' end,
             l.admin_id, l.person_id, l.place, l.reason
        from public.admin_log l
    ) h
    where (p_person is null or h.person_id = p_person)
      and (coalesce(p_filter, 'all') = 'all' or h.grp = p_filter)
    order by h.at desc
    limit least(greatest(coalesce(p_limit, 200), 1), 500)
  ) y
  cross join lateral (
    select y.at, y.kind, y.grp, y.person_id, y.place, y.reason,
           (select pr.full_name from public.profiles pr where pr.id = y.admin_id) as admin_name,
           (select pr.full_name from public.profiles pr where pr.id = y.person_id) as person_name
  ) x;
  return v;
end;
$$;
revoke all on function public.admin_action_history(text, uuid, int) from public, anon;
grant execute on function public.admin_action_history(text, uuid, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Messages inbox
-- ---------------------------------------------------------------------------
drop function if exists public.admin_inbox(text, text, int);
create function public.admin_inbox(p_status text default 'open', p_kind text default 'all', p_limit int default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id::text, 'kind', m.kind, 'topic', m.topic, 'name', m.name, 'email', m.email,
           'message', m.message, 'page', m.page, 'created_at', m.created_at, 'status', m.status,
           'admin_note', m.admin_note, 'handled_at', m.handled_at,
           'handled_by_name', (select h.full_name from public.profiles h where h.id = m.handled_by),
           'user_id', m.user_id,
           'user_name', (select pr.full_name from public.profiles pr where pr.id = m.user_id),
           'user_suspended', coalesce((select pr.is_suspended from public.profiles pr where pr.id = m.user_id), false),
           'is_appeal', (m.topic = 'appeal')
         ) order by (case when m.status = 'done' then 1 else 0 end),
                    (case when m.topic = 'appeal' then 0 else 1 end),
                    (case when m.status = 'done' then -extract(epoch from m.created_at) else extract(epoch from m.created_at) end)
       ), '[]'::jsonb) into v
  from (
    select * from public.messages x
     where (case coalesce(p_status, 'open')
              when 'open' then x.status in ('new', 'in_progress')
              when 'all' then true
              else x.status = p_status end)
       and (case coalesce(p_kind, 'all')
              when 'all' then true
              when 'appeal' then x.topic = 'appeal'
              else x.kind = p_kind and coalesce(x.topic, '') <> 'appeal' end)
     order by x.created_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 300)
  ) m;
  return v;
end;
$$;
revoke all on function public.admin_inbox(text, text, int) from public, anon;
grant execute on function public.admin_inbox(text, text, int) to authenticated;

drop function if exists public.admin_inbox_counts();
create function public.admin_inbox_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  return jsonb_build_object(
    'new', (select count(*) from public.messages where status = 'new'),
    'in_progress', (select count(*) from public.messages where status = 'in_progress'),
    'open', (select count(*) from public.messages where status in ('new', 'in_progress')),
    'appeals', (select count(*) from public.messages where status in ('new', 'in_progress') and topic = 'appeal')
  );
end;
$$;
revoke all on function public.admin_inbox_counts() from public, anon;
grant execute on function public.admin_inbox_counts() to authenticated;

drop function if exists public.admin_set_message_status(text, text, text);
create function public.admin_set_message_status(p_id text, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.messages;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_status not in ('new', 'in_progress', 'done') then
    raise exception 'That status is not valid.';
  end if;
  select * into m from public.messages where id::text = p_id;
  if not found then
    raise exception 'That message could not be found.';
  end if;
  update public.messages
     set status = p_status,
         handled_by = auth.uid(),
         handled_at = now(),
         admin_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), admin_note)
   where id = m.id;
  if p_status = 'done' and m.topic = 'appeal' and m.user_id is not null then
    insert into public.admin_log (admin_id, person_id, kind, reason)
    values (auth.uid(), m.user_id, 'appeal_closed', nullif(btrim(coalesce(p_note, '')), ''));
  end if;
end;
$$;
revoke all on function public.admin_set_message_status(text, text, text) from public, anon;
grant execute on function public.admin_set_message_status(text, text, text) to authenticated;

-- Used by "Reject appeal" on the reports page: closes the person's open appeals with a note
drop function if exists public.admin_close_appeals(uuid, text);
create function public.admin_close_appeals(p_user uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  update public.messages
     set status = 'done', handled_by = auth.uid(), handled_at = now(),
         admin_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), admin_note)
   where user_id = p_user and topic = 'appeal' and status <> 'done';
  get diagnostics n = row_count;
  if n > 0 then
    insert into public.admin_log (admin_id, person_id, kind, reason)
    values (auth.uid(), p_user, 'appeal_rejected', nullif(btrim(coalesce(p_note, '')), ''));
  end if;
end;
$$;
revoke all on function public.admin_close_appeals(uuid, text) from public, anon;
grant execute on function public.admin_close_appeals(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Who left or was removed
-- ---------------------------------------------------------------------------
drop function if exists public.admin_group_departures(uuid, uuid, text, text, int);
create function public.admin_group_departures(
  p_group uuid default null, p_person uuid default null, p_kind text default 'all',
  p_q text default null, p_limit int default 200)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
  q text := replace(replace(btrim(coalesce(p_q, '')), '%', ''), '_', '');
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'at', d.at, 'kind', d.kind, 'times_left', d.times_left,
           'person_id', d.user_id, 'person_name', pr.full_name,
           'group_id', g.id, 'state', g.state, 'area', g.area, 'apartment_type', g.apartment_type,
           'group_status', g.status, 'leader_id', g.owner_id, 'leader_name', lo.full_name,
           'back_in_group', exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = d.user_id)
         ) order by d.at desc), '[]'::jsonb) into v
  from (
    select * from public.group_departures x
     where (p_group is null or x.group_id = p_group)
       and (p_person is null or x.user_id = p_person)
       and (coalesce(p_kind, 'all') = 'all' or x.kind = p_kind)
     order by x.at desc
     limit least(greatest(coalesce(p_limit, 200), 1), 500)
  ) d
  join public.search_groups g on g.id = d.group_id
  left join public.profiles pr on pr.id = d.user_id
  left join public.profiles lo on lo.id = g.owner_id
  where q = '' or pr.full_name ilike '%' || q || '%' or lo.full_name ilike '%' || q || '%';
  return v;
end;
$$;
revoke all on function public.admin_group_departures(uuid, uuid, text, text, int) from public, anon;
grant execute on function public.admin_group_departures(uuid, uuid, text, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Broadcast
-- ---------------------------------------------------------------------------
create table if not exists public.admin_broadcasts (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid,
  audience text not null,
  message text not null,
  link text,
  recipients int not null default 0,
  also_email boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.admin_broadcasts enable row level security;
revoke all on public.admin_broadcasts from anon, authenticated;

drop function if exists public.admin_broadcast_preview(text);
create function public.admin_broadcast_preview(p_audience text)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  return (select count(*)::int from public.profiles p
           where not coalesce(p.is_suspended, false)
             and (p_audience = 'everyone' or p.user_type = case p_audience
                    when 'seekers' then 'seeker' when 'owners' then 'owner' when 'agents' then 'agent' end));
end;
$$;
revoke all on function public.admin_broadcast_preview(text) from public, anon;
grant execute on function public.admin_broadcast_preview(text) to authenticated;

drop function if exists public.admin_send_broadcast(text, text, text, boolean);
create function public.admin_send_broadcast(p_message text, p_audience text, p_link text default null, p_email boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  msg text := btrim(coalesce(p_message, ''));
  lnk text := nullif(btrim(coalesce(p_link, '')), '');
  n int;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_audience not in ('everyone', 'seekers', 'owners', 'agents') then
    raise exception 'Choose who should get the message.';
  end if;
  if char_length(msg) < 10 or char_length(msg) > 300 then
    raise exception 'Write between 10 and 300 characters.';
  end if;
  if lnk is not null and (left(lnk, 1) <> '/' or left(lnk, 2) = '//') then
    raise exception 'The link must be a page on this site, for example /feed.';
  end if;
  if (select count(*) from public.admin_broadcasts where created_at > now() - interval '24 hours') >= 3 then
    raise exception 'You already sent 3 announcements today. Please wait, so people are not flooded.';
  end if;
  n := public.admin_broadcast_preview(p_audience);
  if n = 0 then
    raise exception 'Nobody is in that group.';
  end if;
  if p_email and n > 80 then
    raise exception 'Emailing more than 80 people at once could use up the daily email allowance. Send it in the app only, or choose a smaller group.';
  end if;

  -- In-app only: mark the email as already handled so the email system skips it
  insert into public.notifications (user_id, kind, message, link, emailed_at)
  select p.id, 'announcement', msg, lnk, case when p_email then null else now() end
    from public.profiles p
   where not coalesce(p.is_suspended, false)
     and (p_audience = 'everyone' or p.user_type = case p_audience
            when 'seekers' then 'seeker' when 'owners' then 'owner' when 'agents' then 'agent' end);

  insert into public.admin_broadcasts (admin_id, audience, message, link, recipients, also_email)
  values (auth.uid(), p_audience, msg, lnk, n, coalesce(p_email, false));
  insert into public.admin_log (admin_id, kind, place, reason)
  values (auth.uid(), 'broadcast_sent', p_audience || ' (' || n || ')', msg);
  return n;
end;
$$;
revoke all on function public.admin_send_broadcast(text, text, text, boolean) from public, anon;
grant execute on function public.admin_send_broadcast(text, text, text, boolean) to authenticated;

drop function if exists public.admin_list_broadcasts();
create function public.admin_list_broadcasts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', b.id, 'at', b.created_at, 'audience', b.audience, 'message', b.message, 'link', b.link,
             'recipients', b.recipients, 'also_email', b.also_email,
             'admin_name', (select pr.full_name from public.profiles pr where pr.id = b.admin_id)
           ) order by b.created_at desc)
      from (select * from public.admin_broadcasts order by created_at desc limit 30) b
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_broadcasts() from public, anon;
grant execute on function public.admin_list_broadcasts() to authenticated;

-- ---------------------------------------------------------------------------
-- Hide the agent's number after a refund
-- ---------------------------------------------------------------------------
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
  v_refunded boolean;
  v jsonb;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  v_contacted := exists (
    select 1 from public.vacant_contacts c where c.apartment_id = p_id and c.requested_by = v_me
  );
  v_refunded := exists (
    select 1 from public.vacant_contacts c
     where c.apartment_id = p_id and c.requested_by = v_me and c.refunded_at is not null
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
    'refunded', v_refunded,
    'whatsapp', case when v_contacted and not v_refunded and not p.is_suspended then a.whatsapp end,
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

drop function if exists public.my_vacant_contacts();
create function public.my_vacant_contacts()
returns table (
  contact_id uuid,
  apartment_id uuid,
  area text,
  state text,
  apartment_type text,
  yearly_rent numeric,
  whatsapp text,
  agent_name text,
  agent_photo text,
  agent_id_verified boolean,
  contacted_at timestamptz,
  replied_at timestamptz,
  refunded boolean,
  outcome text,
  can_claim boolean,
  days_left int
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, a.id, a.area::text, a.state::text, a.apartment_type::text, a.yearly_rent::numeric,
         (case when not p.is_suspended and c.refunded_at is null then a.whatsapp end)::text,
         split_part(p.full_name, ' ', 1)::text, p.avatar_url::text, p.id_verified, c.created_at,
         c.replied_at, (c.refunded_at is not null), c.outcome::text,
         (c.replied_at is null and c.refunded_at is null and c.outcome is null
            and c.created_at <= now() - interval '3 days'),
         greatest(0, ceil(extract(epoch from (c.created_at + interval '3 days' - now())) / 86400))::int
  from public.vacant_contacts c
  join public.vacant_apartments a on a.id = c.apartment_id
  join public.profiles p on p.id = a.agent_id
  where c.requested_by = auth.uid()
  order by c.created_at desc
  limit 50;
$$;
revoke all on function public.my_vacant_contacts() from public, anon;
grant execute on function public.my_vacant_contacts() to authenticated;
