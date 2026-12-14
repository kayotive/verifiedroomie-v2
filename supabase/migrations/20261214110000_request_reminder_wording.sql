-- Fixes the wording of the connection-request reminder after the move to 3 days (14 Dec 2026).
-- Only the sentences change: "2 days left" becomes "about a day left". Everything else is as it was.

create or replace function public.expire_requests()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_cost int := 1; -- Connect Points a request costs
begin
  -- 1. Expire: requests still waiting after 3 days are removed and the sender is refunded.
  --    Only rows that are STILL pending are touched, so an accepted or declined request is never affected.
  with gone as (
    delete from public.connections c
    where c.status = 'pending'
      and c.created_at <= now() - interval '3 days'
    returning c.requester_id
  ),
  per as (
    select requester_id, count(*)::int as n from gone group by requester_id
  ),
  paid as (
    update public.profiles p
    set connect_points = p.connect_points + v_cost * per.n
    from per
    where p.id = per.requester_id
    returning p.id
  )
  insert into public.notifications (id, user_id, kind, message, link, created_at)
  select
    gen_random_uuid(),
    per.requester_id,
    'refund',
    case when per.n = 1
      then 'A connection request you sent expired after 3 days without a reply. Your Connect Point has been returned.'
      else per.n::text || ' connection requests you sent expired after 3 days without a reply. Your ' || (v_cost * per.n)::text || ' Connect Points have been returned.'
    end,
    '/feed',
    now()
  from per;

  -- 2. Remind owners once, when a request has been waiting 2 days (about a day left).
  with due as (
    update public.connections c
    set reminded_at = now()
    where c.status = 'pending'
      and c.reminded_at is null
      and c.created_at <= now() - interval '2 days'
    returning c.receiver_id
  ),
  per as (
    select receiver_id, count(*)::int as n from due group by receiver_id
  )
  insert into public.notifications (id, user_id, kind, message, link, created_at)
  select
    gen_random_uuid(),
    per.receiver_id,
    'request_reminder',
    case when per.n = 1
      then 'A connection request is still waiting for your answer. It will expire in about a day.'
      else per.n::text || ' connection requests are still waiting for your answer. They will expire in about a day.'
    end,
    '/requests',
    now()
  from per;
end;
$function$;
