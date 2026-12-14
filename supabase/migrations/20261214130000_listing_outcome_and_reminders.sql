-- Listings that have done their job (14 Dec 2026). Safe to run more than once.
--
--   1. We now remember WHEN a connection was accepted (connections.accepted_at).
--   2. Five days after an owner accepted a connection on a live listing, the owner gets one notice and
--      an email asking "Did you find your roommate?" (once per listing).
--   3. Roommate listings get the same day-25 reminder that agent apartments already had, before the
--      listing is hidden from the feed on day 30.
--   Both run once a day at night. Confirming a listing starts its clock again.

alter table public.connections add column if not exists accepted_at timestamptz;

-- Existing accepted connections: use the date the request was sent as the best guess
update public.connections set accepted_at = created_at where status = 'accepted' and accepted_at is null;

create or replace function public.set_connection_accepted_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    new.accepted_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists set_connection_accepted_at_trg on public.connections;
create trigger set_connection_accepted_at_trg
  before update of status on public.connections
  for each row execute function public.set_connection_accepted_at();

alter table public.listings
  add column if not exists stale_reminded_at timestamptz,
  add column if not exists outcome_nudged_at timestamptz;

-- Day-25 reminder to owners
create or replace function public.remind_stale_listings()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select l.id, l.owner_id, coalesce(nullif(l.area, ''), nullif(l.state, ''), 'your area') as place
      from public.listings l
     where l.room_available
       and l.last_confirmed_at < now() - interval '25 days'
       and l.last_confirmed_at >= now() - interval '30 days'
       and (l.stale_reminded_at is null or l.stale_reminded_at < l.last_confirmed_at)
       for update of l
  loop
    update public.listings set stale_reminded_at = now() where id = r.id;
    perform public.group_notify(
      r.owner_id, 'listing_stale',
      'Is your listing in ' || r.place || ' still available? Please confirm with one tap. If you do not, it will be hidden from the feed in about 5 days.',
      '/listings/' || r.id::text
    );
  end loop;
end;
$$;
revoke all on function public.remind_stale_listings() from public, anon, authenticated;

-- "Did you find your roommate?" five days after a connection was accepted
create or replace function public.nudge_listing_outcomes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select l.id, l.owner_id, coalesce(nullif(l.area, ''), nullif(l.state, ''), 'your area') as place
      from public.listings l
     where l.room_available
       and l.outcome_nudged_at is null
       and exists (
         select 1 from public.connections c
          where c.listing_id = l.id
            and c.status = 'accepted'
            and c.accepted_at <= now() - interval '5 days'
            and c.accepted_at >= now() - interval '45 days')
       for update of l
  loop
    update public.listings set outcome_nudged_at = now() where id = r.id;
    perform public.group_notify(
      r.owner_id, 'listing_outcome_nudge',
      'You connected with someone about your listing in ' || r.place || '. Did you find your roommate? One tap closes the listing and keeps VerifiedRoomie fresh for everyone.',
      '/listings/' || r.id::text || '?found=1'
    );
  end loop;
end;
$$;
revoke all on function public.nudge_listing_outcomes() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('remind-stale-listings', '50 3 * * *', 'select public.remind_stale_listings()');
  perform cron.schedule('nudge-listing-outcomes', '55 3 * * *', 'select public.nudge_listing_outcomes()');
exception when others then
  raise notice 'The automatic jobs could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;
