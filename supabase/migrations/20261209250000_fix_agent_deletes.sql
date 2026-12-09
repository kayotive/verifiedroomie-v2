-- Supabase does not allow SQL to delete rows in storage.objects ("Direct deletion from
-- storage tables is not allowed. Use the Storage API instead."). The old trigger on
-- vacant_media did exactly that, so deleting an apartment, replacing/removing a photo,
-- or deleting an agent account all failed. Files are now removed by the app through the
-- Storage API, so the trigger is dropped.
drop trigger if exists vacant_media_cleanup_trg on public.vacant_media;
drop function if exists public.vacant_media_cleanup();
