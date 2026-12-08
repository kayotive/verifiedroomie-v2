-- Admin tools (8 Dec 2026)
--  Vacant apartments (agents):
--    * admin_list_vacant now also tells you when each apartment was last confirmed.
--    * admin_vacant_counts: the numbers shown on the tabs.
--    * admin_mark_vacant_rented: mark an apartment rented when the agent has gone quiet (the agent is told).
--  Roommate listings (owners):
--    * admin_listing_facts: who listed first, how old the account is, verification, earlier removals, proof asked.
--    * admin_request_proof: ask an owner for proof that the apartment is theirs (they are told what to send).
--    * admin_remove_listing: remove a listing with a reason (the owner is told). Waiting requests are refunded
--      by the existing listing-delete rule. Every action is logged, so repeat offenders are easy to spot.
-- Safe to run more than once. Nothing is deleted from your data by running this file.

create table if not exists public.admin_listing_actions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid,
  owner_id uuid references auth.users(id) on delete cascade,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('proof_requested', 'removed')),
  reason text,
  area text,
  created_at timestamptz not null default now()
);
create index if not exists admin_listing_actions_owner_idx on public.admin_listing_actions (owner_id, action);
create index if not exists admin_listing_actions_listing_idx on public.admin_listing_actions (listing_id, action);
alter table public.admin_listing_actions enable row level security;
revoke all on public.admin_listing_actions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Vacant apartments: last confirmed + tab counts + mark rented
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
      a.id, a.agent_id, p.full_name as agent_name, p.avatar_url as agent_photo,
      p.id_verified as agent_id_verified,
      a.apartment_type, a.state, a.area, a.yearly_rent, a.description, a.available_from,
      a.whatsapp, a.status, a.admin_note, a.created_at,
      a.last_confirmed_at,
      greatest(0, floor(extract(epoch from (now() - a.last_confirmed_at)) / 86400))::int as days_since_confirmed,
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

drop function if exists public.admin_vacant_counts();
create function public.admin_vacant_counts()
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
  select jsonb_build_object(
           'pending',   count(*) filter (where a.status = 'pending'),
           'published', count(*) filter (where a.status = 'published'),
           'paused',    count(*) filter (where a.status = 'paused'),
           'rented',    count(*) filter (where a.status = 'rented'),
           'rejected',  count(*) filter (where a.status = 'rejected'),
           'all',       count(*) filter (where a.status <> 'draft')
         ) into v
    from public.vacant_apartments a;
  return v;
end;
$$;
revoke all on function public.admin_vacant_counts() from public, anon;
grant execute on function public.admin_vacant_counts() to authenticated;

drop function if exists public.admin_mark_vacant_rented(uuid, text);
create function public.admin_mark_vacant_rented(p_id uuid, p_note text default null)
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
  select * into a from public.vacant_apartments x where x.id = p_id for update;
  if not found or a.status not in ('published', 'paused') then
    raise exception 'Only a live or paused apartment can be marked as rented.';
  end if;
  update public.vacant_apartments set status = 'rented' where id = p_id;
  perform public.group_notify(
    a.agent_id, 'vacant_rented',
    'Our team marked your vacant apartment in ' || a.area || ' as rented' ||
      case when v_note is not null then ' (' || v_note || ')' else '' end ||
      '. If it is still available, open it and tap "Show it again".',
    '/agent'
  );
end;
$$;
revoke all on function public.admin_mark_vacant_rented(uuid, text) from public, anon;
grant execute on function public.admin_mark_vacant_rented(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Roommate listings: the facts an admin needs, ask for proof, remove
-- ---------------------------------------------------------------------------
drop function if exists public.admin_listing_facts(uuid[]);
create function public.admin_listing_facts(p_ids uuid[])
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
           'id', l.id,
           'owner_id', l.owner_id,
           'owner_name', p.full_name,
           'owner_photo', p.avatar_url,
           'owner_joined_at', p.created_at,
           'id_verified', coalesce(p.id_verified, false),
           'apartment_verified', coalesce(l.apartment_verified, false),
           'area', l.area,
           'listed_at', l.created_at,
           'earlier_removals', (select count(*) from public.admin_listing_actions a
                                 where a.owner_id = l.owner_id and a.action = 'removed'),
           'proof_requested_at', (select max(a.created_at) from public.admin_listing_actions a
                                   where a.listing_id = l.id and a.action = 'proof_requested')
         )), '[]'::jsonb) into v
    from public.listings l
    join public.profiles p on p.id = l.owner_id
   where l.id = any (coalesce(p_ids, '{}'));
  return v;
end;
$$;
revoke all on function public.admin_listing_facts(uuid[]) from public, anon;
grant execute on function public.admin_listing_facts(uuid[]) to authenticated;

drop function if exists public.admin_request_proof(uuid, text);
create function public.admin_request_proof(p_listing uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  l record;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select x.id, x.owner_id, x.area into l from public.listings x where x.id = p_listing;
  if not found then
    raise exception 'This listing no longer exists.';
  end if;
  if exists (select 1 from public.admin_listing_actions a
              where a.listing_id = p_listing and a.action = 'proof_requested'
                and a.created_at > now() - interval '24 hours') then
    raise exception 'You already asked this owner for proof in the last 24 hours.';
  end if;
  insert into public.admin_listing_actions (listing_id, owner_id, admin_id, action, reason, area)
  values (l.id, l.owner_id, v_me, 'proof_requested', v_note, l.area);
  perform public.group_notify(
    l.owner_id, 'listing_proof_requested',
    'Our team needs proof that you live in or manage your listing in ' || coalesce(l.area, 'your area') ||
      '. Within 3 days, please email a photo taken inside the apartment, showing a paper with your full name and today''s date, to askverifiedroomie@gmail.com.' ||
      case when v_note is not null then ' ' || v_note else '' end ||
      ' If we do not hear from you, the listing may be removed.',
    '/dashboard'
  );
end;
$$;
revoke all on function public.admin_request_proof(uuid, text) from public, anon;
grant execute on function public.admin_request_proof(uuid, text) to authenticated;

-- Removes the listing and tells the owner. Returns the owner and the photo paths, so the app can delete the files.
drop function if exists public.admin_remove_listing(uuid, text);
create function public.admin_remove_listing(p_listing uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  l record;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_paths jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if char_length(v_reason) < 5 then
    raise exception 'Please write the reason. The owner will see it.';
  end if;
  select x.id, x.owner_id, x.area into l from public.listings x where x.id = p_listing for update;
  if not found then
    raise exception 'This listing no longer exists.';
  end if;
  if l.owner_id = v_me then
    raise exception 'You cannot remove your own listing here.';
  end if;

  select coalesce(jsonb_agg(m.path), '[]'::jsonb) into v_paths
    from public.listing_media m where m.listing_id = l.id;

  insert into public.admin_listing_actions (listing_id, owner_id, admin_id, action, reason, area)
  values (l.id, l.owner_id, v_me, 'removed', v_reason, l.area);

  delete from public.listings where id = l.id;

  perform public.group_notify(
    l.owner_id, 'listing_removed',
    'Our team removed your listing in ' || coalesce(l.area, 'your area') || '. Reason: ' || v_reason ||
      '. If you think this is a mistake, please contact us.',
    '/dashboard'
  );
  return jsonb_build_object('owner_id', l.owner_id, 'paths', v_paths);
end;
$$;
revoke all on function public.admin_remove_listing(uuid, text) from public, anon;
grant execute on function public.admin_remove_listing(uuid, text) to authenticated;
