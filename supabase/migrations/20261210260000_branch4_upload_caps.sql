-- Branch 4 review (10 Dec 2026): a person can no longer fill storage with unlimited files.
-- Limits per person (counted across all their files in that bucket):
--   listing-media (apartment photos and videos): 150 files  (an agent can have 10 apartments x 12 files)
--   avatars: 10 files     id-documents: 20 files
-- The apartment forms already stop at 12 files per apartment; this protects against people calling storage directly.
-- If your Supabase refuses to change these storage rules from the SQL editor, the migration says so and changes nothing.
do $$
begin
  drop policy if exists "owners upload listing media" on storage.objects;
  create policy "owners upload listing media" on storage.objects for insert to authenticated
    with check (
      bucket_id = 'listing-media'
      and (storage.foldername(name))[1] = (auth.uid())::text
      and (select count(*) from storage.objects o
            where o.bucket_id = 'listing-media' and (storage.foldername(o.name))[1] = (auth.uid())::text) < 150
    );

  drop policy if exists "users upload own avatar" on storage.objects;
  create policy "users upload own avatar" on storage.objects for insert to authenticated
    with check (
      bucket_id = 'avatars'
      and (storage.foldername(name))[1] = (auth.uid())::text
      and (select count(*) from storage.objects o
            where o.bucket_id = 'avatars' and (storage.foldername(o.name))[1] = (auth.uid())::text) < 10
    );

  drop policy if exists "users upload own id document" on storage.objects;
  create policy "users upload own id document" on storage.objects for insert to authenticated
    with check (
      bucket_id = 'id-documents'
      and (storage.foldername(name))[1] = (auth.uid())::text
      and (select count(*) from storage.objects o
            where o.bucket_id = 'id-documents' and (storage.foldername(o.name))[1] = (auth.uid())::text) < 20
    );
exception when insufficient_privilege then
  raise notice 'Could not change storage rules from here (no permission). Nothing was changed. Tell Claude.';
end $$;
