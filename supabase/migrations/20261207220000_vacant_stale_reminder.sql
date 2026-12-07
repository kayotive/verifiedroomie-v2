-- Looking Together, Phase 2 follow-up: a reminder on day 25 asking an agent to confirm that an
-- apartment is still available. An apartment not confirmed for 30 days is hidden from groups,
-- so the agent gets one nudge (a notice and an email) before that happens.
--  * Runs once a day at 03:45. Each apartment is reminded once per confirmation: when the agent taps
--    "Still available" (or an admin approves it) the clock starts again.
--  * Only live apartments are reminded. Paused, rented, waiting or rejected ones are left alone.
-- Safe to run more than once.

alter table public.vacant_apartments
  add column if not exists stale_reminded_at timestamptz;

create or replace function public.remind_stale_vacant()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select a.id, a.agent_id, a.area, a.last_confirmed_at
      from public.vacant_apartments a
     where a.status = 'published'
       and a.last_confirmed_at < now() - interval '25 days'
       and (a.stale_reminded_at is null or a.stale_reminded_at < a.last_confirmed_at)
       for update of a
  loop
    update public.vacant_apartments set stale_reminded_at = now() where id = r.id;
    perform public.group_notify(
      r.agent_id, 'vacant_stale',
      case when r.last_confirmed_at < now() - interval '30 days'
        then 'Your vacant apartment in ' || r.area || ' is hidden from groups because it was not confirmed for 30 days. Tap "Still available" to show it again.'
        else 'Is your vacant apartment in ' || r.area || ' still available? Please confirm with one tap. If you do not, it will be hidden from groups after 30 days.'
      end,
      '/agent'
    );
  end loop;
end;
$$;
revoke all on function public.remind_stale_vacant() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('remind-stale-vacant', '45 3 * * *', 'select public.remind_stale_vacant()');
exception when others then
  raise notice 'The automatic reminder job could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;
