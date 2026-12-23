-- Roommate requests now follow the same rule as owner requests:
-- a reminder on day 2, and the request ends after 3 days (the sender's Connect Point is returned).
-- Safe to run more than once.
create or replace function public.expire_roommate_requests()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select x.id, x.receiver_id from public.roommate_requests x
     where x.status = 'pending' and x.reminded_at is null
       and x.created_at < now() - interval '2 days' and x.created_at >= now() - interval '3 days'
  loop
    perform public.group_notify(
      r.receiver_id, 'roommate_request_reminder',
      'A seeker is still waiting for your answer to their roommate request. It ends in about a day.',
      '/requests'
    );
    update public.roommate_requests set reminded_at = now() where id = r.id;
  end loop;

  for r in
    select x.id, x.requester_id, split_part(p.full_name, ' ', 1) as other_name
      from public.roommate_requests x
      join public.profiles p on p.id = x.receiver_id
     where x.status = 'pending' and x.created_at < now() - interval '3 days'
  loop
    update public.profiles set connect_points = connect_points + 1 where id = r.requester_id;
    delete from public.roommate_requests where id = r.id;
    perform public.group_notify(
      r.requester_id, 'refund',
      'Your roommate request to ' || coalesce(nullif(r.other_name, ''), 'someone') ||
        ' was not answered in 3 days, so your Connect Point was returned.',
      '/roommates'
    );
  end loop;
end;
$$;
revoke all on function public.expire_roommate_requests() from public, anon, authenticated;

-- The hourly job runs more often now so a 3-day limit is respected closely
do $$
begin
  perform cron.unschedule('expire-roommate-requests');
exception when others then null;
end;
$$;
do $$
begin
  perform cron.schedule('expire-roommate-requests', '50 * * * *', 'select public.expire_roommate_requests()');
exception when others then
  raise notice 'The automatic expiry job could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;
