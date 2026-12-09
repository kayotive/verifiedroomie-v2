-- Account deletion check (9 Dec 2026)
-- The admin log (ID decisions, suspensions, appeals) kept a person's records after their account was deleted.
-- Now a person's log lines are removed with their account, as the Privacy Policy says.
-- Admin lines about an admin who no longer exists keep the line but forget who. Safe to run more than once.

-- Tidy up lines that already belong to deleted accounts
delete from public.admin_log where person_id is not null and not exists (select 1 from auth.users u where u.id = public.admin_log.person_id);
update public.admin_log set admin_id = null where admin_id is not null and not exists (select 1 from auth.users u where u.id = public.admin_log.admin_id);

do $$
begin
  alter table public.admin_log add constraint admin_log_person_fk foreign key (person_id) references auth.users(id) on delete cascade;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter table public.admin_log add constraint admin_log_admin_fk foreign key (admin_id) references auth.users(id) on delete set null;
exception when duplicate_object then null;
end $$;
