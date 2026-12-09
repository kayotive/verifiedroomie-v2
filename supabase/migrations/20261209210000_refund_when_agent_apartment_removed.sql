-- When an agent deletes an apartment (or their whole account), every group that paid a Connect Point to
-- contact them about it gets the point back, with a notice. Not refunded: the group already took that
-- apartment, or already took the point back. Safe to run more than once.
create or replace function public.refund_contacts_on_vacant_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  for c in
    select vc.id, vc.requested_by
      from public.vacant_contacts vc
     where vc.apartment_id = old.id and vc.refunded_at is null and vc.outcome is null
  loop
    if exists (select 1 from public.profiles p where p.id = c.requested_by) then
      update public.profiles set connect_points = connect_points + 1 where id = c.requested_by;
      perform public.group_notify(
        c.requested_by, 'refund',
        'An apartment you contacted was removed by the agent, so your Connect Point was returned.',
        '/vacant'
      );
    end if;
  end loop;
  return old;
end;
$$;
revoke all on function public.refund_contacts_on_vacant_delete() from public, anon, authenticated;

drop trigger if exists refund_contacts_on_vacant_delete_trg on public.vacant_apartments;
create trigger refund_contacts_on_vacant_delete_trg
  before delete on public.vacant_apartments
  for each row execute function public.refund_contacts_on_vacant_delete();
