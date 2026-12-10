-- Branch 2 review fixes (10 Dec 2026): requests and points. Safe to run more than once.

-- 1. A person answering a request can only turn a waiting request into accepted or declined.
--    Before, they could set any status directly (for example re-open a declined, cancelled or expired request).
--    Cancel, expiry and refunds run inside our own functions and are not affected.
create or replace function public.connection_status_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and current_user in ('authenticated', 'anon') then
    if auth.uid() is distinct from old.receiver_id
       or old.status <> 'pending'
       or new.status not in ('accepted', 'rejected') then
      raise exception 'This request cannot be changed.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists connection_status_guard_trg on public.connections;
create trigger connection_status_guard_trg
  before update of status on public.connections
  for each row execute function public.connection_status_guard();

-- 2. Remove direct write rights nobody needs (row rules already blocked them; this is a second lock).
revoke insert, update, delete on public.payments from authenticated;
revoke insert, delete on public.connections from authenticated;
revoke insert, delete on public.notifications from authenticated;
revoke delete on public.id_verifications from authenticated;
revoke delete on public.reports from authenticated;
revoke update on public.saved_listings from authenticated;

-- 3. Notices: a person may only mark their own notices as read, not rewrite their text or link.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- 4. Automatic (trigger) functions are not meant to be called by anyone.
revoke execute on function public.refund_pending_on_group_delete() from public, anon, authenticated;
