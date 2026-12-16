-- Two-step login for admin accounts (authenticator app).
-- This migration is SAFE to run on its own: nothing is forced yet.
--   * An admin who has set up an authenticator app must always give the code (their session needs level aal2).
--   * An admin who has NOT set one up keeps working, until the owner flips the switch with
--     sql/ENFORCE_admin_two_step_RUN_AFTER_EVERYONE_ENROLLED.sql.

-- 1. The switch (stored in the private settings table; nobody can read it from the app)
create table if not exists public.admin_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_settings enable row level security;
revoke all on public.admin_settings from public, anon, authenticated;

create or replace function public.admin_mfa_required()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.value = 'true' from public.admin_settings s where s.key = 'admin_mfa_required'), false)
$$;
revoke all on function public.admin_mfa_required() from public, anon;
grant execute on function public.admin_mfa_required() to authenticated;

-- 2. Keep the old password-only check under a private name (copied from the live function, so
--    whatever it does today stays exactly the same). Only is_admin() itself calls it.
do $$
declare
  v_def text;
begin
  if to_regprocedure('public.is_admin_pw()') is null then
    v_def := pg_get_functiondef('public.is_admin()'::regprocedure);
    v_def := replace(v_def, 'public.is_admin()', 'public.is_admin_pw()');
    execute v_def;
  end if;
end $$;
revoke all on function public.is_admin_pw() from public, anon, authenticated;

-- 3. is_admin() now also needs the two-step code. Every admin function and every admin read
--    in the app goes through it, so the database itself says no without the code.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public.is_admin_pw() then false
    when coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' then true
    -- no code yet: allowed only if the switch is off AND this admin has no authenticator set up
    when public.admin_mfa_required() then false
    when exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') then false
    else true
  end
$$;
