-- Declined requests are remembered per PAIR of people (16 Dec 2026).
-- If an owner declines a seeker, or a seeker declines an owner's invitation, the two stay hidden
-- from each other and cannot send each other new requests, even if a listing is deleted and posted again.
-- The record is removed when either person deletes their account.

create table if not exists public.declined_pairs (
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
alter table public.declined_pairs enable row level security;
revoke all on public.declined_pairs from public, anon, authenticated;

-- Remember a decline
create or replace function public.record_decline()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if new.status = 'rejected' and (tg_op = 'INSERT' or old.status is distinct from 'rejected') then
    insert into public.declined_pairs (user_a, user_b)
    values (least(new.requester_id, new.receiver_id), greatest(new.requester_id, new.receiver_id))
    on conflict do nothing;
  end if;
  return new;
end;
$function$;

drop trigger if exists record_decline_trg on public.connections;
create trigger record_decline_trg
  after insert or update of status on public.connections
  for each row execute function public.record_decline();

-- Keep the declines that already exist
insert into public.declined_pairs (user_a, user_b)
select distinct least(c.requester_id, c.receiver_id), greatest(c.requester_id, c.receiver_id)
from public.connections c
where c.status = 'rejected'
on conflict do nothing;

-- No new request between a declined pair
create or replace function public.block_declined_request()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if exists (
    select 1 from public.declined_pairs d
    where d.user_a = least(new.requester_id, new.receiver_id)
      and d.user_b = greatest(new.requester_id, new.receiver_id)
  ) then
    raise exception 'This person is not available for you.';
  end if;
  return new;
end;
$function$;

drop trigger if exists block_declined_request_trg on public.connections;
create trigger block_declined_request_trg
  before insert on public.connections
  for each row execute function public.block_declined_request();

-- The people the signed-in person is declined with (either way). The app hides them from lists.
create or replace function public.declined_user_ids()
 returns uuid[]
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(array_agg(distinct x), '{}')
  from (
    select user_b as x from public.declined_pairs where user_a = auth.uid()
    union all
    select user_a as x from public.declined_pairs where user_b = auth.uid()
  ) t;
$function$;

revoke all on function public.declined_user_ids() from public, anon;
grant execute on function public.declined_user_ids() to authenticated;
