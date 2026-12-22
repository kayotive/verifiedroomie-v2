-- Announcements can now be up to 1000 characters (was 300). Safe to run more than once.

begin;

drop function if exists public.admin_send_broadcast(text, text, text, boolean);
create function public.admin_send_broadcast(p_message text, p_audience text, p_link text default null, p_email boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  msg text := btrim(coalesce(p_message, ''));
  lnk text := nullif(btrim(coalesce(p_link, '')), '');
  n int;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_audience not in ('everyone', 'seekers', 'owners', 'agents') then
    raise exception 'Choose who should get the message.';
  end if;
  if char_length(msg) < 10 or char_length(msg) > 1000 then
    raise exception 'Write between 10 and 1000 characters.';
  end if;
  if lnk is not null and (left(lnk, 1) <> '/' or left(lnk, 2) = '//') then
    raise exception 'The link must be a page on this site, for example /feed.';
  end if;
  if (select count(*) from public.admin_broadcasts where created_at > now() - interval '24 hours') >= 3 then
    raise exception 'You already sent 3 announcements today. Please wait, so people are not flooded.';
  end if;
  n := public.admin_broadcast_preview(p_audience);
  if n = 0 then
    raise exception 'Nobody is in that group.';
  end if;
  if p_email and n > 80 then
    raise exception 'Emailing more than 80 people at once could use up the daily email allowance. Send it in the app only, or choose a smaller group.';
  end if;

  -- In-app only: mark the email as already handled so the email system skips it
  insert into public.notifications (user_id, kind, message, link, emailed_at)
  select p.id, 'announcement', msg, lnk, case when p_email then null else now() end
    from public.profiles p
   where not coalesce(p.is_suspended, false)
     and (p_audience = 'everyone' or p.user_type = case p_audience
            when 'seekers' then 'seeker' when 'owners' then 'owner' when 'agents' then 'agent' end);

  insert into public.admin_broadcasts (admin_id, audience, message, link, recipients, also_email)
  values (auth.uid(), p_audience, msg, lnk, n, coalesce(p_email, false));
  insert into public.admin_log (admin_id, kind, place, reason)
  values (auth.uid(), 'broadcast_sent', p_audience || ' (' || n || ')', msg);
  return n;
end;
$$;
revoke all on function public.admin_send_broadcast(text, text, text, boolean) from public, anon;
grant execute on function public.admin_send_broadcast(text, text, text, boolean) to authenticated;

commit;
