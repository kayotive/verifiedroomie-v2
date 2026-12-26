-- "Your Connect Points are used" email (26 Dec 2026). Safe to run more than once.
--
-- One friendly email, ONCE per person, EVER, the first time their points drop to zero.
-- Who: seekers and owners (agents never pay, so never). Not admins or suspended accounts.
-- Not people who have bought points (they already know), and not people whose points are back
-- above zero by the time the job runs (a refund). Only drops in the last 30 days count, so
-- nobody gets an email about something that happened long ago.
-- When: daily at 08:30 UTC (09:30 Lagos), at most 20 per run, nothing once 60 emails have
-- already gone out today (Resend free plan = 100 a day).
-- To switch it off:  select cron.unschedule('points-used-emails');

begin;

alter table public.profiles add column if not exists zero_points_email_at timestamptz;

create or replace function public.points_used_candidates(p_limit int default 20, p_user uuid default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.user_type in ('seeker', 'owner')
     and p.connect_points = 0
     and p.zero_points_email_at is null
     and u.email_confirmed_at is not null
     and not coalesce(p.is_admin, false)
     and not coalesce(p.is_suspended, false)
     and exists (select 1 from public.points_ledger l
                  where l.user_id = p.id and l.reason = 'spent' and l.balance_after = 0
                    and l.created_at > now() - interval '30 days'
                    and l.created_at < now() - interval '1 hour')
     and not exists (select 1 from public.payments pay where pay.user_id = p.id)
     and (p_user is null or p.id = p_user)
   order by p.created_at
   limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;
revoke all on function public.points_used_candidates(int, uuid) from public, anon, authenticated;
grant execute on function public.points_used_candidates(int, uuid) to service_role;

create or replace function public.send_points_used_emails()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_n integer := 0;
  v_today integer;
begin
  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 60 then return 0; end if;

  for r in
    select c.id, p.user_type
      from public.points_used_candidates(20) as c(id)
      join public.profiles p on p.id = c.id
  loop
    update public.profiles set zero_points_email_at = now() where id = r.id;
    perform public.group_notify(
      r.id, 'points_used_reminder',
      'You have now used all your Connect Points. Whenever you want to connect with more people, you can add points in a minute.',
      case when r.user_type = 'owner' then '/dashboard' else '/feed' end);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.send_points_used_emails() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('points-used-emails');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('points-used-emails', '30 8 * * *', 'select public.send_points_used_emails()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
