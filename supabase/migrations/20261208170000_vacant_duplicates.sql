-- Duplicate check for agents' apartments (8 Dec 2026)
-- * Photos of apartments get fingerprints (same idea as roommate listings).
-- * duplicate_vacant_report(): pairs of apartments from DIFFERENT agents that share a photo, a look-alike
--   photo or the same description. Only a hint: a landlord can legally use more than one agent.
-- * admin_vacant_pair_facts(): who posted first, how long they have been on the app, ID check, earlier proof requests.
-- * admin_request_vacant_proof(): asks the agent for a note from the landlord (the other agent is never named).
-- * admin_dismiss_vacant_pair(): "Both are fine". The pair stops showing up.
-- Safe to run more than once. Nothing is deleted from your data by running this file.

alter table public.vacant_media
  add column if not exists photo_hash text,
  add column if not exists visual_hash text;
create index if not exists vacant_media_photo_hash_idx on public.vacant_media (photo_hash);

create table if not exists public.admin_vacant_actions (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid,
  agent_id uuid references auth.users(id) on delete cascade,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('proof_requested')),
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists admin_vacant_actions_apt_idx on public.admin_vacant_actions (apartment_id, action);
alter table public.admin_vacant_actions enable row level security;
revoke all on public.admin_vacant_actions from anon, authenticated;

create table if not exists public.vacant_pair_dismissals (
  apartment_a uuid not null,
  apartment_b uuid not null,
  admin_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (apartment_a, apartment_b),
  check (apartment_a < apartment_b)
);
alter table public.vacant_pair_dismissals enable row level security;
revoke all on public.vacant_pair_dismissals from anon, authenticated;

-- The agent's own screens send the fingerprints right after the photos are saved
drop function if exists public.set_vacant_photo_hashes(uuid, jsonb);
create function public.set_vacant_photo_hashes(p_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_item jsonb;
  v_photo text;
  v_visual text;
begin
  perform public.agent_check(true);
  if not exists (select 1 from public.vacant_apartments a where a.id = p_id and a.agent_id = v_me) then
    raise exception 'Apartment not found.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return;
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_photo := v_item ->> 'photo_hash';
    v_visual := v_item ->> 'visual_hash';
    if v_photo is not null and v_photo !~ '^[0-9a-f]{64}$' then v_photo := null; end if;
    if v_visual is not null and v_visual !~ '^[0-9a-f]{16}$' then v_visual := null; end if;
    update public.vacant_media m
       set photo_hash = coalesce(v_photo, m.photo_hash),
           visual_hash = coalesce(v_visual, m.visual_hash)
     where m.apartment_id = p_id and m.kind = 'photo' and m.path = (v_item ->> 'path');
  end loop;
end;
$$;
revoke all on function public.set_vacant_photo_hashes(uuid, jsonb) from public, anon;
grant execute on function public.set_vacant_photo_hashes(uuid, jsonb) to authenticated;

drop function if exists public.duplicate_vacant_report();
create function public.duplicate_vacant_report()
returns table (
  apartment_a uuid,
  apartment_b uuid,
  same_photos int,
  similar_photos int,
  same_text boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  return query
  with live as (
    select a.id, a.agent_id, a.description
      from public.vacant_apartments a
     where a.status in ('pending', 'published', 'paused')
  ),
  exact_pairs as (
    select a.apartment_id as la, b.apartment_id as lb, count(*)::int as n
      from public.vacant_media a
      join public.vacant_media b
        on a.photo_hash = b.photo_hash and a.apartment_id < b.apartment_id
      join live x on x.id = a.apartment_id
      join live y on y.id = b.apartment_id
     where a.photo_hash is not null and x.agent_id <> y.agent_id
     group by a.apartment_id, b.apartment_id
  ),
  visual_pairs as (
    select a.apartment_id as la, b.apartment_id as lb, count(*)::int as n
      from public.vacant_media a
      join public.vacant_media b
        on a.apartment_id < b.apartment_id
       and a.visual_hash is not null and b.visual_hash is not null
       and bit_count(('x' || a.visual_hash)::bit(64) # ('x' || b.visual_hash)::bit(64)) <= 5
      join live x on x.id = a.apartment_id
      join live y on y.id = b.apartment_id
     where x.agent_id <> y.agent_id
     group by a.apartment_id, b.apartment_id
  ),
  text_pairs as (
    select x.id as la, y.id as lb
      from live x
      join live y
        on x.id < y.id
       and x.agent_id <> y.agent_id
       and length(trim(x.description)) >= 30
       and lower(regexp_replace(x.description, '\s+', ' ', 'g'))
         = lower(regexp_replace(y.description, '\s+', ' ', 'g'))
  ),
  all_pairs as (
    select la, lb from exact_pairs
    union select la, lb from visual_pairs
    union select la, lb from text_pairs
  )
  select p.la, p.lb, coalesce(e.n, 0), coalesce(v.n, 0), (t.la is not null)
    from all_pairs p
    left join exact_pairs e on e.la = p.la and e.lb = p.lb
    left join visual_pairs v on v.la = p.la and v.lb = p.lb
    left join text_pairs t on t.la = p.la and t.lb = p.lb
   where not exists (select 1 from public.vacant_pair_dismissals d
                      where d.apartment_a = p.la and d.apartment_b = p.lb)
   order by coalesce(e.n, 0) desc, coalesce(v.n, 0) desc;
end;
$$;
revoke all on function public.duplicate_vacant_report() from public, anon;
grant execute on function public.duplicate_vacant_report() to authenticated;

drop function if exists public.admin_vacant_pair_facts(uuid[]);
create function public.admin_vacant_pair_facts(p_ids uuid[])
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
           'id', a.id,
           'agent_id', a.agent_id,
           'agent_name', p.full_name,
           'agent_photo', p.avatar_url,
           'agent_joined_at', p.created_at,
           'id_verified', coalesce(p.id_verified, false),
           'apartment_type', a.apartment_type,
           'state', a.state,
           'area', a.area,
           'yearly_rent', a.yearly_rent,
           'status', a.status,
           'posted_at', a.created_at,
           'proof_requested_at', (select max(x.created_at) from public.admin_vacant_actions x
                                   where x.apartment_id = a.id and x.action = 'proof_requested'),
           'earlier_rejections', (select count(*) from public.vacant_apartments o
                                   where o.agent_id = a.agent_id and o.status = 'rejected'),
           'media', coalesce((
             select jsonb_agg(jsonb_build_object('category', m.category, 'path', m.path) order by m.created_at)
               from public.vacant_media m where m.apartment_id = a.id and m.kind = 'photo'
           ), '[]'::jsonb)
         )), '[]'::jsonb) into v
    from public.vacant_apartments a
    join public.profiles p on p.id = a.agent_id
   where a.id = any (coalesce(p_ids, '{}'));
  return v;
end;
$$;
revoke all on function public.admin_vacant_pair_facts(uuid[]) from public, anon;
grant execute on function public.admin_vacant_pair_facts(uuid[]) to authenticated;

drop function if exists public.admin_request_vacant_proof(uuid, text);
create function public.admin_request_vacant_proof(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  a record;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select x.id, x.agent_id, x.area into a from public.vacant_apartments x where x.id = p_id;
  if not found then
    raise exception 'This apartment no longer exists.';
  end if;
  if exists (select 1 from public.admin_vacant_actions x
              where x.apartment_id = p_id and x.action = 'proof_requested'
                and x.created_at > now() - interval '24 hours') then
    raise exception 'You already asked this agent for proof in the last 24 hours.';
  end if;
  insert into public.admin_vacant_actions (apartment_id, agent_id, admin_id, action, reason)
  values (a.id, a.agent_id, v_me, 'proof_requested', v_note);
  perform public.group_notify(
    a.agent_id, 'vacant_proof_requested',
    'Our team found a very similar apartment in ' || a.area || '. Landlords sometimes use more than one agent, so please email us a short note or message from the landlord or owner saying you may let this apartment, within 3 days, to askverifiedroomie@gmail.com.' ||
      case when v_note is not null then ' ' || v_note else '' end ||
      ' If we do not hear from you, the apartment may be taken down.',
    '/agent'
  );
end;
$$;
revoke all on function public.admin_request_vacant_proof(uuid, text) from public, anon;
grant execute on function public.admin_request_vacant_proof(uuid, text) to authenticated;

drop function if exists public.admin_dismiss_vacant_pair(uuid, uuid);
create function public.admin_dismiss_vacant_pair(p_a uuid, p_b uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_a is null or p_b is null or p_a = p_b then
    raise exception 'Something went wrong. Please try again.';
  end if;
  insert into public.vacant_pair_dismissals (apartment_a, apartment_b, admin_id)
  values (least(p_a, p_b), greatest(p_a, p_b), auth.uid())
  on conflict do nothing;
end;
$$;
revoke all on function public.admin_dismiss_vacant_pair(uuid, uuid) from public, anon;
grant execute on function public.admin_dismiss_vacant_pair(uuid, uuid) to authenticated;
