-- Speed review (R9): missing indexes on foreign keys, and policies that
-- look up the logged-in user once per query instead of once per row.
-- Safe to run more than once. Changes no data and no rules, only speed.

create index if not exists connections_receiver_idx   on public.connections (receiver_id, status);
create index if not exists listing_media_listing_idx  on public.listing_media (listing_id);
create index if not exists listings_owner_idx         on public.listings (owner_id);
create index if not exists messages_user_idx          on public.messages (user_id);
create index if not exists saved_listings_listing_idx on public.saved_listings (listing_id);
create index if not exists reports_reported_idx       on public.reports (reported_user_id);
create index if not exists reports_reporter_idx       on public.reports (reporter_id);
create index if not exists reports_listing_idx        on public.reports (listing_id);
create index if not exists blocks_blocked_idx         on public.blocks (blocked_id);
create index if not exists search_groups_owner_idx    on public.search_groups (owner_id);
create index if not exists vacant_contacts_group_idx  on public.vacant_contacts (group_id);
create index if not exists payment_refunds_payment_idx on public.payment_refunds (payment_id);
create index if not exists group_departures_user_idx  on public.group_departures (user_id);
create index if not exists group_invites_by_idx       on public.group_invites (invited_by);
create index if not exists payments_credited_by_idx   on public.payments (credited_by);
create index if not exists admin_log_admin_idx        on public.admin_log (admin_id);
create index if not exists admin_listing_actions_admin_idx on public.admin_listing_actions (admin_id);

-- Rewrite auth.uid() as (select auth.uid()) inside policies: same meaning, evaluated once.
do $$
declare
  r record;
  q text;
  w text;
  sql text;
  n int := 0;
  fix text := '(select auth.uid())';
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual,'') ~ 'auth\.uid\(\)' or coalesce(with_check,'') ~ 'auth\.uid\(\)')
  loop
    q := r.qual;
    w := r.with_check;
    if q is not null then
      q := replace(q, '( SELECT auth.uid() AS uid)', '@@KEEP@@');
      q := replace(q, '(select auth.uid())', '@@KEEP@@');
      q := replace(q, 'auth.uid()', fix);
      q := replace(q, '@@KEEP@@', fix);
    end if;
    if w is not null then
      w := replace(w, '( SELECT auth.uid() AS uid)', '@@KEEP@@');
      w := replace(w, '(select auth.uid())', '@@KEEP@@');
      w := replace(w, 'auth.uid()', fix);
      w := replace(w, '@@KEEP@@', fix);
    end if;
    sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if q is not null then sql := sql || ' using (' || q || ')'; end if;
    if w is not null then sql := sql || ' with check (' || w || ')'; end if;
    execute sql;
    n := n + 1;
  end loop;
  raise notice 'Rewrote % policies', n;
end $$;
