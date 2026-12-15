-- Dismiss payments that were started but never paid (people who only looked at the payment screen).
-- A dismissed payment is NOT deleted: it stays under "All" for the audit trail, it just leaves "Needs a look"
-- and the health and audit counts. If the person pays later, the normal confirmation still credits it.

alter table public.payments add column if not exists dismissed_at timestamptz;
alter table public.payments add column if not exists dismissed_by uuid;
alter table public.payments add column if not exists dismissed_note text;

-- 1. The list: dismissed payments leave "Needs a look" and show a "Dismissed" label under "All".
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
           (pay.user_id is null) as account_left
      from public.payments pay
      left join public.profiles p on p.id = pay.user_id
      left join auth.users u on u.id = pay.user_id
     where case p_filter
             when 'stuck' then pay.status = 'pending' and pay.dismissed_at is null and pay.created_at < now() - interval '15 minutes'
             when 'paid' then pay.status = 'paid'
             else true end
     order by pay.created_at desc
     limit 200
  ) x;
  return v;
end;
$$;
revoke all on function public.admin_list_payments(text) from public, anon;
grant execute on function public.admin_list_payments(text) to authenticated;

-- 2. The tab counts.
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
           'stuck', count(*) filter (where status = 'pending' and dismissed_at is null and created_at < now() - interval '15 minutes'),
           'paid',  count(*) filter (where status = 'paid'),
           'all',   count(*)
         ) into v
    from public.payments;
  return v;
end;
$$;
revoke all on function public.admin_payment_counts() from public, anon;
grant execute on function public.admin_payment_counts() to authenticated;

-- 3. Dismiss one payment. The website asks Paystack first and only calls this when Paystack says the
--    person did not pay. This function also refuses a paid payment and one started in the last 15 minutes.
create or replace function public.admin_dismiss_payment(p_id uuid, p_note text default null)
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
    raise exception 'This payment was paid. It cannot be dismissed.';
  end if;
  if v_pay.created_at > now() - interval '15 minutes' then
    raise exception 'This payment was started less than 15 minutes ago. The person may still be paying.';
  end if;
  update public.payments
     set dismissed_at = now(), dismissed_by = auth.uid(), dismissed_note = left(coalesce(p_note, ''), 300)
   where id = p_id;
end;
$$;
revoke all on function public.admin_dismiss_payment(uuid, text) from public, anon;
grant execute on function public.admin_dismiss_payment(uuid, text) to authenticated;

-- 4. The daily health email and the audit page should not count dismissed payments.
--    Patches the live functions that count them (aborts quietly if the text is not found).
do $$
declare
  r record;
  d text;
  n text;
begin
  for r in
    select p.oid
      from pg_proc p
      join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and p.prokind = 'f'
       and (pg_get_functiondef(p.oid) like '%where status <> ''paid'' and created_at < now() - interval ''15 minutes''%'
         or pg_get_functiondef(p.oid) like '%where status = ''pending'' and created_at < now() - interval ''1 hour''%')
  loop
    d := pg_get_functiondef(r.oid);
    n := replace(d,
      'where status <> ''paid'' and created_at < now() - interval ''15 minutes''',
      'where status <> ''paid'' and dismissed_at is null and created_at < now() - interval ''15 minutes''');
    n := replace(n,
      'where status = ''pending'' and created_at < now() - interval ''1 hour''',
      'where status = ''pending'' and dismissed_at is null and created_at < now() - interval ''1 hour''');
    if n <> d then
      execute n;
    end if;
  end loop;
end $$;
