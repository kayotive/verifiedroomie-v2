-- "How did you hear about VerifiedRoomie?" (1 Jan 2027). Safe to run more than once.
-- The answer is already saved by sign-up in the account's sign-up details (heard_from), so
-- no existing sign-up function is changed. These two admin-only functions read it.
-- Anything that is not one of the known answers counts as 'other'; no answer counts as 'not_said'.

create or replace function public.admin_signup_source(p_user uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v text;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Admins only.';
  end if;
  select nullif(btrim(u.raw_user_meta_data ->> 'heard_from'), '') into v from auth.users u where u.id = p_user;
  if v is null then return 'not_said'; end if;
  if v in ('tiktok','instagram','whatsapp','facebook','x','google','friend','flyer','other') then return v; end if;
  return 'other';
end;
$$;

create or replace function public.admin_signup_sources()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Admins only.';
  end if;
  return coalesce((
    select jsonb_object_agg(k, n) from (
      select case
               when nullif(btrim(u.raw_user_meta_data ->> 'heard_from'), '') is null then 'not_said'
               when (u.raw_user_meta_data ->> 'heard_from') in ('tiktok','instagram','whatsapp','facebook','x','google','friend','flyer','other') then u.raw_user_meta_data ->> 'heard_from'
               else 'other'
             end as k,
             count(*) as n
      from auth.users u
      join public.profiles p on p.id = u.id
      where not coalesce(p.is_admin, false)
      group by 1
    ) s
  ), '{}'::jsonb);
end;
$$;

revoke all on function public.admin_signup_source(uuid) from public, anon;
revoke all on function public.admin_signup_sources() from public, anon;
grant execute on function public.admin_signup_source(uuid) to authenticated;
grant execute on function public.admin_signup_sources() to authenticated;
