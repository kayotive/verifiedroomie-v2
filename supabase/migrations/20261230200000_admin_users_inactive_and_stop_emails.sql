-- Admin tools (30 Dec 2026). Safe to run more than once.
--  1. profiles.emails_stopped: an admin can stop ordinary emails to one person (the bell and phone alerts still work).
--  2. admin_list_users knows the new group 'inactive' and returns emails_stopped.
--  3. set_emails_stopped(user, value): admins only.

alter table public.profiles add column if not exists emails_stopped boolean not null default false;

-- 1b. Only the admin function below may change it (members cannot switch their own flag)
revoke update (emails_stopped) on public.profiles from authenticated, anon;

create or replace function public.set_emails_stopped(p_user uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  update public.profiles set emails_stopped = coalesce(p_value, false) where id = p_user;
end;
$$;
revoke all on function public.set_emails_stopped(uuid, boolean) from public, anon;
grant execute on function public.set_emails_stopped(uuid, boolean) to authenticated;

-- 2. Admin list: new group 'inactive' (not active for 14+ days) and the emails_stopped flag
drop function if exists public.admin_list_users(text, text, int, int);
create function public.admin_list_users(p_role text, p_q text, p_limit int, p_offset int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := replace(replace(btrim(coalesce(p_q, '')), '%', ''), '_', '');
  v_total int;
  v_rows jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_role not in ('owner', 'owner_listed', 'owner_unlisted', 'seeker', 'agent', 'any', 'inactive') then
    raise exception 'Unknown group.';
  end if;

  select count(*) into v_total
  from public.profiles p
  left join auth.users u on u.id = p.id
  where (p.user_type = p_role
         or (p_role = 'any' and p.user_type is not null)
         or (p_role = 'owner_listed' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and exists (select 1 from public.listings l0 where l0.owner_id = p.id))
         or (p_role = 'owner_unlisted' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and not exists (select 1 from public.listings l0 where l0.owner_id = p.id))
         or (p_role = 'inactive' and p.user_type is not null
             and not coalesce(p.is_admin, false)
             and coalesce(p.last_active_at, p.created_at) < now() - interval '14 days'))
    and (q = '' or p.id::text = btrim(coalesce(p_q, '')) or p.full_name ilike '%' || q || '%' or u.email ilike '%' || q || '%');

  select coalesce(jsonb_agg(r.j order by r.sort_at asc nulls last, r.created_at desc), '[]'::jsonb) into v_rows
  from (
    select p.created_at,
      case when p_role = 'inactive' then coalesce(p.last_active_at, p.created_at) end as sort_at,
      jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'email', u.email, 'photo', p.avatar_url,
        'user_type', p.user_type, 'gender', p.gender, 'birth_year', p.birth_year,
        'occupation', p.occupation, 'religion', p.religion, 'smoking', p.smoking,
        'bio', p.bio, 'pref', p.roomie_gender_preference,
        'looking_state', p.looking_state, 'looking_area', p.looking_area,
        'id_verified', coalesce(p.id_verified, false), 'phone_verified', coalesce(p.phone_verified, false),
        'photo_status', p.photo_status,
        'is_suspended', coalesce(p.is_suspended, false), 'is_paused', coalesce(p.is_paused, false),
        'is_admin', coalesce(p.is_admin, false), 'emails_stopped', coalesce(p.emails_stopped, false),
        'points', p.connect_points, 'joined_at', p.created_at, 'last_active_at', p.last_active_at,
        'listing', (
          select jsonb_build_object(
            'id', l.id, 'area', l.area, 'apartment_type', l.apartment_type,
            'amount', l.contribution_amount, 'status', l.status,
            'apartment_verified', coalesce(l.apartment_verified, false),
            'created_at', l.created_at,
            'cover', (select m.path from public.listing_media m
                       where m.listing_id = l.id and m.kind = 'photo' and m.category is distinct from 'owner_in_room'
                       order by (m.category = 'living_room') desc, m.path limit 1),
            'owner_photo', (select m.path from public.listing_media m
                             where m.listing_id = l.id and m.category = 'owner_in_room' limit 1),
            'photos', (select count(*) from public.listing_media m
                        where m.listing_id = l.id and m.kind = 'photo' and m.category is distinct from 'owner_in_room'),
            'live_photos', (select count(*) from public.listing_media m
                             where m.listing_id = l.id and m.kind = 'photo' and m.taken_in_app
                               and m.category is distinct from 'owner_in_room'))
          from public.listings l where l.owner_id = p.id order by l.created_at desc limit 1),
        'apartments', (select count(*) from public.vacant_apartments a where a.agent_id = p.id and a.status <> 'draft'),
        'apartments_live', (select count(*) from public.vacant_apartments a where a.agent_id = p.id and a.status = 'published')
      ) as j
    from public.profiles p
    left join auth.users u on u.id = p.id
    where (p.user_type = p_role
         or (p_role = 'any' and p.user_type is not null)
         or (p_role = 'owner_listed' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and exists (select 1 from public.listings l0 where l0.owner_id = p.id))
         or (p_role = 'owner_unlisted' and p.user_type = 'owner'
             and not coalesce(p.is_admin, false)
             and not exists (select 1 from public.listings l0 where l0.owner_id = p.id))
         or (p_role = 'inactive' and p.user_type is not null
             and not coalesce(p.is_admin, false)
             and coalesce(p.last_active_at, p.created_at) < now() - interval '14 days'))
      and (q = '' or p.id::text = btrim(coalesce(p_q, '')) or p.full_name ilike '%' || q || '%' or u.email ilike '%' || q || '%')
    order by (case when p_role = 'inactive' then coalesce(p.last_active_at, p.created_at) end) asc nulls last, p.created_at desc
    limit least(greatest(coalesce(p_limit, 12), 1), 50)
    offset greatest(coalesce(p_offset, 0), 0)
  ) r;

  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;
revoke all on function public.admin_list_users(text, text, int, int) from public, anon;
grant execute on function public.admin_list_users(text, text, int, int) to authenticated;


