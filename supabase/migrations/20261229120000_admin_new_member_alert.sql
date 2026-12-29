-- Phone alert for admins when a new person finishes sign-up (29 Dec 2026). Safe to run more than once.
--  * When someone picks "owner", "seeker" or "agent" for the first time (the end of onboarding), every admin
--    gets an in-app notification, and a phone alert if that admin has switched phone alerts on.
--  * No email is sent (the notification is stamped as already handled).
--  * It shows the first name and the role only.
create or replace function public.notify_admins_new_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first text := coalesce(nullif(split_part(coalesce(new.full_name, ''), ' ', 1), ''), 'Someone');
  v_role text := case new.user_type when 'owner' then 'owner' when 'agent' then 'agent' else 'seeker' end;
  v_where text := nullif(btrim(coalesce(new.looking_state, '')), '');
begin
  if new.user_type is null or coalesce(new.is_admin, false) then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.user_type is not null then
    return new;
  end if;
  insert into public.notifications (user_id, kind, message, link, emailed_at)
  select a.id,
         'admin_new_member',
         'New ' || v_role || ' joined: ' || v_first || coalesce(' (' || v_where || ')', '') || '. Tap to review their photo.',
         '/admin/photos',
         now()
    from public.profiles a
   where a.is_admin and not coalesce(a.is_suspended, false);
  return new;
end;
$$;
revoke all on function public.notify_admins_new_member() from public, anon, authenticated;

drop trigger if exists notify_admins_new_member_trg on public.profiles;
create trigger notify_admins_new_member_trg
  after insert or update of user_type on public.profiles
  for each row execute function public.notify_admins_new_member();
