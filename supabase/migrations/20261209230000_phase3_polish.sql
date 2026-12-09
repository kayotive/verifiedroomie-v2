-- Phase 3 polish (9 Dec 2026)
--  1. A person who left a group twice no longer sees that group in the list (they cannot ask to join it).
--  2. Agent apartments can have ONE optional walkthrough video (mp4, mov or webm). Photos stay compulsory.
--  3. Resolving or dismissing a report is now recorded in the action history by the database itself.
--  4. admin_job_health(): shows whether every daily and hourly job ran, and whether emails or payments are stuck.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Groups list hides a group from someone who left it twice
-- ---------------------------------------------------------------------------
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
    -- Someone who has left this group twice cannot ask to join it again, so it is not shown to them
    and not exists (
      select 1 from public.group_departures d
      where d.group_id = g.id and d.user_id = v_me and d.kind = 'left' and d.times_left >= 2
    )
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

-- ---------------------------------------------------------------------------
-- 2. Optional video for agent apartments
-- ---------------------------------------------------------------------------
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
  if p_kind not in ('photo', 'video') then
    raise exception 'That file type is not allowed.';
  end if;
  if p_kind = 'video' then
    if p_category is distinct from 'video' or lower(p_path) !~ '\.(mp4|mov|webm)$' then
      raise exception 'The video must be an mp4, mov or webm file.';
    end if;
    if exists (select 1 from public.vacant_media where apartment_id = p_id and kind = 'video') then
      raise exception 'You can add one video only.';
    end if;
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

drop function if exists public.update_vacant(uuid, numeric, text, date, text, uuid[], jsonb);
create function public.update_vacant(
  p_id uuid,
  p_rent numeric,
  p_description text,
  p_available_from date,
  p_whatsapp text,
  p_remove uuid[] default '{}',
  p_add jsonb default '[]'::jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  a public.vacant_apartments%rowtype;
  v_digits text;
  v_desc text := btrim(coalesce(p_description, ''));
  v_remove uuid[] := coalesce(p_remove, '{}');
  v_add jsonb := coalesce(p_add, '[]'::jsonb);
  v_item jsonb;
  v_path text;
  v_cat text;
  v_kind text;
  v_changed boolean;
  r record;
begin
  perform public.agent_check(true);
  select * into a from public.vacant_apartments where id = p_id and agent_id = v_me for update;
  if not found then
    raise exception 'Apartment not found.';
  end if;
  if a.status = 'rented' then
    raise exception 'A rented apartment cannot be edited. Post it again when it is vacant.';
  end if;

  if p_rent is null or p_rent < 10000 or p_rent > 1000000000 then
    raise exception 'Please enter the yearly rent in naira.';
  end if;
  if char_length(v_desc) < 10 or char_length(v_desc) > 1000 then
    raise exception 'Please write between 10 and 1000 characters about the apartment.';
  end if;
  if v_desc ~* '(whatsapp|wa\.me|telegram|http|www\.|@)' or v_desc ~ '([0-9][ .-]?){9,}' then
    raise exception 'Please do not put phone numbers, links or emails in the description. Your WhatsApp number is shared safely when a group contacts you.';
  end if;

  v_digits := regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g');
  if v_digits like '0%' then
    v_digits := '234' || substr(v_digits, 2);
  end if;
  if v_digits !~ '^234[0-9]{10}$' then
    raise exception 'Please enter a valid Nigerian WhatsApp number, for example 0803 123 4567.';
  end if;

  if jsonb_typeof(v_add) <> 'array' then
    raise exception 'Something went wrong with the photos. Please try again.';
  end if;

  -- Only this apartment's own pictures can be removed
  if exists (
    select 1 from unnest(v_remove) as x(id)
    where not exists (select 1 from public.vacant_media m where m.id = x.id and m.apartment_id = p_id)
  ) then
    raise exception 'Something went wrong with the photos. Please try again.';
  end if;

  v_changed := a.yearly_rent <> p_rent
            or a.description <> v_desc
            or a.available_from is distinct from p_available_from
            or a.whatsapp <> v_digits
            or cardinality(v_remove) > 0
            or jsonb_array_length(v_add) > 0;

  -- A finished, unchanged apartment stays exactly as it is
  if not v_changed and a.status <> 'draft' then
    return 'unchanged';
  end if;

  delete from public.vacant_media where apartment_id = p_id and id = any (v_remove);

  for v_item in select * from jsonb_array_elements(v_add) loop
    v_path := v_item ->> 'path';
    v_cat := v_item ->> 'category';
    v_kind := coalesce(v_item ->> 'kind', 'photo');
    if v_kind not in ('photo', 'video') then
      raise exception 'Something went wrong with the photos. Please try again.';
    end if;
    if v_kind = 'video' then
      v_cat := 'video';
      if lower(v_path) !~ '\.(mp4|mov|webm)$' then
        raise exception 'The video must be an mp4, mov or webm file.';
      end if;
    end if;
    if v_path is null or split_part(v_path, '/', 1) <> v_me::text
       or split_part(v_path, '/', 2) <> p_id::text then
      raise exception 'That file does not belong to you.';
    end if;
    if v_cat is null or v_cat !~ '^[a-z]+(_[a-z0-9]+)?$' then
      raise exception 'Something went wrong with the photos. Please try again.';
    end if;
    -- One picture per box: a new one replaces the old one in the same box
    delete from public.vacant_media where apartment_id = p_id and kind = v_kind and category = v_cat;
    insert into public.vacant_media (apartment_id, kind, category, path)
    values (p_id, v_kind, v_cat, v_path);
  end loop;

  if (select count(*) from public.vacant_media where apartment_id = p_id) > 12 then
    raise exception 'You can have up to 12 photos and videos.';
  end if;

  if not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category = 'kitchen') then
    raise exception 'Please keep a photo of the kitchen.';
  end if;
  if not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category like 'bedroom%') then
    raise exception 'Please keep a photo of a bedroom.';
  end if;
  if not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category like 'bathroom%') then
    raise exception 'Please keep a photo of a bathroom.';
  end if;
  if a.apartment_type <> 'self_contained'
     and not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category = 'living_room') then
    raise exception 'Please keep a photo of the living room.';
  end if;

  update public.vacant_apartments
     set yearly_rent = p_rent,
         description = v_desc,
         available_from = p_available_from,
         whatsapp = v_digits,
         status = 'pending',
         admin_note = null,
         last_confirmed_at = now()
   where id = p_id;

  for r in select pr.id as admin_id from public.profiles pr where pr.is_admin loop
    perform public.group_notify(
      r.admin_id, 'vacant_pending',
      'An agent changed a vacant apartment. It is waiting for your check.',
      '/admin/vacant'
    );
  end loop;
  return 'pending';
end;
$$;
revoke all on function public.update_vacant(uuid, numeric, text, date, text, uuid[], jsonb) from public, anon;
grant execute on function public.update_vacant(uuid, numeric, text, date, text, uuid[], jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Report decisions go into the action history
-- ---------------------------------------------------------------------------
create or replace function public.log_report_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  j jsonb := to_jsonb(new);
begin
  if old.status is distinct from new.status and new.status in ('resolved', 'dismissed') then
    insert into public.admin_log (admin_id, person_id, kind, place, reason)
    values (auth.uid(), new.reported_user_id,
            case new.status when 'resolved' then 'report_resolved' else 'report_dismissed' end,
            new.type,
            nullif(btrim(coalesce(j ->> 'admin_note', j ->> 'resolution_note', j ->> 'note', '')), ''));
  end if;
  return new;
end;
$$;
drop trigger if exists log_report_decision on public.reports;
create trigger log_report_decision after update of status on public.reports
  for each row execute function public.log_report_decision();

-- ---------------------------------------------------------------------------
-- 4. System health: are the scheduled jobs running?
-- ---------------------------------------------------------------------------
drop function if exists public.admin_job_health();
create function public.admin_job_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected text[] := array['expire-requests', 'notify-email-retry', 'expire-group-requests', 'expire-group-invites',
                           'auto-pause-groups', 'remind-full-groups', 'remind-stale-vacant', 'remind-overdue-proofs',
                           'remind-silent-agents'];
  v_jobs jsonb;
  v_unsent int;
  v_stuck int;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  select coalesce(jsonb_agg(x.j order by (x.j ->> 'state') = 'ok', x.j ->> 'name'), '[]'::jsonb) into v_jobs
  from (
    select jsonb_build_object(
      'name', e.name,
      'schedule', cj.schedule,
      'last_run_at', lr.start_time,
      'last_status', lr.status,
      'last_message', left(coalesce(lr.return_message, ''), 200),
      'last_success_at', ls.start_time,
      'runs_7d', coalesce(st.runs, 0),
      'failed_7d', coalesce(st.failed, 0),
      'state', case
        when cj.jobid is null then 'missing'
        when not cj.active then 'off'
        when lr.status is not null and lr.status <> 'succeeded' then 'failed'
        when lr.start_time is null then 'new'
        when cj.schedule ~ '^\*/[0-9]+ ' and lr.start_time < now() - interval '30 minutes' then 'late'
        when cj.schedule ~ '^[0-9]+ \* \* \* \*$' and lr.start_time < now() - interval '3 hours' then 'late'
        when cj.schedule ~ '^[0-9]+ [0-9]+ \* \* \*$' and lr.start_time < now() - interval '26 hours' then 'late'
        else 'ok' end
    ) as j
    from unnest(expected) as e(name)
    left join cron.job cj on cj.jobname = e.name
    left join lateral (
      select d.start_time, d.status, d.return_message from cron.job_run_details d
       where d.jobid = cj.jobid order by d.start_time desc limit 1
    ) lr on true
    left join lateral (
      select d.start_time from cron.job_run_details d
       where d.jobid = cj.jobid and d.status = 'succeeded' order by d.start_time desc limit 1
    ) ls on true
    left join lateral (
      select count(*) as runs, count(*) filter (where d.status <> 'succeeded') as failed
        from cron.job_run_details d
       where d.jobid = cj.jobid and d.start_time > now() - interval '7 days'
    ) st on true
  ) x;

  select count(*) into v_unsent from public.notifications
   where emailed_at is null and created_at < now() - interval '15 minutes' and created_at > now() - interval '2 days';
  select count(*) into v_stuck from public.payments
   where status <> 'paid' and created_at < now() - interval '15 minutes' and created_at > now() - interval '7 days';

  return jsonb_build_object('checked_at', now(), 'jobs', v_jobs, 'emails_unsent', v_unsent, 'payments_stuck', v_stuck);
end;
$$;
revoke all on function public.admin_job_health() from public, anon;
grant execute on function public.admin_job_health() to authenticated;
