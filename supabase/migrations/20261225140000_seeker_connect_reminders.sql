-- "Connect with other seekers" reminder emails (25 Dec 2026). Safe to run more than once.
--
-- Who gets it: seekers only. Each email carries the person's first name (added when it is sent).
-- When: once a day at 09:05 Lagos the job picks seekers who are due. A seeker is due when:
--   * the last one was sent 4 or more days ago (or never), and fewer than 4 have been sent in total
--   * they have NOT yet done the thing we are asking for: they have never sent a roommate request,
--     are not in a Looking together group, and have never bought points
--   * the account is at least 2 days old, the email is confirmed, the photo is added
--   * they were active in the last 30 days, are not paused, not hidden from other seekers,
--     not suspended and not an admin
--   * no other email went to them in the last 24 hours
-- So people who act stop getting the email automatically, and nobody gets more than 4 in total.
-- Safety: nothing is sent once 60 emails have already gone out today (Resend free plan = 100 a day).
-- At most 20 per run. The ones waiting longest go first.
-- To switch it off:  select cron.unschedule('seeker-connect-reminders');

begin;

alter table public.profiles add column if not exists seeker_connect_at timestamptz;
alter table public.profiles add column if not exists seeker_connect_count integer not null default 0;

create or replace function public.seeker_connect_candidates(p_limit int default 20, p_user uuid default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.user_type = 'seeker'
     and p.avatar_url is not null
     and u.email_confirmed_at is not null
     and u.created_at < now() - interval '2 days'
     and not coalesce(p.is_admin, false)
     and not coalesce(p.is_suspended, false)
     and not coalesce(p.is_paused, false)
     and coalesce(p.visible_to_seekers, true)
     and coalesce(p.last_active_at, p.created_at) > now() - interval '30 days'
     and p.seeker_connect_count < 4
     and (p.seeker_connect_at is null or p.seeker_connect_at < now() - interval '4 days')
     and not exists (select 1 from public.roommate_requests r where r.requester_id = p.id)
     and not exists (select 1 from public.group_members g where g.user_id = p.id)
     and not exists (select 1 from public.payments pay where pay.user_id = p.id)
     and not exists (select 1 from public.notifications n
                      where n.user_id = p.id and n.emailed_at is not null
                        and n.created_at > now() - interval '24 hours')
     and (p_user is null or p.id = p_user)
   order by p.seeker_connect_at nulls first, u.created_at
   limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;
revoke all on function public.seeker_connect_candidates(int, uuid) from public, anon, authenticated;
grant execute on function public.seeker_connect_candidates(int, uuid) to service_role;

create or replace function public.send_seeker_connect_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_n integer := 0;
  v_today integer;
  v_next integer;
  v_msg text;
begin
  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 60 then return 0; end if;

  for r in
    select c.id, p.seeker_connect_count as cnt
      from public.seeker_connect_candidates(20) as c(id)
      join public.profiles p on p.id = c.id
  loop
    v_next := r.cnt + 1;
    v_msg := case v_next
      when 1 then 'Finding a place is easier with the right person beside you. On VerifiedRoomie you can connect with other seekers in your state, whether you prefer a man, a woman or either, and look for a place together.'
      when 2 then 'Two or more people can share one apartment and split the rent, so a place that is too expensive alone can become affordable together. Find a roommate, or start a Looking together group of 2 to 6 people and search as a team.'
      when 3 then 'Anyone can send the first request. You do not have to wait to be found, because the person you would get along with may be waiting for someone to say hello first. If another seeker sends you a request, accepting costs nothing.'
      else 'A last note from us: other seekers in your state are looking for a roommate right now. When you are ready, open Find roommates, pick someone who fits what you want and send your request.'
    end;
    update public.profiles
       set seeker_connect_at = now(), seeker_connect_count = v_next
     where id = r.id;
    perform public.group_notify(r.id, 'seeker_connect_reminder_' || v_next, v_msg, '/roommates');
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.send_seeker_connect_reminders() from public, anon, authenticated;

-- Every day at 08:05 UTC (09:05 in Lagos)
do $$
begin
  perform cron.unschedule('seeker-connect-reminders');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('seeker-connect-reminders', '5 8 * * *', 'select public.send_seeker_connect_reminders()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
