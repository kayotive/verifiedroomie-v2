-- Health check fix (10 Dec 2026)
-- The checker counted a job that was still RUNNING at the moment of the check as "failed". The 07:00 check runs
-- at the very same minute as three other jobs, so it wrongly reported them. Now only finished runs count:
-- a run that is still in progress is ignored, a finished run that failed is a failure, and a job that
-- stops finishing is still caught by the "late" rule. Safe to run more than once.

create or replace function public.health_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected text[] := array['expire-requests', 'notify-email-retry', 'expire-group-requests', 'expire-group-invites',
                           'auto-pause-groups', 'remind-full-groups', 'remind-stale-vacant', 'remind-overdue-proofs',
                           'remind-silent-agents', 'daily-health-email', 'pass-idle-leaders'];
  v_jobs jsonb;
  v_unsent int;
  v_stuck int;
begin
  select coalesce(jsonb_agg(x.j order by (x.j ->> 'state') = 'ok', x.j ->> 'name'), '[]'::jsonb) into v_jobs
  from (
    select jsonb_build_object(
      'name', e.name,
      'schedule', cj.schedule,
      'last_run_at', lr.start_time,
      'last_status', lr.status,
      'last_message', left(coalesce(lr.return_message, ''), 200),
      'last_success_at', ls.start_time,
      'runs_7d', coalesce(st.runs, 0),
      'failed_7d', coalesce(st.failed, 0),
      'state', case
        when cj.jobid is null then 'missing'
        when not cj.active then 'off'
        when lr.status is not null and lr.status <> 'succeeded' then 'failed'
        when lr.start_time is null then 'new'
        when cj.schedule ~ '^\*/[0-9]+ ' and lr.start_time < now() - interval '30 minutes' then 'late'
        when cj.schedule ~ '^[0-9]+ \* \* \* \*$' and lr.start_time < now() - interval '3 hours' then 'late'
        when cj.schedule ~ '^[0-9]+ [0-9]+ \* \* \*$' and lr.start_time < now() - interval '26 hours' then 'late'
        else 'ok' end
    ) as j
    from unnest(expected) as e(name)
    left join cron.job cj on cj.jobname = e.name
    left join lateral (
      select d.start_time, d.status, d.return_message from cron.job_run_details d
       where d.jobid = cj.jobid and d.status in ('succeeded', 'failed') order by d.start_time desc limit 1
    ) lr on true
    left join lateral (
      select d.start_time from cron.job_run_details d
       where d.jobid = cj.jobid and d.status = 'succeeded' order by d.start_time desc limit 1
    ) ls on true
    left join lateral (
      select count(*) as runs, count(*) filter (where d.status = 'failed') as failed
        from cron.job_run_details d
       where d.jobid = cj.jobid and d.start_time > now() - interval '7 days'
    ) st on true
  ) x;

  select count(*) into v_unsent from public.notifications
   where emailed_at is null and created_at < now() - interval '15 minutes' and created_at > now() - interval '2 days';
  select count(*) into v_stuck from public.payments
   where status <> 'paid' and created_at < now() - interval '15 minutes' and created_at > now() - interval '7 days';

  return jsonb_build_object('checked_at', now(), 'jobs', v_jobs, 'emails_unsent', v_unsent, 'payments_stuck', v_stuck);
end;
$$;
revoke all on function public.health_snapshot() from public, anon, authenticated;
