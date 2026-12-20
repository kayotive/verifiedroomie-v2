-- Unfinished accounts that confirmed their email are now deleted after 5 days of no activity (was 7).
-- Safe to run more than once. The 48-hour rule for never-confirmed accounts is unchanged.

begin;

create or replace function public.purge_unfinished_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unconfirmed integer := 0;
  v_unfinished integer := 0;
begin
  -- 1. Email never confirmed, older than 48 hours
  with gone as (
    delete from auth.users u
     using public.profiles p
     where p.id = u.id
       and u.email_confirmed_at is null
       and u.created_at < now() - interval '48 hours'
       and p.user_type is null
       and coalesce(p.is_admin, false) = false
       and p.connect_points = 0
       and not exists (select 1 from public.payments pay where pay.user_id = u.id)
    returning u.id
  )
  select count(*) into v_unconfirmed from gone;

  -- 2. Email confirmed, never finished, nothing happening for 5 days
  with gone as (
    delete from auth.users u
     using public.profiles p
     where p.id = u.id
       and u.email_confirmed_at is not null
       and greatest(u.created_at, coalesce(u.last_sign_in_at, u.created_at)) < now() - interval '5 days'
       and p.user_type is null
       and coalesce(p.is_admin, false) = false
       and p.connect_points = 0
       and not exists (select 1 from public.payments pay where pay.user_id = u.id)
    returning u.id
  )
  select count(*) into v_unfinished from gone;

  if v_unconfirmed + v_unfinished > 0 then
    insert into public.purge_log (unconfirmed_deleted, unfinished_deleted)
    values (v_unconfirmed, v_unfinished);
  end if;
  return v_unconfirmed + v_unfinished;
end;
$$;
revoke all on function public.purge_unfinished_accounts() from public, anon, authenticated;

commit;
