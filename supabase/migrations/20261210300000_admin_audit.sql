-- Admin Audit (10 Dec 2026): permanent payment records, a points ledger, and the audit report functions.
-- Safe to run more than once.

-- ============================================================
-- 1. Payment records stay when an account is deleted
-- ============================================================
alter table public.payments
  add column if not exists buyer_name text,
  add column if not exists buyer_email text,
  add column if not exists buyer_type text;

alter table public.payments alter column user_id drop not null;
alter table public.payments drop constraint if exists payments_user_id_fkey;
alter table public.payments
  add constraint payments_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

-- Every payment saves who bought it at the time, so the record is still readable after the person leaves.
create or replace function public.payments_buyer_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null and new.buyer_name is null then
    select p.full_name, p.user_type into new.buyer_name, new.buyer_type
      from public.profiles p where p.id = new.user_id;
    select u.email into new.buyer_email from auth.users u where u.id = new.user_id;
  end if;
  return new;
end;
$$;
drop trigger if exists payments_buyer_snapshot_trg on public.payments;
create trigger payments_buyer_snapshot_trg
  before insert on public.payments
  for each row execute function public.payments_buyer_snapshot();

update public.payments pay
   set buyer_name = p.full_name, buyer_type = p.user_type
  from public.profiles p
 where p.id = pay.user_id and pay.buyer_name is null;
update public.payments pay
   set buyer_email = u.email
  from auth.users u
 where u.id = pay.user_id and pay.buyer_email is null;

-- The payments list shows the saved name and email when the account no longer exists.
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
           (pay.status = 'pending' and pay.created_at < now() - interval '15 minutes') as stuck,
           (pay.user_id is null) as account_left
      from public.payments pay
      left join public.profiles p on p.id = pay.user_id
      left join auth.users u on u.id = pay.user_id
     where case p_filter
             when 'stuck' then pay.status = 'pending' and pay.created_at < now() - interval '15 minutes'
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

-- ============================================================
-- 2. Points ledger: every change to anyone's Connect Points is written down, for good
-- ============================================================
create table if not exists public.points_ledger (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid,                    -- no link to the account on purpose: the record stays after the person leaves
  user_type text,
  delta integer not null,
  balance_after integer not null,
  reason text not null             -- purchase, admin_credit, spent, refund_or_other, opening_balance, account_deleted, launch_reset
);
create index if not exists points_ledger_time_idx on public.points_ledger (created_at desc);
create index if not exists points_ledger_user_idx on public.points_ledger (user_id, created_at desc);
alter table public.points_ledger enable row level security;
revoke all on public.points_ledger from anon, authenticated;

create or replace function public.points_ledger_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(current_setting('vr.reason', true), '');
  v_delta integer;
begin
  if tg_op = 'INSERT' then
    if new.connect_points <> 0 then
      insert into public.points_ledger (user_id, user_type, delta, balance_after, reason)
      values (new.id, new.user_type, new.connect_points, new.connect_points, coalesce(v_reason, 'opening_balance'));
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.connect_points <> 0 then
      insert into public.points_ledger (user_id, user_type, delta, balance_after, reason)
      values (old.id, old.user_type, -old.connect_points, 0, 'account_deleted');
    end if;
    return old;
  else
    if new.connect_points is distinct from old.connect_points then
      v_delta := new.connect_points - old.connect_points;
      insert into public.points_ledger (user_id, user_type, delta, balance_after, reason)
      values (new.id, new.user_type, v_delta, new.connect_points,
              coalesce(v_reason, case when v_delta < 0 then 'spent' else 'refund_or_other' end));
    end if;
    return new;
  end if;
end;
$$;
drop trigger if exists points_ledger_trg on public.profiles;
create trigger points_ledger_trg
  after insert or delete or update of connect_points on public.profiles
  for each row execute function public.points_ledger_log();

-- Starting line: one row per person who holds points today (only once)
insert into public.points_ledger (user_id, user_type, delta, balance_after, reason)
select p.id, p.user_type, p.connect_points, p.connect_points, 'opening_balance'
  from public.profiles p
 where p.connect_points <> 0
   and not exists (select 1 from public.points_ledger);

-- Crediting after a payment names its reason in the ledger
create or replace function public.credit_payment(p_ref text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_pay public.payments%rowtype;
begin
  select * into v_pay from public.payments where tx_ref = p_ref for update;
  if not found or v_pay.user_id is null then
    return 'unknown';
  end if;
  if v_pay.status = 'paid' then
    return 'already';
  end if;

  update public.payments set status = 'paid', paid_at = now() where id = v_pay.id;
  perform set_config('vr.reason', 'purchase', true);
  update public.profiles set connect_points = connect_points + v_pay.points where id = v_pay.user_id;
  perform set_config('vr.reason', '', true);
  perform public.group_notify(
    v_pay.user_id, 'points_credited',
    'Thank you for your payment. We added ' || v_pay.points || ' Connect Points to your account.',
    '/dashboard'
  );
  return 'credited';
end;
$function$;
revoke all on function public.credit_payment(text) from public, anon, authenticated;
grant execute on function public.credit_payment(text) to service_role;

create or replace function public.admin_credit_payment(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_pay public.payments%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Write what you checked, for example the Squad reference and the amount you saw (at least 10 characters).';
  end if;
  select * into v_pay from public.payments where id = p_id for update;
  if not found then
    raise exception 'Payment not found.';
  end if;
  if v_pay.user_id is null then
    raise exception 'This person has left, so points cannot be added.';
  end if;
  if v_pay.status = 'paid' then
    raise exception 'This payment is already paid and its points were added.';
  end if;
  update public.payments
     set status = 'paid', paid_at = now(), credited_by = auth.uid(), credit_note = v_note
   where id = v_pay.id;
  perform set_config('vr.reason', 'admin_credit', true);
  update public.profiles set connect_points = connect_points + v_pay.points where id = v_pay.user_id;
  perform set_config('vr.reason', '', true);
  perform public.group_notify(
    v_pay.user_id, 'points_credited',
    'Thank you for your payment. We added ' || v_pay.points || ' Connect Points to your account.',
    '/dashboard'
  );
end;
$$;
revoke all on function public.admin_credit_payment(uuid, text) from public, anon;
grant execute on function public.admin_credit_payment(uuid, text) to authenticated;

-- ============================================================
-- 3. The audit report (admins only). One function, one section at a time.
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
      'weekly', (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'n', n) order by w), '[]'::jsonb)
                   from (select to_char(date_trunc('week', created_at at time zone 'Africa/Lagos'), 'DD Mon') as w,
                                date_trunc('week', created_at at time zone 'Africa/Lagos') as wk, count(*) as n
                           from public.profiles where created_at > now() - interval '8 weeks' group by 1, 2 order by wk) q(w, wk, n)),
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
                              (pay.credited_by is not null) as by_hand, pay.credit_note
                         from public.payments pay
                         left join public.profiles p on p.id = pay.user_id
                         left join auth.users u on u.id = pay.user_id
                        where pay.status = 'paid' and pay.paid_at >= v_from and pay.paid_at < v_to
                        order by pay.paid_at desc limit 2000) x),
      'totals', (select jsonb_build_object('count', count(*), 'points', coalesce(sum(points), 0), 'amount_kobo', coalesce(sum(amount_kobo), 0),
                                           'buyers', count(distinct coalesce(user_id::text, tx_ref)),
                                           'by_hand', count(*) filter (where credited_by is not null))
                   from public.payments where status = 'paid' and paid_at >= v_from and paid_at < v_to),
      'by_plan', (select coalesce(jsonb_agg(jsonb_build_object('plan', plan_id, 'count', c, 'points', pts, 'amount_kobo', amt) order by amt desc), '[]'::jsonb)
                    from (select plan_id, count(*) as c, sum(points) as pts, sum(amount_kobo) as amt from public.payments
                           where status = 'paid' and paid_at >= v_from and paid_at < v_to group by plan_id) x),
      'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'count', c, 'amount_kobo', amt) order by d desc), '[]'::jsonb)
                   from (select to_char(paid_at at time zone 'Africa/Lagos', 'YYYY-MM-DD') as d, count(*) as c, sum(amount_kobo) as amt
                           from public.payments where status = 'paid' and paid_at >= v_from and paid_at < v_to group by 1) x),
      'all_time_amount_kobo', (select coalesce(sum(amount_kobo), 0) from public.payments where status = 'paid'),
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
  end if;

  raise exception 'Unknown section.';
end;
$$;
revoke all on function public.admin_audit(text, date, date) from public, anon;
grant execute on function public.admin_audit(text, date, date) to authenticated;
