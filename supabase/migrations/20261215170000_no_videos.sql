-- Videos are no longer part of VerifiedRoomie. The upload forms no longer offer them; this stops any
-- new video row from being added, even by someone calling the database directly.
-- Existing rows (if any) are left alone: run sql/P37_check_videos_READ_ONLY.sql to see how many there are.

create or replace function public.block_new_videos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if to_jsonb(new) ->> 'kind' = 'video' then
    raise exception 'Videos are not supported. Please add photos instead.';
  end if;
  return new;
end;
$$;

drop trigger if exists block_new_videos_trg on public.listing_media;
create trigger block_new_videos_trg
  before insert on public.listing_media
  for each row execute function public.block_new_videos();

drop trigger if exists block_new_videos_trg on public.vacant_media;
create trigger block_new_videos_trg
  before insert on public.vacant_media
  for each row execute function public.block_new_videos();
