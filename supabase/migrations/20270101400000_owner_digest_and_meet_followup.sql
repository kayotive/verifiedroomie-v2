-- Two gentle emails that help people connect (1 Jan 2027). Safe to run more than once.
--
--  1. Owners with a live apartment get "N new seekers joined near you" at most once every 7 days,
--     and only when there really are new seekers. One email carries the whole week (not one per
--     seeker) so it stays light on the daily email limit. No names and no apartment types are
--     ever included.
--  2. Seekers get "Did you get to meet?" 4 days after a connection was accepted, once per
--     connection, with a short safety reminder.
-- Both stop for the day when 70 emails have already been sent today. Both respect the normal
-- "Stop emails", suspended and paused rules.
-- To switch off:  select cron.unschedule('owner-seeker-digest');  select cron.unschedule('meet-followups');

begin;

alter table public.profiles    add column if not exists owner_digest_at timestamptz;
alter table public.connections add column if not exists followup_sent_at timestamptz;

create or replace function public.send_owner_seeker_digest()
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
  if v_today >= 70 then return 0; end if;

  for r in
    select o.id as owner_id,
           l.place,
           (select count(*) from public.profiles s
             where s.user_type = 'seeker'
               and s.avatar_url is not null
               and not coalesce(s.is_admin, false)
               and not coalesce(s.is_suspended, false)
               and not coalesce(s.is_paused, false)
               and coalesce(s.last_active_at, s.created_at) > now() - interval '14 days'
               and s.created_at > coalesce(o.owner_digest_at, now() - interval '7 days')
               and lower(btrim(coalesce(s.looking_state, ''))) = l.st) as n
      from public.profiles o
      join auth.users u on u.id = o.id
      join lateral (
        select lower(btrim(x.state)) as st,
               coalesce(nullif(btrim(x.area), ''), nullif(btrim(x.state), ''), 'your area') as place
          from public.listings x
         where x.owner_id = o.id and x.room_available and nullif(btrim(x.state), '') is not null
         order by x.created_at desc
         limit 1
      ) l on true
     where o.user_type = 'owner'
       and o.avatar_url is not null
       and u.email_confirmed_at is not null
       and not coalesce(o.is_admin, false)
       and not coalesce(o.is_suspended, false)
       and not coalesce(o.is_paused, false)
       and coalesce(o.last_active_at, o.created_at) > now() - interval '60 days'
       and (o.owner_digest_at is null or o.owner_digest_at < now() - interval '7 days')
       and not exists (select 1 from public.notifications n
                        where n.user_id = o.id and n.emailed_at is not null
                          and n.created_at > now() - interval '24 hours')
     order by o.owner_digest_at nulls first, u.created_at
     limit 20
  loop
    if r.n >= 1 then
      update public.profiles set owner_digest_at = now() where id = r.owner_id;
      perform public.group_notify(
        r.owner_id, 'owner_seeker_digest_reminder',
        r.n || ' new seeker' || case when r.n = 1 then '' else 's' end || ' joined VerifiedRoomie and ' ||
        case when r.n = 1 then 'is' else 'are' end || ' looking for a room in your state. Open People to see who would be a good fit for your apartment in ' || r.place || '.',
        '/people');
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.send_owner_seeker_digest() from public, anon, authenticated;

create or replace function public.send_meet_followups()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_n integer := 0;
  v_today integer;
  side record;
begin
  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 70 then return 0; end if;

  for c in
    select id, requester_id, receiver_id
      from public.connections
     where status = 'accepted'
       and followup_sent_at is null
       and accepted_at <= now() - interval '4 days'
       and accepted_at >= now() - interval '30 days'
     order by accepted_at
     limit 15
     for update
  loop
    update public.connections set followup_sent_at = now() where id = c.id;
    for side in
      select me.id as me_id, split_part(btrim(coalesce(o.full_name, '')), ' ', 1) as other_first
        from (values (c.requester_id, c.receiver_id), (c.receiver_id, c.requester_id)) as v(a, b)
        join public.profiles me on me.id = v.a and me.user_type = 'seeker'
        join public.profiles o on o.id = v.b
       where not coalesce(me.is_suspended, false)
         and not coalesce(o.is_suspended, false)
    loop
      perform public.group_notify(
        side.me_id, 'connection_followup_reminder',
        'Did you get to meet ' || coalesce(nullif(side.other_first, ''), 'the person you connected with') || '? Meeting in person is the best way to know if it will work. If it went well, congratulations. If not, nothing is lost, and you can keep looking.',
        '/requests');
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.send_meet_followups() from public, anon, authenticated;

-- Owner digest: daily 09:15 UTC (10:15 Lagos). Follow-ups: daily 10:10 UTC (11:10 Lagos).
do $$ begin perform cron.unschedule('owner-seeker-digest'); exception when others then null; end $$;
do $$ begin perform cron.unschedule('meet-followups'); exception when others then null; end $$;
do $$
begin
  perform cron.schedule('owner-seeker-digest', '15 9 * * *', 'select public.send_owner_seeker_digest()');
  perform cron.schedule('meet-followups', '10 10 * * *', 'select public.send_meet_followups()');
exception when others then
  raise notice 'Could not schedule the jobs here: %', sqlerrm;
end $$;

commit;
