-- Phone alerts for admins: new apartment, new vacant apartment, new ID, payment needing a look (29 Dec 2026).
-- Safe to run more than once. No emails are sent for these (the notifications are stamped as already emailed).
-- Run AFTER 20261229120000_admin_new_member_alert.sql and 20261229140000_push_retry.sql.

-- 1. One helper that tells every active admin
create or replace function public.notify_admins(p_kind text, p_message text, p_link text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, message, link, emailed_at)
  select a.id, p_kind, p_message, p_link, now()
    from public.profiles a
   where a.is_admin and not coalesce(a.is_suspended, false);
$$;
revoke all on function public.notify_admins(text, text, text) from public, anon, authenticated;

-- 2. A new apartment from an owner
create or replace function public.alert_admins_new_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first text;
  v_admin boolean;
begin
  select coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'An owner'), coalesce(p.is_admin, false)
    into v_first, v_admin
    from public.profiles p where p.id = new.owner_id;
  if coalesce(v_admin, false) then
    return new;
  end if;
  perform public.notify_admins(
    'admin_new_apartment',
    'New apartment posted by ' || coalesce(v_first, 'an owner') || coalesce(' (' || nullif(btrim(coalesce(new.area, '')), '') || ')', '') || '. Tap to review.',
    '/admin/apartments'
  );
  return new;
end;
$$;
revoke all on function public.alert_admins_new_listing() from public, anon, authenticated;
drop trigger if exists alert_admins_new_listing_trg on public.listings;
create trigger alert_admins_new_listing_trg
  after insert on public.listings
  for each row execute function public.alert_admins_new_listing();

-- 3. A vacant apartment from an agent that is waiting for approval
create or replace function public.alert_admins_vacant_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first text;
begin
  if new.status is distinct from 'pending' or (tg_op = 'UPDATE' and old.status is not distinct from 'pending') then
    return new;
  end if;
  select coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'An agent')
    into v_first from public.profiles p where p.id = new.agent_id;
  perform public.notify_admins(
    'admin_new_vacant',
    'Vacant apartment from ' || coalesce(v_first, 'an agent') || ' needs approval. Tap to review.',
    '/admin/vacant'
  );
  return new;
end;
$$;
revoke all on function public.alert_admins_vacant_pending() from public, anon, authenticated;
drop trigger if exists alert_admins_vacant_pending_trg on public.vacant_apartments;
create trigger alert_admins_vacant_pending_trg
  after insert or update of status on public.vacant_apartments
  for each row execute function public.alert_admins_vacant_pending();

-- 4. A new ID waiting to be checked
create or replace function public.alert_admins_new_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first text;
begin
  if new.status is distinct from 'pending' then
    return new;
  end if;
  select coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'Someone')
    into v_first from public.profiles p where p.id = new.user_id;
  perform public.notify_admins(
    'admin_id_review',
    'New ID from ' || coalesce(v_first, 'someone') || ' is waiting to be checked. Tap to review.',
    '/admin/identity'
  );
  return new;
end;
$$;
revoke all on function public.alert_admins_new_id() from public, anon, authenticated;
drop trigger if exists alert_admins_new_id_trg on public.id_verifications;
create trigger alert_admins_new_id_trg
  after insert on public.id_verifications
  for each row execute function public.alert_admins_new_id();

-- 5. Payments that need a look (pending for 15 minutes or more). Checked every 5 minutes, one alert per batch.
alter table public.payments add column if not exists admin_alerted_at timestamptz;
-- Payments that are already waiting today do not trigger an alert
update public.payments set admin_alerted_at = now() where admin_alerted_at is null;

create or replace function public.alert_admins_stuck_payments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_n integer;
begin
  select coalesce(array_agg(id), '{}') into v_ids
    from public.payments
   where status = 'pending'
     and dismissed_at is null
     and admin_alerted_at is null
     and created_at < now() - interval '15 minutes'
     and created_at > now() - interval '2 days';
  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n = 0 then
    return 0;
  end if;
  update public.payments set admin_alerted_at = now() where id = any (v_ids);
  perform public.notify_admins(
    'admin_payment_review',
    case when v_n = 1 then '1 payment has been pending for 15 minutes or more. Check if it was paid.'
         else v_n || ' payments have been pending for 15 minutes or more. Check if they were paid.' end,
    '/admin/payments'
  );
  return v_n;
end;
$$;
revoke all on function public.alert_admins_stuck_payments() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('admin-stuck-payment-alert', '*/5 * * * *', 'select public.alert_admins_stuck_payments()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;
