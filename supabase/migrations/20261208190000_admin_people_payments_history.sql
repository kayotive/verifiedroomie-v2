-- Four admin tools (8 Dec 2026): payments, find a person, proof overdue, action history.
-- * Payments: every purchase, the ones that look stuck, and a by-hand credit (with a written reason).
-- * Find a person: one page with everything about an account.
-- * Proof overdue: owners and agents asked for proof who have not been dealt with. You are reminded daily.
-- * Action history: one log of what admins did. Apartment rejections and "rented" marks are now recorded too.
-- Safe to run more than once. Nothing is deleted from your data by running this file.

-- ---------------------------------------------------------------------------
-- Records
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists credited_by uuid references auth.users(id) on delete set null,
  add column if not exists credit_note text;

alter table public.admin_listing_actions
  add column if not exists resolved_at timestamptz,
  add column if not exists overdue_notified_at timestamptz;

alter table public.admin_vacant_actions
  add column if not exists resolved_at timestamptz,
  add column if not exists overdue_notified_at timestamptz;

alter table public.admin_vacant_actions drop constraint if exists admin_vacant_actions_action_check;
alter table public.admin_vacant_actions
  add constraint admin_vacant_actions_action_check check (action in ('proof_requested', 'rejected', 'rented'));

-- Apartments an admin rejects or marks rented are now written to the history
create or replace function public.admin_review_vacant(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  a public.vacant_apartments%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select * into a from public.vacant_apartments where id = p_id for update;
  if not found or a.status not in ('pending', 'published') then
    raise exception 'Apartment not found, or not waiting for a check.';
  end if;

  if p_approve then
    update public.vacant_apartments
       set status = 'published', approved_at = coalesce(approved_at, now()), approved_by = auth.uid(),
           admin_note = null, last_confirmed_at = now()
     where id = p_id;
    perform public.group_notify(
      a.agent_id, 'vacant_approved',
      'Your vacant apartment in ' || a.area || ' is approved and live.',
      '/agent'
    );
  else
    update public.vacant_apartments
       set status = 'rejected', admin_note = v_note
     where id = p_id;
    insert into public.admin_vacant_actions (apartment_id, agent_id, admin_id, action, reason)
    values (a.id, a.agent_id, auth.uid(), 'rejected', v_note);
    perform public.group_notify(
      a.agent_id, 'vacant_rejected',
      case when v_note is not null
        then 'Your vacant apartment in ' || a.area || ' was not approved. Reason: ' || v_note
        else 'Your vacant apartment in ' || a.area || ' was not approved.' end,
      '/agent'
    );
  end if;
end;
$$;
revoke all on function public.admin_review_vacant(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_vacant(uuid, boolean, text) to authenticated;

create or replace function public.admin_mark_vacant_rented(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  a public.vacant_apartments%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  select * into a from public.vacant_apartments x where x.id = p_id for update;
  if not found or a.status not in ('published', 'paused') then
    raise exception 'Only a live or paused apartment can be marked as rented.';
  end if;
  update public.vacant_apartments set status = 'rented' where id = p_id;
  insert into public.admin_vacant_actions (apartment_id, agent_id, admin_id, action, reason)
  values (a.id, a.agent_id, auth.uid(), 'rented', v_note);
  perform public.group_notify(
    a.agent_id, 'vacant_rented',
    'Our team marked your vacant apartment in ' || a.area || ' as rented' ||
      case when v_note is not null then ' (' || v_note || ')' else '' end ||
      '. If it is still available, open it and tap "Show it again".',
    '/agent'
  );
end;
$$;
revoke all on function public.admin_mark_vacant_rented(uuid, text) from public, anon;
grant execute on function public.admin_mark_vacant_rented(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
drop function if exists public.admin_list_payments(text);
create function public.admin_list_payments(p_filter text default 'stuck')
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
    select pay.id, pay.tx_ref, pay.user_id, p.full_name as person_name, u.email as person_email,
           pay.plan_id, pay.points, pay.amount_kobo, pay.status, pay.created_at, pay.paid_at,
           (pay.credited_by is not null) as credited_by_hand, pay.credit_note,
           (pay.status = 'pending' and pay.created_at < now() - interval '15 minutes') as stuck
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

drop function if exists public.admin_payment_counts();
create function public.admin_payment_counts()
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
           'stuck', count(*) filter (where status = 'pending' and created_at < now() - interval '15 minutes'),
           'paid',  count(*) filter (where status = 'paid'),
           'all',   count(*)
         ) into v
    from public.payments;
  return v;
end;
$$;
revoke all on function public.admin_payment_counts() from public, anon;
grant execute on function public.admin_payment_counts() to authenticated;

-- Last resort, after you have seen the money in the Squad dashboard and "Check with Squad" could not settle it.
drop function if exists public.admin_credit_payment(uuid, text);
create function public.admin_credit_payment(p_id uuid, p_note text)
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
  if v_pay.status = 'paid' then
    raise exception 'This payment is already paid and its points were added.';
  end if;
  update public.payments
     set status = 'paid', paid_at = now(), credited_by = auth.uid(), credit_note = v_note
   where id = v_pay.id;
  update public.profiles set connect_points = connect_points + v_pay.points where id = v_pay.user_id;
  perform public.group_notify(
    v_pay.user_id, 'points_credited',
    'Thank you for your payment. We added ' || v_pay.points || ' Connect Points to your account.',
    '/dashboard'
  );
end;
$$;
revoke all on function public.admin_credit_payment(uuid, text) from public, anon;
grant execute on function public.admin_credit_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Action history (all admins, or one person)
-- ---------------------------------------------------------------------------
drop function if exists public.admin_action_history(text, uuid, int);
create function public.admin_action_history(p_filter text default 'all', p_person uuid default null, p_limit int default 200)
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
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.at desc), '[]'::jsonb) into v
  from (
    select * from (
      select a.created_at as at,
             case a.action when 'removed' then 'listing_removed' else 'listing_proof_requested' end as kind,
             'listings' as grp, a.admin_id, a.owner_id as person_id, a.area as place, a.reason
        from public.admin_listing_actions a
      union all
      select a.created_at,
             case a.action when 'rejected' then 'vacant_rejected' when 'rented' then 'vacant_rented'
                           else 'vacant_proof_requested' end,
             'apartments', a.admin_id, a.agent_id, va.area, a.reason
        from public.admin_vacant_actions a
        left join public.vacant_apartments va on va.id = a.apartment_id
      union all
      select pay.paid_at, 'points_credited', 'payments', pay.credited_by, pay.user_id,
             pay.points || ' points', pay.credit_note
        from public.payments pay
       where pay.credited_by is not null
    ) h
    where (p_person is null or h.person_id = p_person)
      and (coalesce(p_filter, 'all') = 'all' or h.grp = p_filter)
    order by h.at desc
    limit least(greatest(coalesce(p_limit, 200), 1), 500)
  ) y
  cross join lateral (
    select y.at, y.kind, y.grp, y.person_id, y.place, y.reason,
           (select pr.full_name from public.profiles pr where pr.id = y.admin_id) as admin_name,
           (select pr.full_name from public.profiles pr where pr.id = y.person_id) as person_name
  ) x;
  return v;
end;
$$;
revoke all on function public.admin_action_history(text, uuid, int) from public, anon;
grant execute on function public.admin_action_history(text, uuid, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Find a person
-- ---------------------------------------------------------------------------
drop function if exists public.admin_find_people(text);
create function public.admin_find_people(p_q text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
  q text := btrim(coalesce(p_q, ''));
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if char_length(q) < 2 then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.full_name, 'email', u.email, 'user_type', p.user_type,
           'photo', p.avatar_url, 'is_suspended', coalesce(p.is_suspended, false),
           'id_verified', coalesce(p.id_verified, false), 'joined_at', p.created_at
         ) order by p.created_at desc), '[]'::jsonb) into v
  from (
    select p2.* from public.profiles p2
     where p2.full_name ilike '%' || replace(replace(q, '%', ''), '_', '') || '%'
        or p2.id::text = q
        or exists (select 1 from auth.users u2
                    where u2.id = p2.id and u2.email ilike '%' || replace(replace(q, '%', ''), '_', '') || '%')
     order by p2.created_at desc
     limit 20
  ) p
  left join auth.users u on u.id = p.id;
  return v;
end;
$$;
revoke all on function public.admin_find_people(text) from public, anon;
grant execute on function public.admin_find_people(text) to authenticated;

drop function if exists public.admin_person(uuid);
create function public.admin_person(p_id uuid)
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
    'id', p.id,
    'name', p.full_name,
    'email', u.email,
    'user_type', p.user_type,
    'photo', p.avatar_url,
    'points', p.connect_points,
    'is_admin', coalesce(p.is_admin, false),
    'is_suspended', coalesce(p.is_suspended, false),
    'suspended_reason', p.suspended_reason,
    'is_paused', coalesce(p.is_paused, false),
    'id_verified', coalesce(p.id_verified, false),
    'id_check_status', (select i.status from public.id_verifications i where i.user_id = p.id
                         order by i.created_at desc limit 1),
    'joined_at', p.created_at,
    'listings', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', l.id, 'area', l.area, 'status', l.status, 'created_at', l.created_at,
                  'apartment_verified', coalesce(l.apartment_verified, false)) order by l.created_at desc)
                from public.listings l where l.owner_id = p.id), '[]'::jsonb),
    'apartments', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', a.id, 'area', a.area, 'status', a.status, 'created_at', a.created_at) order by a.created_at desc)
                from public.vacant_apartments a where a.agent_id = p.id and a.status <> 'draft'), '[]'::jsonb),
    'reports_against', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', r.id, 'type', r.type, 'details', r.details, 'status', r.status, 'created_at', r.created_at)
                  order by r.created_at desc)
                from public.reports r where r.reported_user_id = p.id), '[]'::jsonb),
    'reports_made', (select count(*) from public.reports r where r.reporter_id = p.id),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', pay.id, 'points', pay.points, 'amount_kobo', pay.amount_kobo, 'status', pay.status,
                  'created_at', pay.created_at, 'credited_by_hand', pay.credited_by is not null)
                  order by pay.created_at desc)
                from public.payments pay where pay.user_id = p.id), '[]'::jsonb)
  ) into v
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.id = p_id;
  return v;
end;
$$;
revoke all on function public.admin_person(uuid) from public, anon;
grant execute on function public.admin_person(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Proof overdue
-- ---------------------------------------------------------------------------
-- Open = asked for proof, not closed by you, and the listing or apartment is still there
drop function if exists public.admin_open_proofs();
create function public.admin_open_proofs()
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
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.requested_at asc), '[]'::jsonb) into v
  from (
    select 'listing'::text as kind, l.id as item_id, l.owner_id as person_id, p.full_name as person_name,
           l.area, a.created_at as requested_at, a.reason as note,
           greatest(0, floor(extract(epoch from (now() - a.created_at)) / 86400))::int as days_waiting,
           (a.created_at < now() - interval '3 days') as overdue
      from (select distinct on (listing_id) * from public.admin_listing_actions
             where action = 'proof_requested' order by listing_id, created_at desc) a
      join public.listings l on l.id = a.listing_id
      left join public.profiles p on p.id = l.owner_id
     where a.resolved_at is null
    union all
    select 'apartment', v2.id, v2.agent_id, p.full_name, v2.area, a.created_at, a.reason,
           greatest(0, floor(extract(epoch from (now() - a.created_at)) / 86400))::int,
           (a.created_at < now() - interval '3 days')
      from (select distinct on (apartment_id) * from public.admin_vacant_actions
             where action = 'proof_requested' order by apartment_id, created_at desc) a
      join public.vacant_apartments v2 on v2.id = a.apartment_id
      left join public.profiles p on p.id = v2.agent_id
     where a.resolved_at is null and v2.status in ('pending', 'published', 'paused')
  ) x;
  return v;
end;
$$;
revoke all on function public.admin_open_proofs() from public, anon;
grant execute on function public.admin_open_proofs() to authenticated;

drop function if exists public.admin_resolve_proof(text, uuid);
create function public.admin_resolve_proof(p_kind text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Not allowed.';
  end if;
  if p_kind = 'listing' then
    update public.admin_listing_actions set resolved_at = now()
     where listing_id = p_id and action = 'proof_requested' and resolved_at is null;
  elsif p_kind = 'apartment' then
    update public.admin_vacant_actions set resolved_at = now()
     where apartment_id = p_id and action = 'proof_requested' and resolved_at is null;
  else
    raise exception 'Something went wrong. Please try again.';
  end if;
end;
$$;
revoke all on function public.admin_resolve_proof(text, uuid) from public, anon;
grant execute on function public.admin_resolve_proof(text, uuid) to authenticated;

-- Asking again starts a new wait: the old request is closed so the new one counts from now
-- (admin_request_proof and admin_request_vacant_proof insert a new row, which becomes the latest)

-- Daily: tell every admin once when a request passes 3 days without being closed
create or replace function public.remind_overdue_proofs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n int := 0;
  adm record;
begin
  with l as (
    update public.admin_listing_actions a set overdue_notified_at = now()
     where a.action = 'proof_requested' and a.resolved_at is null and a.overdue_notified_at is null
       and a.created_at < now() - interval '3 days'
       and a.created_at = (select max(b.created_at) from public.admin_listing_actions b
                            where b.listing_id = a.listing_id and b.action = 'proof_requested')
       and exists (select 1 from public.listings x where x.id = a.listing_id)
    returning a.id
  ), v as (
    update public.admin_vacant_actions a set overdue_notified_at = now()
     where a.action = 'proof_requested' and a.resolved_at is null and a.overdue_notified_at is null
       and a.created_at < now() - interval '3 days'
       and a.created_at = (select max(b.created_at) from public.admin_vacant_actions b
                            where b.apartment_id = a.apartment_id and b.action = 'proof_requested')
       and exists (select 1 from public.vacant_apartments x where x.id = a.apartment_id
                    and x.status in ('pending', 'published', 'paused'))
    returning a.id
  )
  select (select count(*) from l) + (select count(*) from v) into n;
  if n > 0 then
    for adm in select pr.id from public.profiles pr where pr.is_admin loop
      perform public.group_notify(
        adm.id, 'proof_overdue',
        n || ' proof request' || case when n = 1 then ' has' else 's have' end || ' waited more than 3 days. Open "Proof overdue" to decide.',
        '/admin/proof'
      );
    end loop;
  end if;
end;
$$;
revoke all on function public.remind_overdue_proofs() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('remind-overdue-proofs', '30 7 * * *', 'select public.remind_overdue_proofs()');
exception when others then
  raise notice 'The automatic reminder job could not be created (%). Check that pg_cron is on.', sqlerrm;
end;
$$;
