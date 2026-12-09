-- Daily health email (9 Dec 2026)
-- Every morning at 08:00 (Lagos) the system checks all its automatic jobs. If something failed, went late, was
-- switched off or is missing, every admin gets a notice and an email. When all is well, it stays quiet, except
-- on Mondays, when it sends one short "all fine" message so you know the checker itself is alive.
-- That is about 5 emails a month when all is well, so it barely touches the email allowance.
-- Safe to run more than once.

-- The check itself. Only the database can call it; admins read it through admin_job_health().
drop function if exists public.health_snapshot();
create function public.health_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected text[] := array['expire-requests', 'notify-email-retry', 'expire-group-requests', 'expire-group-invites',
                           'auto-pause-groups', 'remind-full-groups', 'remind-stale-vacant', 'remind-overdue-proofs',
                           'remind-silent-agents', 'daily-health-email'];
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
       where d.jobid = cj.jobid order by d.start_time desc limit 1
    ) lr on true
    left join lateral (
      select d.start_time from cron.job_run_details d
       where d.jobid = cj.jobid and d.status = 'succeeded' order by d.start_time desc limit 1
    ) ls on true
    left join lateral (
      select count(*) as runs, count(*) filter (where d.status <> 'succeeded') as failed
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

drop function if exists public.admin_job_health();
create function public.admin_job_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  return public.health_snapshot();
end;
$$;
revoke all on function public.admin_job_health() from public, anon;
grant execute on function public.admin_job_health() to authenticated;

-- The morning report. p_dow is only for testing (1 = Monday); leave it empty in real use.
drop function if exists public.send_health_report(int);
create function public.send_health_report(p_dow int default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  snap jsonb := public.health_snapshot();
  v_names text;
  v_count int;
  v_msg text;
  v_dow int := coalesce(p_dow, extract(dow from now())::int);
  a record;
  n int := 0;
begin
  select count(*), string_agg((j ->> 'name') || ' (' || (j ->> 'state') || ')', ', ')
    into v_count, v_names
    from jsonb_array_elements(snap -> 'jobs') j
   where j ->> 'state' not in ('ok', 'new');
  if coalesce((snap ->> 'emails_unsent')::int, 0) > 0 then
    v_count := v_count + 1;
    v_names := concat_ws(', ', v_names, (snap ->> 'emails_unsent') || ' emails not sent');
  end if;

  if v_count > 0 then
    v_msg := left('Health check: ' || v_count || ' thing' || case when v_count = 1 then '' else 's' end
                  || ' need a look: ' || v_names || '.', 280);
  elsif v_dow = 1 then
    v_msg := 'Health check: all automatic jobs ran fine this week.';
  else
    return 0;
  end if;

  for a in select p.id from public.profiles p where p.is_admin and not coalesce(p.is_suspended, false) loop
    perform public.group_notify(a.id, 'system_health', v_msg, '/admin/health');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.send_health_report(int) from public, anon, authenticated;

-- Every morning at 07:00 UTC (08:00 in Lagos)
do $$
begin
  perform cron.unschedule('daily-health-email');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('daily-health-email', '0 7 * * *', 'select public.send_health_report()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;
