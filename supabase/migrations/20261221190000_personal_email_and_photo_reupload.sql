-- 21 Dec 2026. Safe to run more than once.
--  1. send_personal_email(): an email to ONE person, in the normal VerifiedRoomie email look.
--     Run it from the Supabase SQL editor (see sql/TEMPLATE_email_one_person.sql). Not callable from the app.
--  2. admin_request_new_photo(): for a profile photo the admin cannot see. Asks the person to upload
--     it again WITHOUT flagging it, and clears an earlier flag.

begin;

create or replace function public.send_personal_email(
  p_email text,
  p_subject text,
  p_body text,
  p_link text default '/dashboard',
  p_clear_photo_flag boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if btrim(coalesce(p_subject, '')) = '' or btrim(coalesce(p_body, '')) = '' then
    raise exception 'Write a subject and a message first.';
  end if;
  if p_link is null or left(p_link, 1) <> '/' or left(p_link, 2) = '//' then
    raise exception 'The page link must start with a single / (for example /profile).';
  end if;

  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then
    raise exception 'No account found with the email %.', p_email;
  end if;

  if p_clear_photo_flag then
    update public.profiles
       set photo_status = 'unreviewed', photo_flagged_at = null
     where id = v_id and photo_status = 'flagged';
  end if;

  -- First line = email subject, the rest = the message
  insert into public.notifications (user_id, kind, message, link)
  values (v_id, 'personal_message', btrim(p_subject) || E'\n' || btrim(p_body), p_link);

  return 'Queued. The email goes to ' || lower(btrim(p_email)) || ' within about 2 minutes.';
end;
$$;
revoke all on function public.send_personal_email(text, text, text, text, boolean) from public, anon, authenticated;

create or replace function public.admin_request_new_photo(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Admins only.';
  end if;
  update public.profiles
     set photo_status = 'unreviewed', photo_flagged_at = null
   where id = p_user and not is_admin;
  if not found then
    raise exception 'Profile not found.';
  end if;

  insert into public.notifications (user_id, kind, message, link)
  values (
    p_user, 'personal_message',
    'Please upload your profile photo again' || E'\n' ||
    'We could not display your profile photo. It may be in an unsupported format or damaged. Please log in, open your profile and choose a photo from your phone''s gallery, or take a new one with the camera. Please use a standard JPG, JPEG or PNG image. Thank you!',
    '/profile');

  insert into public.admin_log (admin_id, person_id, kind)
  values (auth.uid(), p_user, 'photo_reupload_requested');
end;
$$;
revoke all on function public.admin_request_new_photo(uuid) from public, anon;
grant execute on function public.admin_request_new_photo(uuid) to authenticated;

commit;
