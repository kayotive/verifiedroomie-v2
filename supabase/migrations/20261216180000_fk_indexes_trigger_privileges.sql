-- 16 Dec 2026: speed and tidy-up found by the database health check (P43) and the Security Advisor.
-- 1. Indexes on seven foreign-key columns that had none (keeps lookups and deletes fast as the tables grow).
-- 2. Trigger functions can no longer be called directly by the public, by signed-out visitors or by signed-in users.
--    Triggers still run exactly as before: a trigger does not need the person to hold permission on its function.
-- Safe to run more than once. No data changes.

create index if not exists listing_pair_dismissals_admin_idx on public.listing_pair_dismissals (admin_id);
create index if not exists search_groups_state_idx on public.search_groups (state);
create index if not exists vacant_apartments_state_idx on public.vacant_apartments (state);
create index if not exists admin_vacant_actions_agent_idx on public.admin_vacant_actions (agent_id);
create index if not exists admin_vacant_actions_admin_idx on public.admin_vacant_actions (admin_id);
create index if not exists vacant_pair_dismissals_admin_idx on public.vacant_pair_dismissals (admin_id);
create index if not exists declined_pairs_user_b_idx on public.declined_pairs (user_b);

do $$
declare
  f record;
  n int := 0;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    n := n + 1;
  end loop;
  raise notice 'Closed % trigger functions to direct calls.', n;
end $$;
