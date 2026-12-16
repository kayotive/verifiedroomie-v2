-- Audit page: date filters on every tab, and people joining per day (16 Dec 2026).
-- Read-only reporting. Nothing about people, points or payments is changed.

-- ------------------------------------------------------------
-- 1. A helper that counts events per day, week or month for a date range
--    (day when the range is up to about 2 months, week up to 6 months, otherwise month)
-- ------------------------------------------------------------
create or replace function public.audit_series(p_kind text, p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Africa/Lagos')::date;
  v_pf date;
  v_pt date;
  v_grain text;
  v_first date;
  v jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  v_pt := least(coalesce(p_to, v_today), v_today);
  if p_from is null then
    select min((x.at at time zone 'Africa/Lagos')::date) into v_first from (
      select created_at as at from public.profiles where p_kind = 'joined'
      union all select created_at from public.connections where p_kind = 'requests'
      union all select created_at from public.points_ledger where p_kind in ('spent', 'sold')
      union all select paid_at from public.payments where p_kind = 'money' and status = 'paid'
    ) x where x.at is not null;
    v_pf := coalesce(v_first, v_pt);
  else
    v_pf := p_from;
  end if;
  if v_pf > v_pt then v_pf := v_pt; end if;

  v_grain := case when v_pt - v_pf <= 62 then 'day' when v_pt - v_pf <= 190 then 'week' else 'month' end;

  select jsonb_build_object(
    'grain', v_grain,
    'rows', coalesce(jsonb_agg(jsonb_build_object('label', lbl, 'day', bucket::date, 'n', n) order by bucket), '[]'::jsonb)
  ) into v
  from (
    select b.bucket,
           case v_grain
             when 'day' then to_char(b.bucket, 'Dy DD Mon')
             when 'week' then 'Week of ' || to_char(b.bucket, 'DD Mon')
             else to_char(b.bucket, 'Mon YYYY')
           end as lbl,
           coalesce(sum(e.n), 0) as n
      from generate_series(date_trunc(v_grain, v_pf::timestamp), v_pt::timestamp, ('1 ' || v_grain)::interval) as b(bucket)
      left join (
        select created_at as at, 1::numeric as n from public.profiles where p_kind = 'joined'
        union all select created_at, 1 from public.connections where p_kind = 'requests'
        union all select created_at, -delta from public.points_ledger where p_kind = 'spent' and reason = 'spent'
        union all select created_at, delta from public.points_ledger where p_kind = 'sold' and reason in ('purchase', 'admin_credit')
        union all select paid_at, amount_kobo from public.payments where p_kind = 'money' and status = 'paid'
      ) e on date_trunc(v_grain, e.at at time zone 'Africa/Lagos') = b.bucket
         and (e.at at time zone 'Africa/Lagos')::date between v_pf and v_pt
     group by b.bucket
  ) q;
  return v;
end;
$$;
revoke all on function public.audit_series(text, date, date) from public, anon;
grant execute on function public.audit_series(text, date, date) to authenticated;

-- ------------------------------------------------------------
-- 2. The audit report: every section now follows the chosen dates
-- ------------------------------------------------------------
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
  v_len int;
  v_pfrom timestamptz;
  v_pto timestamptz;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;

  v_from := case when p_from is null then '-infinity'::timestamptz else (p_from::timestamp at time zone 'Africa/Lagos') end;
  v_to := case when p_to is null then 'infinity'::timestamptz else ((p_to + 1)::timestamp at time zone 'Africa/Lagos') end;
  -- the period just before the chosen one, of the same length (only when both dates are chosen)
  if p_from is not null and p_to is not null and p_to >= p_from then
    v_len := (p_to - p_from) + 1;
    v_pfrom := ((p_from - v_len)::timestamp at time zone 'Africa/Lagos');
    v_pto := v_from;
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
      'left_total', (select count(*) from public.account_deletions),
      'left_by_role', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(user_type, 'not_set') as k, count(*) as n from public.account_deletions group by 1) x),
      -- for the chosen dates
      'joined_period', (select count(*) from public.profiles where created_at >= v_from and created_at < v_to),
      'joined_prev', case when v_pfrom is null then null else (select count(*) from public.profiles where created_at >= v_pfrom and created_at < v_pto) end,
      'joined_by_role', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(user_type, 'not_set') as k, count(*) as n from public.profiles where created_at >= v_from and created_at < v_to group by 1) x),
      'joined_by_gender', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(gender, 'not_set') as k, count(*) as n from public.profiles where created_at >= v_from and created_at < v_to group by 1) x),
      'active_period', (select count(*) from public.profiles where last_active_at >= v_from and last_active_at < v_to),
      'left_period', (select count(*) from public.account_deletions d
                       where coalesce(to_jsonb(d)->>'deleted_at', to_jsonb(d)->>'created_at', to_jsonb(d)->>'at')::timestamptz >= v_from
                         and coalesce(to_jsonb(d)->>'deleted_at', to_jsonb(d)->>'created_at', to_jsonb(d)->>'at')::timestamptz < v_to),
      'series', public.audit_series('joined', p_from, p_to)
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
      'started_not_paid', (select count(*) from public.payments pn where pn.status = 'pending' and (to_jsonb(pn)->>'dismissed_at') is null),
      'series', public.audit_series('money', p_from, p_to)
    ) into v;
    return v;

  elsif p_section = 'points' then
    select jsonb_build_object(
      'in_circulation', (select coalesce(sum(connect_points), 0) from public.profiles),
      'by_role', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
                    from (select coalesce(user_type, 'not_set') as k, sum(connect_points) as n from public.profiles group by 1) x),
      'holders', (select count(*) from public.profiles where connect_points > 0),
      'by_reason', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'count', c, 'points', pts) order by reason), '[]'::jsonb)
                      from (select reason, count(*) as c, sum(delta) as pts from public.points_ledger
                             where created_at >= v_from and created_at < v_to group by reason) x),
      'ledger_total', (select coalesce(sum(delta), 0) from public.points_ledger),
      'ledger_period', (select coalesce(sum(delta), 0) from public.points_ledger where created_at >= v_from and created_at < v_to),
      'ledger_since', (select min(created_at) from public.points_ledger),
      'top_holders', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'role', user_type, 'points', connect_points) order by connect_points desc), '[]'::jsonb)
                        from (select id, full_name, user_type, connect_points from public.profiles where connect_points > 0 order by connect_points desc limit 10) x),
      'spent_series', public.audit_series('spent', p_from, p_to),
      'sold_series', public.audit_series('sold', p_from, p_to)
    ) into v;
    return v;

  elsif p_section = 'roles' then
    select jsonb_build_object(
      'total_switches', (select count(*) from public.role_switches where created_at >= v_from and created_at < v_to),
      'people_switched', (select count(distinct user_id) from public.role_switches where created_at >= v_from and created_at < v_to),
      'switched_more_than_once', (select count(*) from (select user_id from public.role_switches where created_at >= v_from and created_at < v_to group by user_id having count(*) > 1) x),
      'by_direction', (select coalesce(jsonb_agg(jsonb_build_object('from', f, 'to', t, 'n', n)), '[]'::jsonb)
                         from (select coalesce(from_type, 'not_set') as f, coalesce(to_type, 'not_set') as t, count(*) as n
                                 from public.role_switches where created_at >= v_from and created_at < v_to group by 1, 2) x),
      'rows', (select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.at desc), '[]'::jsonb)
                 from (select rs.created_at as at, rs.user_id, p.full_name as name, rs.from_type, rs.to_type,
                              (select count(*) from public.role_switches r2 where r2.user_id = rs.user_id) as times
                         from public.role_switches rs left join public.profiles p on p.id = rs.user_id
                        where rs.created_at >= v_from and rs.created_at < v_to
                        order by rs.created_at desc limit 300) x)
    ) into v;
    return v;

  elsif p_section = 'activity' then
    select jsonb_build_object(
      'requests', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.connections where created_at >= v_from and created_at < v_to group by 1) x),
      'groups', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.search_groups where created_at >= v_from and created_at < v_to group by 1) x),
      'apartments', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.vacant_apartments where created_at >= v_from and created_at < v_to group by 1) x),
      'listings', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(status, 'not_set') as k, count(*) as n from public.listings where created_at >= v_from and created_at < v_to group by 1) x),
      'id_checks', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.id_verifications where created_at >= v_from and created_at < v_to group by 1) x),
      'vacant_contacts', (select count(*) from public.vacant_contacts where created_at >= v_from and created_at < v_to),
      'group_members', (select count(*) from public.group_members where joined_at >= v_from and joined_at < v_to),
      'requests_series', public.audit_series('requests', p_from, p_to)
    ) into v;
    return v;

  elsif p_section = 'flags' then
    return jsonb_build_object('flags', public.audit_flags_data());

  elsif p_section = 'documents' then
    select jsonb_build_object(
      'views_30d', (select count(*) from public.admin_document_views where at >= v_from and at < v_to),
      'by_admin', (select coalesce(jsonb_agg(jsonb_build_object('admin', name, 'n', n) order by n desc), '[]'::jsonb)
                     from (select coalesce(a.full_name, 'Removed admin') as name, count(*) as n
                             from public.admin_document_views d left join public.profiles a on a.id = d.admin_id
                            where d.at >= v_from and d.at < v_to group by 1) x),
      'rows', (select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.at desc), '[]'::jsonb)
                 from (select d.at, d.doc_kind, d.person_id, d.admin_id,
                              a.full_name as admin_name, p.full_name as person_name
                         from public.admin_document_views d
                         left join public.profiles a on a.id = d.admin_id
                         left join public.profiles p on p.id = d.person_id
                        where d.at >= v_from and d.at < v_to
                        order by d.at desc limit 300) x)
    ) into v;
    return v;

  elsif p_section = 'business' then
    -- the funnel follows people who joined in the chosen dates; money and requests follow the dates too
    select jsonb_build_object(
      'funnel', jsonb_build_array(
        jsonb_build_object('step', 'Joined', 'n', (select count(*) from public.profiles where not is_admin and created_at >= v_from and created_at < v_to)),
        jsonb_build_object('step', 'Set up a role', 'n', (select count(*) from public.profiles where not is_admin and user_type is not null and created_at >= v_from and created_at < v_to)),
        jsonb_build_object('step', 'ID verified', 'n', (select count(*) from public.profiles where not is_admin and id_verified and created_at >= v_from and created_at < v_to)),
        jsonb_build_object('step', 'Sent a request', 'n', (select count(distinct c.requester_id) from public.connections c join public.profiles p on p.id = c.requester_id where p.created_at >= v_from and p.created_at < v_to)),
        jsonb_build_object('step', 'Led or joined a group', 'n', (select count(distinct g.user_id) from public.group_members g join public.profiles p on p.id = g.user_id where p.created_at >= v_from and p.created_at < v_to)),
        jsonb_build_object('step', 'Bought points', 'n', (select count(distinct pay.user_id) from public.payments pay join public.profiles p on p.id = pay.user_id where pay.status = 'paid' and p.created_at >= v_from and p.created_at < v_to))
      ),
      'requests', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select status as k, count(*) as n from public.connections where created_at >= v_from and created_at < v_to group by 1) x),
      'payers', (select count(distinct coalesce(user_id::text, tx_ref)) from public.payments where status = 'paid' and paid_at >= v_from and paid_at < v_to),
      'repeat_buyers', (select count(*) from (select user_id from public.payments where status = 'paid' and user_id is not null and paid_at >= v_from and paid_at < v_to group by 1 having count(*) >= 2) x),
      'revenue_kobo', (select coalesce(sum(amount_kobo), 0) from public.payments where status = 'paid' and paid_at >= v_from and paid_at < v_to),
      'money_series', public.audit_series('money', p_from, p_to),
      'sold_series', public.audit_series('sold', p_from, p_to),
      'spent_series', public.audit_series('spent', p_from, p_to)
    ) into v;
    return v;

  elsif p_section = 'checks' then
    select jsonb_build_object(
      'mismatches', (select coalesce(jsonb_agg(row_to_json(m)::jsonb order by m.at desc), '[]'::jsonb)
                       from (select at, tx_ref, expected_kobo, squad_amount, note from public.payment_mismatches
                              where at >= v_from and at < v_to order by at desc limit 100) m),
      'paid_without_date', (select count(*) from public.payments where status = 'paid' and paid_at is null),
      'waiting_over_hour', (select count(*) from public.payments pn where pn.status = 'pending' and pn.created_at < now() - interval '1 hour' and pn.created_at > now() - interval '7 days' and (to_jsonb(pn)->>'dismissed_at') is null),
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
