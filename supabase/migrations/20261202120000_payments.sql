-- Online payments (Squad). Run this in the Supabase SQL editor BEFORE pushing the code.
-- 1) New accounts start with 0 Connect Points.
-- 2) A table that records every purchase attempt.
-- 3) A function that adds the points once, and only once, per payment.

alter table public.profiles alter column connect_points set default 0;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  tx_ref text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null,
  points integer not null check (points > 0),
  amount_kobo integer not null check (amount_kobo > 0),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

alter table public.payments enable row level security;

-- People can see their own payments. Nobody can write from the browser.
drop policy if exists "read own payments" on public.payments;
create policy "read own payments" on public.payments
  for select to authenticated
  using (user_id = auth.uid());

-- Adds the points for a confirmed payment. Safe to call twice: the second call does nothing.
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
  if not found then
    return 'unknown';
  end if;
  if v_pay.status = 'paid' then
    return 'already';
  end if;

  update public.payments set status = 'paid', paid_at = now() where id = v_pay.id;
  update public.profiles set connect_points = connect_points + v_pay.points where id = v_pay.user_id;
  return 'credited';
end;
$function$;

-- Only our server (service role) may call it. Never the browser.
revoke all on function public.credit_payment(text) from public, anon, authenticated;
grant execute on function public.credit_payment(text) to service_role;
