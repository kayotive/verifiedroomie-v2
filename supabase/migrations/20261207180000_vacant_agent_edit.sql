-- Looking Together, Phase 2 follow-up: agents can edit their apartments.
--  * Locked (a house cannot move): apartment type, city and area. A wrong one means delete and post again.
--  * Editable: rent, description, available-from date, WhatsApp number and photos.
--  * Any real change takes the apartment offline and sends it back to an admin for a new check.
--  * A rejected apartment can now be fixed and sent again (no need to delete it).
--  * Nothing changed = nothing happens, so an apartment is not pulled offline for no reason.
-- Safe to run more than once. It adds two functions and does not touch any data.

drop function if exists public.get_my_vacant(uuid);
create function public.get_my_vacant(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.vacant_apartments%rowtype;
begin
  perform public.agent_check(false);
  select * into a from public.vacant_apartments where id = p_id and agent_id = auth.uid();
  if not found then
    raise exception 'Apartment not found.';
  end if;
  return jsonb_build_object(
    'id', a.id,
    'apartment_type', a.apartment_type,
    'state', a.state,
    'area', a.area,
    'yearly_rent', a.yearly_rent,
    'description', a.description,
    'available_from', a.available_from,
    'whatsapp', a.whatsapp,
    'status', a.status,
    'admin_note', a.admin_note,
    'media', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'category', m.category, 'path', m.path)
                       order by m.created_at)
      from public.vacant_media m where m.apartment_id = a.id
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_my_vacant(uuid) from public, anon;
grant execute on function public.get_my_vacant(uuid) to authenticated;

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
    if v_path is null or split_part(v_path, '/', 1) <> v_me::text
       or split_part(v_path, '/', 2) <> p_id::text then
      raise exception 'That file does not belong to you.';
    end if;
    if v_cat is null or v_cat !~ '^[a-z]+(_[a-z0-9]+)?$' then
      raise exception 'Something went wrong with the photos. Please try again.';
    end if;
    -- One picture per box: a new one replaces the old one in the same box
    delete from public.vacant_media where apartment_id = p_id and kind = 'photo' and category = v_cat;
    insert into public.vacant_media (apartment_id, kind, category, path)
    values (p_id, 'photo', v_cat, v_path);
  end loop;

  if (select count(*) from public.vacant_media where apartment_id = p_id) > 12 then
    raise exception 'You can have up to 12 photos.';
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
