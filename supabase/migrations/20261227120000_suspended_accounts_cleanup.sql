-- Suspended accounts (27 Dec 2026). Safe to run more than once.
--
--  1. The date of every suspension is saved (profiles.suspended_at), so we know how long it has lasted.
--  2. After 75 days of suspension: ONE warning email ("your account will be deleted in 15 days unless you appeal").
--  3. After 90 days (and 15 days after the warning): the account is deleted by the same routine as "Delete account",
--     started by the app (src/app/api/cron/purge-inactive/route.ts).
--  NEVER touched: admins, accounts with an appeal waiting for you, accounts that bought points or still hold
--  points, and accounts with an open report against them (or a report resolved in the last 180 days),
--  so evidence is not erased.
--  Also: no ordinary emails go to suspended accounts any more (that part is in src/lib/notifyEmail.ts).

begin;

alter table public.profiles add column if not exists suspended_at timestamptz;
alter table public.profiles add column if not exists suspension_warned_at timestamptz;
alter table public.purge_log add column if not exists suspended_deleted integer not null default 0;

-- 1. Remember when a suspension began; clear everything when it ends
create or replace function public.stamp_suspended_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(new.is_suspended, false) and not coalesce(old.is_suspended, false) then
    new.suspended_at := now();
    new.suspension_warned_at := null;
  elsif not coalesce(new.is_suspended, false) and coalesce(old.is_suspended, false) then
    new.suspended_at := null;
    new.suspension_warned_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists stamp_suspended_at_trg on public.profiles;
create trigger stamp_suspended_at_trg
  before update of is_suspended on public.profiles
  for each row execute function public.stamp_suspended_at();

-- Accounts already suspended: the clock starts from the logged suspension, or from now if there is no record
update public.profiles p
   set suspended_at = coalesce(
         (select max(l.at) from public.admin_log l where l.person_id = p.id and l.kind = 'suspended'),
         now())
 where p.is_suspended and p.suspended_at is null;

-- 2. Who is due a warning or a deletion. p_user lets the delete step re-check one person.
create or replace function public.suspended_account_candidates(p_stage text, p_limit int default 10, p_user uuid default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles p
   where coalesce(p.is_suspended, false)
     and p.suspended_at is not null
     and not coalesce(p.is_admin, false)
     and coalesce(p.connect_points, 0) = 0
     and not exists (select 1 from public.payments pay where pay.user_id = p.id and pay.status = 'paid')
     and not exists (select 1 from public.messages m
                      where m.user_id = p.id and m.topic = 'appeal' and m.status <> 'done')
     and not exists (select 1 from public.reports r
                      where r.reported_user_id = p.id
                        and (r.status = 'open'
                             or (r.status = 'resolved' and r.created_at > now() - interval '180 days')))
     and (p_user is null or p.id = p_user)
     and (
       (p_stage = 'warn' and p.suspension_warned_at is null
          and p.suspended_at < now() - interval '75 days')
       or (p_stage = 'delete' and p.suspension_warned_at is not null
          and p.suspension_warned_at < now() - interval '15 days'
          and p.suspended_at < now() - interval '90 days')
     )
   order by p.suspended_at
   limit greatest(1, least(coalesce(p_limit, 10), 50));
$$;
revoke all on function public.suspended_account_candidates(text, int, uuid) from public, anon, authenticated;
grant execute on function public.suspended_account_candidates(text, int, uuid) to service_role;

-- 3. The warning (a notification; the email system sends it even though the account is suspended)
create or replace function public.send_suspension_deletion_warnings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
  v_today integer;
begin
  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 70 then return 0; end if;

  for r in select id from public.suspended_account_candidates('warn', 15) as id loop
    update public.profiles set suspension_warned_at = now() where id = r.id;
    perform public.group_notify(
      r.id, 'suspended_deletion_warning',
      'Your VerifiedRoomie account has been suspended for a long time. We will delete it in 15 days unless you appeal.',
      '/suspended');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.send_suspension_deletion_warnings() from public, anon, authenticated;

-- 4. The deletion: re-checks the person, then runs the same routine as "Delete account"
create or replace function public.system_delete_suspended_account(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.suspended_account_candidates('delete', 1, p_user)) then
    return false;
  end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  perform public.delete_my_account();
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  return true;
end;
$$;
revoke all on function public.system_delete_suspended_account(uuid) from public, anon, authenticated;
grant execute on function public.system_delete_suspended_account(uuid) to service_role;

-- Daily warning job at 07:50 UTC (08:50 Lagos), after the owner sequence at 08:45
do $$
begin
  perform cron.unschedule('suspension-deletion-warnings');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('suspension-deletion-warnings', '50 7 * * *', 'select public.send_suspension_deletion_warnings()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
