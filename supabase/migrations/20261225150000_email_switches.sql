-- Email switches (25 Dec 2026). Safe to run more than once.
--
-- Lets the owner stop and resume any kind of notification EMAIL with one line of SQL.
-- A stopped kind is still shown in the app (the bell). Only the email is skipped.
--   Stop:    select public.stop_email('seeker_connect_reminder');
--   Resume:  select public.resume_email('seeker_connect_reminder');
--   See what is stopped:  select * from public.email_switches;
-- A name also covers every kind that starts with it plus an underscore
-- (seeker_connect_reminder covers seeker_connect_reminder_1 to _4; welcome covers welcome_gift).
-- The app never skips these, even if stopped: inactive_warning, owner_final_notice, points_credited.

begin;

create table if not exists public.email_switches (
  kind text primary key,
  stopped_at timestamptz not null default now()
);
alter table public.email_switches enable row level security;
revoke all on public.email_switches from public, anon, authenticated;
grant select, insert, update, delete on public.email_switches to service_role;

create or replace function public.stop_email(p_kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  p_kind := lower(trim(coalesce(p_kind, '')));
  if p_kind = '' then raise exception 'Give the email name, for example seeker_connect_reminder'; end if;
  insert into public.email_switches (kind) values (p_kind) on conflict (kind) do nothing;
  return 'STOPPED: ' || p_kind;
end;
$$;

create or replace function public.resume_email(p_kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  p_kind := lower(trim(coalesce(p_kind, '')));
  delete from public.email_switches where kind = p_kind;
  return 'RESUMED: ' || p_kind;
end;
$$;

revoke all on function public.stop_email(text) from public, anon, authenticated;
revoke all on function public.resume_email(text) from public, anon, authenticated;

commit;
