-- Audit extras (10 Dec 2026): document-view log, person audit, warning flags, refunds and mismatches,
-- business health, and a daily audit email. Safe to run more than once.
-- Run AFTER 20261210300000_admin_audit.sql.

-- ============================================================
-- 1. Who looked at private documents
-- ============================================================
create table if not exists public.admin_document_views (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  admin_id uuid,
  person_id uuid,
  doc_kind text not null          -- id_document
);
create index if not exists admin_document_views_time_idx on public.admin_document_views (at desc);
create index if not exists admin_document_views_person_idx on public.admin_document_views (person_id, at desc);
alter table public.admin_document_views enable row level security;
revoke all on public.admin_document_views from anon, authenticated;

-- The identity page calls this each time it opens people's documents. The same admin opening the same
-- document again within 10 minutes (a page refresh) is counted once.
create or replace function public.log_document_views(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  it jsonb;
  v_person uuid;
  v_kind text;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_person := nullif(it ->> 'person_id', '')::uuid;
    v_kind := coalesce(nullif(it ->> 'kind', ''), 'id_document');
    if v_person is not null and not exists (
      select 1 from public.admin_document_views d
       where d.admin_id = auth.uid() and d.person_id = v_person and d.doc_kind = v_kind
         and d.at > now() - interval '10 minutes'
    ) then
      insert into public.admin_document_views (admin_id, person_id, doc_kind) values (auth.uid(), v_person, v_kind);
    end if;
  end loop;
end;
$$;
revoke all on function public.log_document_views(jsonb) from public, anon;
grant execute on function public.log_document_views(jsonb) to authenticated;

-- ============================================================
-- 2. Refunds and payment mismatches
-- ============================================================
create table if not exists public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  amount_kobo integer not null check (amount_kobo > 0),
  points_taken integer not null default 0,
  reason text not null,
  admin_id uuid
);
create index if not exists payment_refunds_time_idx on public.payment_refunds (at desc);
alter table public.payment_refunds enable row level security;
revoke all on public.payment_refunds from anon, authenticated;

create table if not exists public.payment_mismatches (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  tx_ref text not null,
  expected_kobo integer,
  squad_amount numeric,
  note text
);
alter table public.payment_mismatches enable row level security;
revoke all on public.payment_mismatches from anon, authenticated;

-- Records money handed back to a buyer (you do the refund in Squad; this records it here so the totals stay true).
create or replace function public.admin_record_refund(p_payment uuid, p_amount_kobo integer, p_reason text, p_take_points boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
  v_already integer;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_take integer := 0;
  v_bal integer;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'Write why the money was returned (at least 10 characters).';
  end if;
  select * into v_pay from public.payments where id = p_payment for update;
  if not found or v_pay.status <> 'paid' then
    raise exception 'Only a paid purchase can be refunded.';
  end if;
  select coalesce(sum(amount_kobo), 0) into v_already from public.payment_refunds where payment_id = p_payment;
  if p_amount_kobo is null or p_amount_kobo < 1 or p_amount_kobo + v_already > v_pay.amount_kobo then
    raise exception 'The refund amount is more than what is left of this payment.';
  end if;
  if p_take_points and v_pay.user_id is not null then
    select connect_points into v_bal from public.profiles where id = v_pay.user_id for update;
    v_take := least(coalesce(v_bal, 0), round(v_pay.points::numeric * p_amount_kobo / v_pay.amount_kobo)::integer);
    if v_take > 0 then
      perform set_config('vr.reason', 'refund_reversal', true);
      update public.profiles set connect_points = connect_points - v_take where id = v_pay.user_id;
      perform set_config('vr.reason', '', true);
    end if;
  end if;
  insert into public.payment_refunds (payment_id, amount_kobo, points_taken, reason, admin_id)
  values (p_payment, p_amount_kobo, v_take, v_reason, auth.uid());
  insert into public.admin_log (admin_id, person_id, kind, place, reason)
  values (auth.uid(), v_pay.user_id, 'refund_recorded', (p_amount_kobo / 100) || ' naira', v_reason);
end;
$$;
revoke all on function public.admin_record_refund(uuid, integer, text, boolean) from public, anon;
grant execute on function public.admin_record_refund(uuid, integer, text, boolean) to authenticated;

-- ============================================================
-- 3. Warning flags (used by the audit page and the daily email)
-- ============================================================
create or replace function public.audit_flags_data()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_array(
    jsonb_build_object('key', 'burst', 'title', 'New accounts sending many requests',
      'help', 'Joined in the last 3 days and already sent 5 or more requests. Could be a real keen person, or someone spamming.',
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'detail', c.n || ' requests sent'))
                            from public.profiles p
                            join (select requester_id, count(*) as n from public.connections group by 1) c on c.requester_id = p.id
                           where p.created_at > now() - interval '3 days' and c.n >= 5 and not p.is_admin), '[]'::jsonb)),
    jsonb_build_object('key', 'reports', 'title', 'Several reports against one person',
      'help', '3 or more reports against the same person.',
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'detail', r.n || ' reports'))
                            from (select reported_user_id, count(*) as n from public.reports group by 1 having count(*) >= 3) r
                            join public.profiles p on p.id = r.reported_user_id), '[]'::jsonb)),
    jsonb_build_object('key', 'switchers', 'title', 'Switching role often',
      'help', 'Changed role 2 or more times in the last 30 days.',
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'detail', s.n || ' switches in 30 days'))
                            from (select user_id, count(*) as n from public.role_switches where created_at > now() - interval '30 days' group by 1 having count(*) >= 2) s
                            join public.profiles p on p.id = s.user_id), '[]'::jsonb)),
    jsonb_build_object('key', 'phones', 'title', 'Same phone number on more than one account',
      'help', 'The sign-up form checks this, but the database does not yet, so this list shows any that got through.',
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'detail', 'phone ending ' || right(d.phone, 4) || ' used by ' || x.n || ' accounts'))
                            from public.private_details d
                            join (select phone, count(*) as n from public.private_details where phone is not null and phone <> '' group by 1 having count(*) > 1) x on x.phone = d.phone
                            join public.profiles p on p.id = d.id), '[]'::jsonb)),
    jsonb_build_object('key', 'attempts', 'title', 'Many unpaid checkouts',
      'help', '5 or more checkouts started and not paid in the last 24 hours.',
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'detail', a.n || ' unpaid checkouts'))
                            from (select user_id, count(*) as n from public.payments where status = 'pending' and created_at > now() - interval '1 day' and user_id is not null group by 1 having count(*) >= 5) a
                            join public.profiles p on p.id = a.user_id), '[]'::jsonb)),
    jsonb_build_object('key', 'freepoints', 'title', 'Points with no purchase behind them',
      'help', 'Holds points but never bought any, was not credited by an admin and did not start with them. Points may have been added outside the app.',
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'detail', p.connect_points || ' points'))
                            from public.profiles p
                           where p.connect_points > 0 and not p.is_admin
                             and not exists (select 1 from public.points_ledger l
                                              where l.user_id = p.id and l.reason in ('purchase', 'admin_credit', 'opening_balance', 'launch_reset'))), '[]'::jsonb))
  );
$$;
revoke all on function public.audit_flags_data() from public, anon, authenticated;

-- ============================================================
-- 4. The audit report: one function, one section at a time
-- ============================================================
create or replace function public.admin_audit(p_section text, p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
  v_from timestamptz;
  v_to timestamptz;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  if p_section = 'overview' then
    select jsonb_build_object(
      'total_users', (select count(*) from public.profiles),
      'by_role', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(user_type, 'not_set') as k, count(*) as n from public.profiles group by 1) x),
      'by_gender', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(gender, 'not_set') as k, count(*) as n from public.profiles group by 1) x),
      'role_gender', (select coalesce(jsonb_agg(jsonb_build_object('role', r, 'gender', g, 'n', n) order by r, g), '[]'::jsonb)
                        from (select coalesce(user_type, 'not_set') as r, coalesce(gender, 'not_set') as g, count(*) as n from public.profiles group by 1, 2) x),
      'id_verified', (select count(*) from public.profiles where id_verified),
      'suspended', (select count(*) from public.profiles where is_suspended),
      'paused', (select count(*) from public.profiles where is_paused),
      'admins', (select count(*) from public.profiles where is_admin),
      'active_7d', (select count(*) from public.profiles where last_active_at > now() - interval '7 days'),
      'new_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
      'new_30d', (select count(*) from public.profiles where created_at > now() - interval '30 days'),
      'weekly', (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'n', n) order by wk), '[]'::jsonb)
                   from (select to_char(date_trunc('week', created_at at time zone 'Africa/Lagos'), 'DD Mon') as w,
                                date_trunc('week', created_at at time zone 'Africa/Lagos') as wk, count(*) as n
                           from public.profiles where created_at > now() - interval '8 weeks' group by 1, 2) q),
      'left_total', (select count(*) from public.account_deletions),
      'left_by_role', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(user_type, 'not_set') as k, count(*) as n from public.account_deletions group by 1) x)
    ) into v;
    return v;

  elsif p_section = 'money' then
    v_from := case when p_from is null then '-infinity'::timestamptz else (p_from::timestamp at time zone 'Africa/Lagos') end;
    v_to := case when p_to is null then 'infinity'::timestamptz else ((p_to + 1)::timestamp at time zone 'Africa/Lagos') end;
    select jsonb_build_object(
      'rows', (select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.paid_at desc), '[]'::jsonb)
                 from (select pay.id, pay.tx_ref, pay.paid_at, pay.user_id,
                              coalesce(p.full_name, pay.buyer_name) as buyer_name,
                              coalesce(u.email, pay.buyer_email) as buyer_email,
                              coalesce(p.user_type, pay.buyer_type) as buyer_type,
                              (pay.user_id is null) as account_left,
                              pay.plan_id, pay.points, pay.amount_kobo,
                              (pay.credited_by is not null) as by_hand, pay.credit_note,
                              coalesce((select sum(r.amount_kobo) from public.payment_refunds r where r.payment_id = pay.id), 0) as refunded_kobo
                         from public.payments pay
                         left join public.profiles p on p.id = pay.user_id
                         left join auth.users u on u.id = pay.user_id
                        where pay.status = 'paid' and pay.paid_at >= v_from and pay.paid_at < v_to
                        order by pay.paid_at desc limit 2000) x),
      'totals', (select jsonb_build_object('count', count(*), 'points', coalesce(sum(points), 0), 'amount_kobo', coalesce(sum(amount_kobo), 0),
                                           'buyers', count(distinct coalesce(user_id::text, tx_ref)),
                                           'by_hand', count(*) filter (where credited_by is not null))
                   from public.payments where status = 'paid' and paid_at >= v_from and paid_at < v_to),
      'refunds', (select coalesce(jsonb_agg(jsonb_build_object('at', r.at, 'amount_kobo', r.amount_kobo, 'points_taken', r.points_taken, 'reason', r.reason,
                                                                'tx_ref', pay.tx_ref, 'buyer_name', coalesce(p.full_name, pay.buyer_name)) order by r.at desc), '[]'::jsonb)
                    from public.payment_refunds r join public.payments pay on pay.id = r.payment_id
                    left join public.profiles p on p.id = pay.user_id
                   where r.at >= v_from and r.at < v_to),
      'refunds_kobo', (select coalesce(sum(amount_kobo), 0) from public.payment_refunds where at >= v_from and at < v_to),
      'by_plan', (select coalesce(jsonb_agg(jsonb_build_object('plan', plan_id, 'count', c, 'points', pts, 'amount_kobo', amt) order by amt desc), '[]'::jsonb)
                    from (select plan_id, count(*) as c, sum(points) as pts, sum(amount_kobo) as amt from public.payments
                           where status = 'paid' and paid_at >= v_from and paid_at < v_to group by plan_id) x),
      'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'count', c, 'amount_kobo', amt) order by d desc), '[]'::jsonb)
                   from (select to_char(paid_at at time zone 'Africa/Lagos', 'YYYY-MM-DD') as d, count(*) as c, sum(amount_kobo) as amt
                           from public.payments where status = 'paid' and paid_at >= v_from and paid_at < v_to group by 1) x),
      'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'count', c, 'amount_kobo', amt, 'refunds_kobo', rf) order by m desc), '[]'::jsonb)
                     from (select to_char(pay.paid_at at time zone 'Africa/Lagos', 'YYYY-MM') as m, count(*) as c, sum(pay.amount_kobo) as amt,
                                  coalesce(sum((select sum(r.amount_kobo) from public.payment_refunds r where r.payment_id = pay.id)), 0) as rf
                             from public.payments pay where pay.status = 'paid' group by 1) x),
      'all_time_amount_kobo', (select coalesce(sum(amount_kobo), 0) from public.payments where status = 'paid'),
      'all_time_refunds_kobo', (select coalesce(sum(amount_kobo), 0) from public.payment_refunds),
      'started_not_paid', (select count(*) from public.payments where status = 'pending')
    ) into v;
    return v;

  elsif p_section = 'points' then
    select jsonb_build_object(
      'in_circulation', (select coalesce(sum(connect_points), 0) from public.profiles),
      'by_role', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
                    from (select coalesce(user_type, 'not_set') as k, sum(connect_points) as n from public.profiles group by 1) x),
      'holders', (select count(*) from public.profiles where connect_points > 0),
      'by_reason', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'count', c, 'points', pts) order by reason), '[]'::jsonb)
                      from (select reason, count(*) as c, sum(delta) as pts from public.points_ledger group by reason) x),
      'ledger_total', (select coalesce(sum(delta), 0) from public.points_ledger),
      'ledger_since', (select min(created_at) from public.points_ledger),
      'top_holders', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'role', user_type, 'points', connect_points) order by connect_points desc), '[]'::jsonb)
                        from (select id, full_name, user_type, connect_points from public.profiles where connect_points > 0 order by connect_points desc limit 10) x)
    ) into v;
    return v;

  elsif p_section = 'roles' then
    select jsonb_build_object(
      'total_switches', (select count(*) from public.role_switches),
      'people_switched', (select count(distinct user_id) from public.role_switches),
      'switched_more_than_once', (select count(*) from (select user_id from public.role_switches group by user_id having count(*) > 1) x),
      'by_direction', (select coalesce(jsonb_agg(jsonb_build_object('from', f, 'to', t, 'n', n)), '[]'::jsonb)
                         from (select coalesce(from_type, 'not_set') as f, coalesce(to_type, 'not_set') as t, count(*) as n from public.role_switches group by 1, 2) x),
      'rows', (select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.at desc), '[]'::jsonb)
                 from (select rs.created_at as at, rs.user_id, p.full_name as name, rs.from_type, rs.to_type,
                              (select count(*) from public.role_switches r2 where r2.user_id = rs.user_id) as times
                         from public.role_switches rs left join public.profiles p on p.id = rs.user_id
                        order by rs.created_at desc limit 300) x)
    ) into v;
    return v;

  elsif p_section = 'activity' then
    select jsonb_build_object(
      'requests', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.connections group by 1) x),
      'groups', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.search_groups group by 1) x),
      'apartments', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.vacant_apartments group by 1) x),
      'listings', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(status, 'not_set') as k, count(*) as n from public.listings group by 1) x),
      'id_checks', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.id_verifications group by 1) x),
      'vacant_contacts', (select count(*) from public.vacant_contacts),
      'group_members', (select count(*) from public.group_members)
    ) into v;
    return v;

  elsif p_section = 'flags' then
    return jsonb_build_object('flags', public.audit_flags_data());

  elsif p_section = 'documents' then
    select jsonb_build_object(
      'views_30d', (select count(*) from public.admin_document_views where at > now() - interval '30 days'),
      'by_admin', (select coalesce(jsonb_agg(jsonb_build_object('admin', name, 'n', n) order by n desc), '[]'::jsonb)
                     from (select coalesce(a.full_name, 'Removed admin') as name, count(*) as n
                             from public.admin_document_views d left join public.profiles a on a.id = d.admin_id
                            where d.at > now() - interval '30 days' group by 1) x),
      'rows', (select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.at desc), '[]'::jsonb)
                 from (select d.at, d.doc_kind, d.person_id, d.admin_id,
                              a.full_name as admin_name, p.full_name as person_name
                         from public.admin_document_views d
                         left join public.profiles a on a.id = d.admin_id
                         left join public.profiles p on p.id = d.person_id
                        order by d.at desc limit 300) x)
    ) into v;
    return v;

  elsif p_section = 'business' then
    select jsonb_build_object(
      'funnel', jsonb_build_array(
        jsonb_build_object('step', 'Joined', 'n', (select count(*) from public.profiles where not is_admin)),
        jsonb_build_object('step', 'Set up a role', 'n', (select count(*) from public.profiles where not is_admin and user_type is not null)),
        jsonb_build_object('step', 'ID verified', 'n', (select count(*) from public.profiles where not is_admin and id_verified)),
        jsonb_build_object('step', 'Sent a request', 'n', (select count(distinct requester_id) from public.connections)),
        jsonb_build_object('step', 'Led or joined a group', 'n', (select count(distinct user_id) from public.group_members)),
        jsonb_build_object('step', 'Bought points', 'n', (select count(distinct user_id) from public.payments where status = 'paid' and user_id is not null))
      ),
      'requests', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.connections group by 1) x),
      'payers', (select count(distinct coalesce(user_id::text, tx_ref)) from public.payments where status = 'paid'),
      'repeat_buyers', (select count(*) from (select user_id from public.payments where status = 'paid' and user_id is not null group by 1 having count(*) >= 2) x),
      'revenue_kobo', (select coalesce(sum(amount_kobo), 0) from public.payments where status = 'paid'),
      'weekly_money', (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'amount_kobo', amt) order by wk), '[]'::jsonb)
                         from (select to_char(date_trunc('week', paid_at at time zone 'Africa/Lagos'), 'DD Mon') as w,
                                      date_trunc('week', paid_at at time zone 'Africa/Lagos') as wk, sum(amount_kobo) as amt
                                 from public.payments where status = 'paid' and paid_at > now() - interval '12 weeks' group by 1, 2) q),
      'weekly_points', (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'spent', sp, 'sold', so) order by wk), '[]'::jsonb)
                          from (select to_char(date_trunc('week', created_at at time zone 'Africa/Lagos'), 'DD Mon') as w,
                                       date_trunc('week', created_at at time zone 'Africa/Lagos') as wk,
                                       -coalesce(sum(delta) filter (where reason = 'spent'), 0) as sp,
                                       coalesce(sum(delta) filter (where reason in ('purchase', 'admin_credit')), 0) as so
                                  from public.points_ledger where created_at > now() - interval '8 weeks' group by 1, 2) q)
    ) into v;
    return v;

  elsif p_section = 'checks' then
    select jsonb_build_object(
      'mismatches', (select coalesce(jsonb_agg(row_to_json(m)::jsonb order by m.at desc), '[]'::jsonb)
                       from (select at, tx_ref, expected_kobo, squad_amount, note from public.payment_mismatches order by at desc limit 100) m),
      'paid_without_date', (select count(*) from public.payments where status = 'paid' and paid_at is null),
      'waiting_over_hour', (select count(*) from public.payments where status = 'pending' and created_at < now() - interval '1 hour' and created_at > now() - interval '7 days'),
      'ledger_total', (select coalesce(sum(delta), 0) from public.points_ledger),
      'in_circulation', (select coalesce(sum(connect_points), 0) from public.profiles),
      'paid_points', (select coalesce(sum(points), 0) from public.payments where status = 'paid'),
      'ledger_purchase_points', (select coalesce(sum(delta), 0) from public.points_ledger where reason in ('purchase', 'admin_credit')),
      'refunded_kobo', (select coalesce(sum(amount_kobo), 0) from public.payment_refunds)
    ) into v;
    return v;
  end if;

  raise exception 'Unknown section.';
end;
$$;
revoke all on function public.admin_audit(text, date, date) from public, anon;
grant execute on function public.admin_audit(text, date, date) to authenticated;

-- ============================================================
-- 5. One person, everything (admins only)
-- ============================================================
create or replace function public.admin_audit_person(p_id uuid)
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
    'person', (select jsonb_build_object('id', p.id, 'name', p.full_name, 'email', u.email, 'role', p.user_type, 'gender', p.gender,
                                         'joined', p.created_at, 'last_active', p.last_active_at, 'points', p.connect_points,
                                         'id_verified', p.id_verified, 'suspended', p.is_suspended, 'suspended_reason', p.suspended_reason,
                                         'paused', p.is_paused, 'photo_status', p.photo_status, 'is_admin', p.is_admin)
                 from public.profiles p left join auth.users u on u.id = p.id where p.id = p_id),
    'id_check', (select i.status from public.id_verifications i where i.user_id = p_id order by i.created_at desc limit 1),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('at', coalesce(pay.paid_at, pay.created_at), 'plan', pay.plan_id, 'points', pay.points,
                                                              'amount_kobo', pay.amount_kobo, 'status', pay.status, 'by_hand', pay.credited_by is not null,
                                                              'tx_ref', pay.tx_ref) order by coalesce(pay.paid_at, pay.created_at) desc), '[]'::jsonb)
                   from (select * from public.payments where user_id = p_id order by created_at desc limit 50) pay),
    'ledger', (select coalesce(jsonb_agg(jsonb_build_object('at', l.created_at, 'delta', l.delta, 'balance', l.balance_after, 'reason', l.reason) order by l.id desc), '[]'::jsonb)
                 from (select * from public.points_ledger where user_id = p_id order by id desc limit 100) l),
    'switches', (select coalesce(jsonb_agg(jsonb_build_object('at', created_at, 'from', from_type, 'to', to_type) order by created_at desc), '[]'::jsonb)
                   from public.role_switches where user_id = p_id),
    'requests_sent', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.connections where requester_id = p_id group by 1) x),
    'requests_received', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.connections where receiver_id = p_id group by 1) x),
    'groups_led', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.search_groups where owner_id = p_id group by 1) x),
    'in_group', (select exists (select 1 from public.group_members where user_id = p_id)),
    'reports_against', (select coalesce(jsonb_agg(jsonb_build_object('at', r.created_at, 'type', r.type, 'details', left(r.details, 200)) order by r.created_at desc), '[]'::jsonb)
                          from (select * from public.reports where reported_user_id = p_id order by created_at desc limit 20) r),
    'reports_made', (select count(*) from public.reports where reporter_id = p_id),
    'admin_actions', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'kind', l.kind, 'admin', a.full_name, 'reason', l.reason) order by l.at desc), '[]'::jsonb)
                        from (select * from public.admin_log where person_id = p_id order by at desc limit 30) l
                        left join public.profiles a on a.id = l.admin_id),
    'documents_viewed', (select coalesce(jsonb_agg(jsonb_build_object('at', d.at, 'admin', a.full_name, 'kind', d.doc_kind) order by d.at desc), '[]'::jsonb)
                           from (select * from public.admin_document_views where person_id = p_id order by at desc limit 30) d
                           left join public.profiles a on a.id = d.admin_id),
    'same_phone', (select coalesce(jsonb_agg(jsonb_build_object('id', p2.id, 'name', p2.full_name)), '[]'::jsonb)
                     from public.private_details me
                     join public.private_details d2 on d2.phone = me.phone and d2.id <> me.id
                     join public.profiles p2 on p2.id = d2.id
                    where me.id = p_id and me.phone is not null and me.phone <> '')
  ) into v;
  return v;
end;
$$;
revoke all on function public.admin_audit_person(uuid) from public, anon;
grant execute on function public.admin_audit_person(uuid) to authenticated;

-- ============================================================
-- 6. The daily audit email (to every admin, 08:10 Lagos time)
-- ============================================================
create or replace function public.send_audit_digest()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new int;
  v_buys int;
  v_naira numeric;
  v_spent int;
  v_added int;
  v_switch int;
  v_docs int;
  v_refund numeric;
  v_flags int;
  v_msg text;
  a record;
  n int := 0;
begin
  select count(*) into v_new from public.profiles where created_at > now() - interval '24 hours';
  select count(*), coalesce(sum(amount_kobo), 0) / 100.0 into v_buys, v_naira
    from public.payments where status = 'paid' and paid_at > now() - interval '24 hours';
  select coalesce(-sum(delta) filter (where reason = 'spent'), 0),
         coalesce(sum(delta) filter (where reason in ('purchase', 'admin_credit')), 0)
    into v_spent, v_added from public.points_ledger where created_at > now() - interval '24 hours';
  select count(*) into v_switch from public.role_switches where created_at > now() - interval '24 hours';
  select count(*) into v_docs from public.admin_document_views where at > now() - interval '24 hours';
  select coalesce(sum(amount_kobo), 0) / 100.0 into v_refund from public.payment_refunds where at > now() - interval '24 hours';
  select coalesce(sum(jsonb_array_length(f -> 'people')), 0) into v_flags from jsonb_array_elements(public.audit_flags_data()) f;

  v_msg := left('Daily audit: ' || v_new || ' new ' || case when v_new = 1 then 'person' else 'people' end
        || ', ' || v_buys || ' ' || case when v_buys = 1 then 'purchase' else 'purchases' end
        || ' (N' || to_char(v_naira, 'FM999,999,990') || ')'
        || case when v_refund > 0 then ', N' || to_char(v_refund, 'FM999,999,990') || ' refunded' else '' end
        || ', ' || v_spent || ' points spent, ' || v_added || ' points sold, '
        || v_switch || ' role ' || case when v_switch = 1 then 'switch' else 'switches' end
        || ', ' || v_docs || ' ID ' || case when v_docs = 1 then 'view' else 'views' end || ' by admins. '
        || case when v_flags > 0 then v_flags || ' warning ' || case when v_flags = 1 then 'flag needs' else 'flags need' end || ' a look.'
                else 'No warning flags.' end, 280);

  for a in select p.id from public.profiles p where p.is_admin and not coalesce(p.is_suspended, false) loop
    perform public.group_notify(a.id, 'audit_digest', v_msg, '/admin/audit?tab=flags');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.send_audit_digest() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('daily-audit-email');
exception when others then null;
end $$;
do $$
begin
  perform cron.schedule('daily-audit-email', '10 7 * * *', 'select public.send_audit_digest()');
exception when others then
  raise notice 'Could not schedule the job here: %', sqlerrm;
end $$;

-- The health check now also watches the audit email job
create or replace function public.health_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected text[] := array['expire-requests', 'notify-email-retry', 'expire-group-requests', 'expire-group-invites',
                           'auto-pause-groups', 'remind-full-groups', 'remind-stale-vacant', 'remind-overdue-proofs',
                           'remind-silent-agents', 'daily-health-email', 'pass-idle-leaders', 'daily-audit-email'];
  v_jobs jsonb;
  v_unsent int;
  v_stuck int;
begin
  select coalesce(jsonb_agg(x.j order by (x.j ->> 'state') = 'ok', x.j ->> 'name'), '[]'::jsonb) into v_jobs
  from (
    select jsonb_build_object(
      'name', e.name,
      'schedule', cj.schedule,
      'last_run_at', lr.start_time,
      'last_status', lr.status,
      'last_message', left(coalesce(lr.return_message, ''), 200),
      'last_success_at', ls.start_time,
      'runs_7d', coalesce(st.runs, 0),
      'failed_7d', coalesce(st.failed, 0),
      'state', case
        when cj.jobid is null then 'missing'
        when not cj.active then 'off'
        when lr.status is not null and lr.status <> 'succeeded' then 'failed'
        when lr.start_time is null then 'new'
        when cj.schedule ~ '^\*/[0-9]+ ' and lr.start_time < now() - interval '30 minutes' then 'late'
        when cj.schedule ~ '^[0-9]+ \* \* \* \*$' and lr.start_time < now() - interval '3 hours' then 'late'
        when cj.schedule ~ '^[0-9]+ [0-9]+ \* \* \*$' and lr.start_time < now() - interval '26 hours' then 'late'
        else 'ok' end
    ) as j
    from unnest(expected) as e(name)
    left join cron.job cj on cj.jobname = e.name
    left join lateral (
      select d.start_time, d.status, d.return_message from cron.job_run_details d
       where d.jobid = cj.jobid and d.status in ('succeeded', 'failed') order by d.start_time desc limit 1
    ) lr on true
    left join lateral (
      select d.start_time from cron.job_run_details d
       where d.jobid = cj.jobid and d.status = 'succeeded' order by d.start_time desc limit 1
    ) ls on true
    left join lateral (
      select count(*) as runs, count(*) filter (where d.status = 'failed') as failed
        from cron.job_run_details d
       where d.jobid = cj.jobid and d.start_time > now() - interval '7 days'
    ) st on true
  ) x;

  select count(*) into v_unsent from public.notifications
   where emailed_at is null and created_at < now() - interval '15 minutes' and created_at > now() - interval '2 days';
  select count(*) into v_stuck from public.payments
   where status <> 'paid' and created_at < now() - interval '15 minutes' and created_at > now() - interval '7 days';

  return jsonb_build_object('checked_at', now(), 'jobs', v_jobs, 'emails_unsent', v_unsent, 'payments_stuck', v_stuck);
end;
$$;
revoke all on function public.health_snapshot() from public, anon, authenticated;
