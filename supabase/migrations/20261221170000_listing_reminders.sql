-- One reminder for owners who have not posted a listing (21 Dec 2026). Safe to run more than once.
--
-- Once a day (08:35 Lagos) an owner who finished sign-up, has NO listing, signed up 24+ hours ago
-- and has not been reminded gets ONE notification. The notification system emails it (the kind
-- name contains "reminder"). While the owner gift lasts (promo_cutoffs), it mentions the free point.
-- Safety: nothing is sent once about 70 emails have already gone out today (Resend free = 100 a day).
-- At most 30 per run. Nobody is reminded twice.

begin;

alter table public.profiles add column if not exists listing_reminded_at timestamptz;

create or replace function public.send_listing_reminders()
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
  select owner_gift_until into v_until from public.promo_cutoffs();
  if now() < v_until then
    v_free := ' Post your listing before '
      || to_char((v_until at time zone 'Africa/Lagos') - interval '1 day', 'FMDD FMMonth YYYY')
      || ' and get 1 free Connect Point.';
  end if;

  select count(*) into v_today from public.notifications
   where emailed_at is not null
     and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_today >= 70 then return 0; end if;

  for r in
    select p.id
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.user_type = 'owner'
       and p.avatar_url is not null
       and coalesce(p.is_admin, false) = false
       and coalesce(p.is_suspended, false) = false
       and p.listing_reminded_at is null
       and (p.signup_reminded_at is null or p.signup_reminded_at < now() - interval '24 hours')
       and u.email_confirmed_at is not null
       and u.created_at < now() - interval '24 hours'
       and not exists (select 1 from public.listings l where l.owner_id = p.id)
     order by u.created_at
     limit 30
  loop
    update public.profiles set listing_reminded_at = now() where id = r.id;
    perform public.group_notify(
      r.id, 'post_listing_reminder',
      'You joined VerifiedRoomie as someone with an apartment, but your listing is not posted yet. Seekers can only find you once it is live.' || v_free,
      '/listings/new');
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;
revoke all on function public.send_listing_reminders() from public, anon, authenticated;

-- Every day at 07:35 UTC (08:35 in Lagos)
do $$
begin
  perform cron.unschedule('listing-reminders');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('listing-reminders', '35 7 * * *', 'select public.send_listing_reminders()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

commit;
