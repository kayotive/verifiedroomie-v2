-- Looking Together, Phase 2 follow-up:
--  * EVERY vacant apartment an agent posts now waits for an admin check (not just the first one),
--    so the admin can match the agent's face against their name each time.
--  * Photos must cover the main rooms: a kitchen, at least one bedroom and one bathroom, and a
--    living room (a self-contained room does not need a living room).
--  * The admin list also returns the agent's profile photo.
-- Safe to run more than once. It only replaces three functions.

drop function if exists public.submit_vacant(uuid);
create function public.submit_vacant(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  a public.vacant_apartments%rowtype;
  r record;
begin
  perform public.agent_check(true);
  select * into a from public.vacant_apartments where id = p_id and agent_id = v_me for update;
  if not found or a.status <> 'draft' then
    raise exception 'Apartment not found.';
  end if;

  if not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category = 'kitchen') then
    raise exception 'Please add a photo of the kitchen.';
  end if;
  if not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category like 'bedroom%') then
    raise exception 'Please add a photo of a bedroom.';
  end if;
  if not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category like 'bathroom%') then
    raise exception 'Please add a photo of a bathroom.';
  end if;
  if a.apartment_type <> 'self_contained'
     and not exists (select 1 from public.vacant_media m where m.apartment_id = p_id and m.kind = 'photo' and m.category = 'living_room') then
    raise exception 'Please add a photo of the living room.';
  end if;

  update public.vacant_apartments set status = 'pending' where id = p_id;
  for r in select pr.id as admin_id from public.profiles pr where pr.is_admin loop
    perform public.group_notify(
      r.admin_id, 'vacant_pending',
      'An agent posted a vacant apartment. It is waiting for your check.',
      '/admin/vacant'
    );
  end loop;
  return 'pending';
end;
$$;
revoke all on function public.submit_vacant(uuid) from public, anon;
grant execute on function public.submit_vacant(uuid) to authenticated;

drop function if exists public.admin_review_vacant(uuid, boolean, text);
create function public.admin_review_vacant(p_id uuid, p_approve boolean, p_note text default null)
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
  select * into a from public.vacant_apartments where id = p_id for update;
  if not found or a.status not in ('pending', 'published') then
    raise exception 'Apartment not found, or not waiting for a check.';
  end if;

  if p_approve then
    update public.vacant_apartments
       set status = 'published', approved_at = coalesce(approved_at, now()), approved_by = auth.uid(),
           admin_note = null, last_confirmed_at = now()
     where id = p_id;
    perform public.group_notify(
      a.agent_id, 'vacant_approved',
      'Your vacant apartment in ' || a.area || ' is approved and live.',
      '/agent'
    );
  else
    update public.vacant_apartments
       set status = 'rejected', admin_note = v_note
     where id = p_id;
    perform public.group_notify(
      a.agent_id, 'vacant_rejected',
      case when v_note is not null
        then 'Your vacant apartment in ' || a.area || ' was not approved. Reason: ' || v_note
        else 'Your vacant apartment in ' || a.area || ' was not approved.' end,
      '/agent'
    );
  end if;
end;
$$;
revoke all on function public.admin_review_vacant(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_vacant(uuid, boolean, text) to authenticated;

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