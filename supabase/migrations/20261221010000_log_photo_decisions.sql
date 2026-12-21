-- Profile photo decisions now go into the admin action history (21 Dec 2026). Safe to run more than once.
-- Approving or flagging a profile photo writes one row to admin_log, with the admin's name and the time.
-- (Photo suspensions were already logged as "suspended" with the reason "photo".)

begin;

create or replace function public.log_photo_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.photo_status is distinct from new.photo_status and new.photo_status in ('approved', 'flagged') then
    insert into public.admin_log (admin_id, person_id, kind)
    values (auth.uid(), new.id,
            case new.photo_status when 'approved' then 'photo_approved' else 'photo_flagged' end);
  end if;
  return null;
end;
$$;
revoke all on function public.log_photo_decision() from public, anon, authenticated;

drop trigger if exists log_photo_decision_trg on public.profiles;
create trigger log_photo_decision_trg
  after update of photo_status on public.profiles
  for each row execute function public.log_photo_decision();

commit;
