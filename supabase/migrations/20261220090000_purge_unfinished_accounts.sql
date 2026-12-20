-- Automatic clean-up of sign-ups that never finished (20 Dec 2026). Safe to run more than once.
--
-- Deleted silently (no email), once a day:
--   * email never confirmed ........ after 48 hours
--   * email confirmed but the photo and status step never finished ... after 7 days of no activity
-- Never touched: admins, accounts with a status (seeker/owner/agent), anyone who paid or holds points.
-- Deleting the account also frees the person's email and phone number, so they can register again.

begin;

create table if not exists public.purge_log (
  id bigint generated always as identity primary key,
  run_at timestamptz not null default now(),
  unconfirmed_deleted integer not null,
  unfinished_deleted integer not null
);
alter table public.purge_log enable row level security;
revoke all on public.purge_log from anon, authenticated;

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

  -- 2. Email confirmed, never finished, nothing happening for 7 days
  with gone as (
    delete from auth.users u
     using public.profiles p
     where p.id = u.id
       and u.email_confirmed_at is not null
       and greatest(u.created_at, coalesce(u.last_sign_in_at, u.created_at)) < now() - interval '7 days'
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

-- Every day at 02:20 UTC (03:20 in Lagos)
do $$
begin
  perform cron.unschedule('purge-unfinished-accounts');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('purge-unfinished-accounts', '20 2 * * *', 'select public.purge_unfinished_accounts()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
