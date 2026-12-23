-- Owners can see what similar rooms charge (read only).
-- No names, no photos, no exact address, no way to contact the other owner.

drop function if exists public.market_listings(text, text, text, int, int);
create function public.market_listings(
  p_state text default null,
  p_area text default null,
  p_type text default null,
  p_limit int default 12,
  p_offset int default 0
)
returns table (
  apartment_type text,
  state text,
  area text,
  contribution_amount numeric,
  move_in_date date,
  created_at timestamptz,
  total_count bigint,
  avg_rent numeric,
  min_rent numeric,
  max_rent numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_type text;
begin
  if v_me is null then
    raise exception 'Please log in first.';
  end if;

  select p.user_type into v_type
    from public.profiles p
   where p.id = v_me and not p.is_suspended;

  -- Only owners see this page
  if v_type is distinct from 'owner' then
    return;
  end if;

  return query
  select
    l.apartment_type::text,
    l.state::text,
    l.area::text,
    l.contribution_amount::numeric,
    l.move_in_date::date,
    l.created_at::timestamptz,
    (count(*) over ())::bigint,
    (avg(l.contribution_amount) over ())::numeric,
    (min(l.contribution_amount) over ())::numeric,
    (max(l.contribution_amount) over ())::numeric
  from public.listings l
  join public.profiles o on o.id = l.owner_id
  where l.status = 'published'
    and l.room_available = true
    and l.last_confirmed_at >= now() - interval '30 days'
    and l.owner_id <> v_me
    and not o.is_suspended
    and not o.is_paused
    and (p_state is null or p_state = '' or l.state = p_state)
    and (p_area is null or p_area = '' or l.area = p_area)
    and (p_type is null or p_type = '' or l.apartment_type = p_type)
  order by l.created_at desc
  limit greatest(1, least(coalesce(p_limit, 12), 50))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke all on function public.market_listings(text, text, text, int, int) from public, anon;
grant execute on function public.market_listings(text, text, text, int, int) to authenticated;
