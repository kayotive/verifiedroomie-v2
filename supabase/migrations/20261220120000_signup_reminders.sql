-- One reminder email for sign-ups that were never finished (20 Dec 2026). Safe to run more than once.
--
-- Once a day (08:25 Lagos) people who signed up 20+ hours ago, are still not finished and have not been
-- reminded get ONE notification. The notification system emails it (the kind name contains "reminder").
--   * email never confirmed  -> "confirm_email_reminder" (only while the account is under 47 hours old)
--   * email confirmed        -> "finish_signup_reminder"
-- Before 25 Dec 2026 the message also mentions the free Connect Point.
-- Safety: nothing is sent once about 70 emails have already gone out today (Resend free plan = 100 a day);
-- the rest wait for tomorrow. At most 30 reminders per run.

begin;

alter table public.profiles add column if not exists signup_reminded_at timestamptz;

create or replace function public.send_signup_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_sent integer := 0;
  v_until timestamptz;
  v_free text := '';
  v_today integer;
begin
  select welcome_until into v_until from public.promo_cutoffs();
  if now() < v_until then
    v_free := ' Finish before 25 December 2026 to get 1 free Connect Point.';
  end if;

  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 70 then return 0; end if;

  for r in
    select p.id, (u.email_confirmed_at is not null) as confirmed
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.user_type is null
       and coalesce(p.is_admin, false) = false
       and p.signup_reminded_at is null
       and u.created_at < now() - interval '20 hours'
       and (u.email_confirmed_at is not null or u.created_at > now() - interval '47 hours')
     order by u.created_at
     limit 30
  loop
    update public.profiles set signup_reminded_at = now() where id = r.id;
    if r.confirmed then
      perform public.group_notify(
        r.id, 'finish_signup_reminder',
        'Your VerifiedRoomie account is almost ready. Add your photo and tell us whether you have an apartment or are looking for one.' || v_free,
        '/login');
    else
      perform public.group_notify(
        r.id, 'confirm_email_reminder',
        'Your VerifiedRoomie sign-up is not finished yet. Please confirm your email address to continue.' || v_free,
        '/login');
    end if;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;
revoke all on function public.send_signup_reminders() from public, anon, authenticated;

-- Every day at 07:25 UTC (08:25 in Lagos)
do $$
begin
  perform cron.unschedule('signup-reminders');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('signup-reminders', '25 7 * * *', 'select public.send_signup_reminders()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
