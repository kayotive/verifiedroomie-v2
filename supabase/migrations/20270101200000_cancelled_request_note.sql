-- When a sender cancels a waiting request, the person who got the email would find an empty
-- Requests page. This leaves a small private note for the receiver, inside the app only.
-- The note holds NO name, photo or details of the sender: only the receiver and the date.

create table if not exists public.request_cancel_notes (
  id uuid primary key default gen_random_uuid(),
  receiver_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists request_cancel_notes_receiver_idx on public.request_cancel_notes (receiver_id, created_at desc);

alter table public.request_cancel_notes enable row level security;
drop policy if exists "receiver reads own cancel notes" on public.request_cancel_notes;
create policy "receiver reads own cancel notes" on public.request_cancel_notes
  for select to authenticated using (receiver_id = auth.uid());
drop policy if exists "receiver clears own cancel notes" on public.request_cancel_notes;
create policy "receiver clears own cancel notes" on public.request_cancel_notes
  for delete to authenticated using (receiver_id = auth.uid());
revoke all on public.request_cancel_notes from anon, authenticated;
grant select, delete on public.request_cancel_notes to authenticated;

-- Works whether "cancel" deletes the request or changes its status.
-- Only when the SENDER does it while the request was still waiting (so expiry, declines,
-- accepts and account clean-ups never leave a note). It can never make a cancel fail.
create or replace function public.note_cancelled_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    if tg_op = 'DELETE' then
      if old.status = 'pending' and auth.uid() is not null and auth.uid() = old.requester_id then
        insert into public.request_cancel_notes (receiver_id) values (old.receiver_id);
      end if;
      return old;
    else
      if old.status = 'pending'
         and new.status is distinct from old.status
         and new.status not in ('accepted', 'rejected', 'pending')
         and auth.uid() is not null and auth.uid() = old.requester_id then
        insert into public.request_cancel_notes (receiver_id) values (old.receiver_id);
      end if;
      return new;
    end if;
  exception when others then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end;
end;
$$;
revoke execute on function public.note_cancelled_request() from public, anon, authenticated;

drop trigger if exists note_cancelled_request_del on public.connections;
create trigger note_cancelled_request_del
  after delete on public.connections
  for each row execute function public.note_cancelled_request();
drop trigger if exists note_cancelled_request_upd on public.connections;
create trigger note_cancelled_request_upd
  after update of status on public.connections
  for each row execute function public.note_cancelled_request();

-- Tidy up: notes older than 14 days are deleted every night (03:10 Lagos = 02:10 UTC).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('purge-cancel-notes') where exists (select 1 from cron.job where jobname = 'purge-cancel-notes');
    perform cron.schedule('purge-cancel-notes', '10 2 * * *', $c$delete from public.request_cancel_notes where created_at < now() - interval '14 days'$c$);
  end if;
end $$;
