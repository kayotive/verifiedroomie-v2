-- Adds the faint VerifiedRoomie mark to apartment photos that were uploaded before the mark existed.
-- Safe to run more than once.
--
-- What this does:
--  1. Adds two columns to both photo tables: marked_at (when the photo got its mark) and original_path
--     (where the untouched original is kept as a private backup).
--  2. Creates a PRIVATE storage bucket "listing-originals" for those backups. It has no policies, so only
--     the server (service role) can read or write it. Nobody on the website can reach it.
--  3. Every photo added from now on is stamped as marked automatically (the app already marks new photos),
--     so the backfill never marks a photo twice.
--  4. Photos that were uploaded after the app started marking them (from 26 Dec 2026, 22:15 Lagos time)
--     are stamped as already marked.

alter table public.listing_media add column if not exists marked_at timestamptz;
alter table public.listing_media add column if not exists original_path text;
alter table public.vacant_media  add column if not exists marked_at timestamptz;
alter table public.vacant_media  add column if not exists original_path text;

insert into storage.buckets (id, name, public)
values ('listing-originals', 'listing-originals', false)
on conflict (id) do nothing;

create or replace function public.stamp_new_media_marked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.marked_at is null then
    new.marked_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_new_media_marked_trg on public.listing_media;
create trigger stamp_new_media_marked_trg
  before insert on public.listing_media
  for each row execute function public.stamp_new_media_marked();

drop trigger if exists stamp_new_media_marked_trg on public.vacant_media;
create trigger stamp_new_media_marked_trg
  before insert on public.vacant_media
  for each row execute function public.stamp_new_media_marked();

-- Photos uploaded after the app began marking them (26 Dec 2026, 22:15 Lagos = 21:15 UTC)
update public.listing_media m
   set marked_at = o.created_at
  from storage.objects o
 where o.bucket_id = 'listing-media'
   and o.name = m.path
   and m.marked_at is null
   and o.created_at >= timestamptz '2026-12-26 21:15:00+00';

update public.vacant_media m
   set marked_at = o.created_at
  from storage.objects o
 where o.bucket_id = 'listing-media'
   and o.name = m.path
   and m.marked_at is null
   and o.created_at >= timestamptz '2026-12-26 21:15:00+00';
