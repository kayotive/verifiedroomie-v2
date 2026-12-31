-- Phone alert for admins when a payment succeeds (31 Dec 2026). Safe to run more than once.
-- Fires the moment a payment turns 'paid' (by the payment provider or credited by hand by an admin).
-- No email is sent. Needs public.notify_admins from 20261229200000_admin_review_alerts.sql.

create or replace function public.alert_admins_payment_received()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_type text;
  v_naira bigint := round(new.amount_kobo / 100.0);
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos';
  v_today_amount bigint;
  v_today_count int;
  v_first boolean;
  v_msg text;
begin
  if new.status is distinct from 'paid' or old.status is not distinct from 'paid' then
    return new;
  end if;

  select coalesce(nullif(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), ''), 'Someone')
         || coalesce(' ' || nullif(left(split_part(btrim(coalesce(p.full_name, '')), ' ', 2), 1), '') || '.', ''),
         case p.user_type when 'owner' then 'Owner' when 'seeker' then 'Seeker' when 'agent' then 'Agent' else 'Member' end
    into v_name, v_type
    from public.profiles p where p.id = new.user_id;

  select coalesce(sum(round(amount_kobo / 100.0)), 0), count(*)
    into v_today_amount, v_today_count
    from public.payments where status = 'paid' and paid_at >= v_day_start;

  v_first := not exists (
    select 1 from public.payments o where o.user_id = new.user_id and o.status = 'paid' and o.id <> new.id
  );

  v_msg := '₦' || to_char(v_naira, 'FM999,999,999') || ' from ' || coalesce(v_name, 'Someone')
        || ' (' || coalesce(v_type, 'Member') || ') · ' || initcap(replace(new.plan_id, '_', ' '))
        || ', ' || new.points || ' points.'
        || case when v_first then ' First purchase.' else '' end
        || case when new.credited_by is not null then ' Credited by an admin.' else '' end
        || ' Today: ₦' || to_char(v_today_amount, 'FM999,999,999')
        || ' (' || v_today_count || ' payment' || case when v_today_count = 1 then '' else 's' end || ').';

  perform public.notify_admins('admin_payment_paid', v_msg, '/admin/payments?tab=paid');
  return new;
end;
$$;
revoke all on function public.alert_admins_payment_received() from public, anon, authenticated;

drop trigger if exists alert_admins_payment_received_trg on public.payments;
create trigger alert_admins_payment_received_trg
  after update of status on public.payments
  for each row execute function public.alert_admins_payment_received();
