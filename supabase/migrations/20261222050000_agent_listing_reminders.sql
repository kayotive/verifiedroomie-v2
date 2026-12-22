-- Daily "post your first listing" reminder now also reaches agents (22 Dec 2026). Safe to run more than once.
-- Agents with NO vacant apartment get ONE reminder (kind post_apartment_reminder, emailed because the name
-- contains "reminder"). Same safety limits as before: 24h+ old accounts, 30 per run, nothing once ~70 emails went out today.

begin;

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
    select p.id, p.user_type
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.user_type in ('owner', 'agent')
       and p.avatar_url is not null
       and coalesce(p.is_admin, false) = false
       and coalesce(p.is_suspended, false) = false
       and p.listing_reminded_at is null
       and (p.signup_reminded_at is null or p.signup_reminded_at < now() - interval '24 hours')
       and u.email_confirmed_at is not null
       and u.created_at < now() - interval '24 hours'
       and (
         (p.user_type = 'owner' and not exists (select 1 from public.listings l where l.owner_id = p.id))
         or (p.user_type = 'agent' and not exists (select 1 from public.vacant_apartments v where v.agent_id = p.id))
       )
     order by u.created_at
     limit 30
  loop
    update public.profiles set listing_reminded_at = now() where id = r.id;
    if r.user_type = 'agent' then
      perform public.group_notify(
        r.id, 'post_apartment_reminder',
        'You joined VerifiedRoomie as an agent, but you have not posted a vacant apartment yet. Groups and seekers can only find you once an apartment is live. Posting is free, and our team checks each apartment before it shows.',
        '/agent/new');
    else
      perform public.group_notify(
        r.id, 'post_listing_reminder',
        'You joined VerifiedRoomie as someone with an apartment, but your listing is not posted yet. Seekers can only find you once it is live.' || v_free,
        '/listings/new');
    end if;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;
revoke all on function public.send_listing_reminders() from public, anon, authenticated;

commit;
