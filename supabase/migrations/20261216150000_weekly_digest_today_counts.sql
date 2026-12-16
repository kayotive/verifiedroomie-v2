-- 16 Dec 2026: a weekly audit email for the owner only, and a "new today" count for the admin dashboard.
-- Safe to run more than once. Nothing about people, points or payments is changed.

-- 1. Small private settings table (no one can read it from the app; only the database functions use it)
create table if not exists public.admin_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_settings enable row level security;
revoke all on public.admin_settings from public, anon, authenticated;

-- 2. New people today, for the dashboard (admins only)
create or replace function public.admin_today_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := (((now() at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos');
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  return jsonb_build_object(
    'joined_today', (select count(*) from public.profiles where created_at >= v_start),
    'joined_yesterday', (select count(*) from public.profiles where created_at >= v_start - interval '1 day' and created_at < v_start),
    'active_today', (select count(*) from public.profiles where last_active_at >= v_start)
  );
end;
$$;
revoke all on function public.admin_today_counts() from public, anon;
grant execute on function public.admin_today_counts() to authenticated;

-- 3. The weekly email: only the admin named in admin_settings (key weekly_digest_user) receives it
create or replace function public.send_weekly_audit_digest()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_new int;
  v_prev int;
  v_active int;
  v_buys int;
  v_naira numeric;
  v_refund numeric;
  v_flags int;
  v_msg text;
begin
  select nullif(value, '')::uuid into v_user from public.admin_settings where key = 'weekly_digest_user';
  if v_user is null then
    return 0;
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_user and p.is_admin and not coalesce(p.is_suspended, false)) then
    return 0;
  end if;

  select count(*) into v_new from public.profiles where created_at > now() - interval '7 days';
  select count(*) into v_prev from public.profiles where created_at > now() - interval '14 days' and created_at <= now() - interval '7 days';
  select count(*) into v_active from public.profiles where last_active_at > now() - interval '7 days';
  select count(*), coalesce(sum(amount_kobo), 0) / 100.0 into v_buys, v_naira
    from public.payments where status = 'paid' and paid_at > now() - interval '7 days';
  select coalesce(sum(amount_kobo), 0) / 100.0 into v_refund from public.payment_refunds where at > now() - interval '7 days';
  select coalesce(sum(jsonb_array_length(f -> 'people')), 0) into v_flags from jsonb_array_elements(public.audit_flags_data()) f;

  v_msg := left('Weekly audit, last 7 days: ' || v_new || ' joined (' || v_prev || ' the week before), '
        || v_active || ' active, '
        || v_buys || ' ' || case when v_buys = 1 then 'purchase' else 'purchases' end
        || ' (N' || to_char(v_naira, 'FM999,999,990') || ')'
        || case when v_refund > 0 then ', N' || to_char(v_refund, 'FM999,999,990') || ' refunded' else '' end
        || '. ' || case when v_flags > 0 then v_flags || ' warning ' || case when v_flags = 1 then 'flag needs' else 'flags need' end || ' a look.'
                        else 'No warning flags.' end, 280);

  perform public.group_notify(v_user, 'audit_weekly', v_msg, '/admin/audit?tab=overview');
  return 1;
end;
$$;
revoke all on function public.send_weekly_audit_digest() from public, anon, authenticated;

-- Every Monday at 08:30 Lagos time
do $$
begin
  perform cron.unschedule('weekly-audit-email');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('weekly-audit-email', '30 7 * * 1', 'select public.send_weekly_audit_digest()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

-- 4. Let the system health page watch the new job too
do $$
declare
  d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'health_snapshot' and p.pronamespace = 'public'::regnamespace;
  if d is null then
    raise notice 'health_snapshot not found; skipped.';
  elsif d like '%weekly-audit-email%' then
    raise notice 'health_snapshot already watches the weekly job.';
  elsif d not like '%''daily-audit-email'']%' then
    raise notice 'health_snapshot has an unexpected shape; not changed.';
  else
    d := replace(d, '''daily-audit-email'']', '''daily-audit-email'', ''weekly-audit-email'']');
    execute d;
  end if;
end $$;
