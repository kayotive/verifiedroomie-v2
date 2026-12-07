-- Looking Together, Phase 2 follow-up: a group leader can report an agent from the apartment page.
--  * report_agent(apartment, reason, details): goes into the same admin reports list, against the agent.
--    The report starts with the tag [Vacant <apartment id>] so admins can open the apartment from it.
--  * Only a group leader who can see vacant apartments, or who already contacted that agent, can report.
--  * One open report per person per apartment (no repeats).
--  * admin_get_vacant(id): lets an admin open the reported apartment from the report card.
-- Safe to run more than once. It adds two functions and does not touch any data.

drop function if exists public.report_agent(uuid, text, text);
create function public.report_agent(p_apartment uuid, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_agent uuid;
  v_text text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;
  if p_reason is null or p_reason not in ('fake_listing', 'fraud', 'scam', 'harassment', 'other') then
    raise exception 'Please choose a reason.';
  end if;

  select a.agent_id into v_agent from public.vacant_apartments a where a.id = p_apartment;
  if v_agent is null or v_agent = v_me then
    raise exception 'Apartment not found.';
  end if;
  if public.my_vacant_unlock() is null
     and not exists (select 1 from public.vacant_contacts c where c.apartment_id = p_apartment and c.requested_by = v_me) then
    raise exception 'Apartment not found.';
  end if;

  v_text := left(btrim('[Vacant ' || p_apartment::text || '] ' || btrim(coalesce(p_details, ''))), 1100);

  if exists (
    select 1 from public.reports r
    where r.reporter_id = v_me and r.reported_user_id = v_agent
      and r.status = 'open' and r.details like '[Vacant ' || p_apartment::text || ']%'
  ) then
    raise exception 'You already reported this apartment. Our team will review it.';
  end if;

  insert into public.reports (reporter_id, reported_user_id, listing_id, type, details)
  values (v_me, v_agent, null, p_reason, v_text);
end;
$$;
revoke all on function public.report_agent(uuid, text, text) from public, anon;
grant execute on function public.report_agent(uuid, text, text) to authenticated;

drop function if exists public.admin_get_vacant(uuid);
create function public.admin_get_vacant(p_id uuid)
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
  select row_to_json(x)::jsonb into v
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
    where a.id = p_id
  ) x;
  return v;
end;
$$;
revoke all on function public.admin_get_vacant(uuid) from public, anon;
grant execute on function public.admin_get_vacant(uuid) to authenticated;
