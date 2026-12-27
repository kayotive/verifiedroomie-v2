-- Payments page: a new "Never paid" tab (payments you checked with Paystack and dismissed),
-- plus a "Put back" button that sends a dismissed payment back to "Needs a look". Safe to run more than once.

-- 1. The list: new filter 'dismissed'
create or replace function public.admin_list_payments(p_filter text default 'stuck')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb) into v
  from (
    select pay.id, pay.tx_ref, pay.user_id,
           coalesce(p.full_name, pay.buyer_name) as person_name,
           coalesce(u.email, pay.buyer_email) as person_email,
           pay.plan_id, pay.points, pay.amount_kobo, pay.status, pay.created_at, pay.paid_at,
           (pay.credited_by is not null) as credited_by_hand, pay.credit_note,
           (pay.status = 'pending' and pay.dismissed_at is null and pay.created_at < now() - interval '15 minutes') as stuck,
           (pay.status = 'pending' and pay.dismissed_at is not null) as dismissed,
           pay.dismissed_at,
           pay.dismissed_note,
           (pay.user_id is null) as account_left
      from public.payments pay
      left join public.profiles p on p.id = pay.user_id
      left join auth.users u on u.id = pay.user_id
     where case p_filter
             when 'stuck' then pay.status = 'pending' and pay.dismissed_at is null and pay.created_at < now() - interval '15 minutes'
             when 'paid' then pay.status = 'paid'
             when 'dismissed' then pay.status = 'pending' and pay.dismissed_at is not null
             else true end
     order by pay.created_at desc
     limit 200
  ) x;
  return v;
end;
$$;
revoke all on function public.admin_list_payments(text) from public, anon;
grant execute on function public.admin_list_payments(text) to authenticated;

-- 2. The tab counts
create or replace function public.admin_payment_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select jsonb_build_object(
           'stuck',     count(*) filter (where status = 'pending' and dismissed_at is null and created_at < now() - interval '15 minutes'),
           'paid',      count(*) filter (where status = 'paid'),
           'dismissed', count(*) filter (where status = 'pending' and dismissed_at is not null),
           'all',       count(*)
         ) into v
    from public.payments;
  return v;
end;
$$;
revoke all on function public.admin_payment_counts() from public, anon;
grant execute on function public.admin_payment_counts() to authenticated;

-- 3. Put a dismissed payment back (it returns to "Needs a look"). A paid payment cannot be touched.
create or replace function public.admin_restore_payment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select * into v_pay from public.payments where id = p_id for update;
  if not found then
    raise exception 'Payment not found.';
  end if;
  if v_pay.status = 'paid' then
    raise exception 'This payment was paid. Nothing to put back.';
  end if;
  if v_pay.dismissed_at is null then
    raise exception 'This payment was not dismissed.';
  end if;
  update public.payments
     set dismissed_at = null, dismissed_by = null, dismissed_note = null
   where id = p_id;
end;
$$;
revoke all on function public.admin_restore_payment(uuid) from public, anon;
grant execute on function public.admin_restore_payment(uuid) to authenticated;
