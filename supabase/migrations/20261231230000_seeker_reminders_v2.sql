-- Seeker "connect with each other" reminders, version 2 (31 Dec 2026). Safe to run more than once.
--  * 5 emails instead of 4, with a new idea in each one
--  * gaps after the first: 3, 3, 4 and 5 days, so about two weeks in all
--  * sent at 18:30 Lagos (17:30 UTC) instead of 09:05
-- Who gets them is unchanged: seekers who have not sent a roommate request, are not in a group
-- and have never bought points. People already part-way through carry on from where they are.
-- To switch it off:  select cron.unschedule('seeker-connect-reminders');

begin;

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
     and p.seeker_connect_count < 5
     and (p.seeker_connect_at is null
          or p.seeker_connect_at < now() - (case p.seeker_connect_count when 1 then 3 when 2 then 3 when 3 then 4 else 5 end) * interval '1 day')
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
      when 1 then 'Rent is the biggest bill for most people, and it is lighter when two people carry it. On VerifiedRoomie every seeker has a profile photo our team has checked, and you choose who you share with: a man, a woman or either. Open Find roommates, look at who is in your state and say hello.'
      when 2 then 'Who would you want to share your place with? You pick: a man, a woman or either. Good housemates often become close friends, and sometimes business partners. Look through the profiles, read the short intros and choose someone who fits the way you live.'
      when 3 then 'A place that is too expensive alone may not be too expensive together. Share a ₦900,000 apartment between two people and it is ₦450,000 each a year. You can also start a Looking together group of 2 to 6 people and search as a team.'
      when 4 then 'The person you would get along with may be waiting for someone to say hello first, and you can be that person. If they do not answer within 3 days your point comes back. And if another seeker sends you a request, accepting is always free.'
      else 'This is our last note about this. Seekers in your state are active on VerifiedRoomie, and the right roommate can make a good place affordable. Whenever you are ready, open Find roommates and send your first request.'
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


-- Every day at 17:30 UTC (18:30 in Lagos)
do $$
begin
  perform cron.unschedule('seeker-connect-reminders');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('seeker-connect-reminders', '30 17 * * *', 'select public.send_seeker_connect_reminders()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
