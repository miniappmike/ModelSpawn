-- Marketplace: one optional preview video per listing, shown silent and looping as the first slide on her page (never
-- on the grid cards). A listing without one looks exactly as before.
--
-- The app is written to work before this runs: it reads the column on its own and treats an error as "no video", and
-- the admin's upload says this migration is needed.

-- Storage path of the video in the marketplace-videos bucket: <listing_id>/<file>. Not granted to API users (like
-- source_character_id); the server reads it with the service role, only for listings the public can already see.
alter table public.marketplace_listings add column if not exists preview_video_path text
  check (preview_video_path is null or char_length(preview_video_path) between 1 and 300);

-- Private, like marketplace-previews: pages get one-hour signed links. 50 MB (Supabase's default upload cap).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('marketplace-videos', 'marketplace-videos', false, 52428800, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do nothing;

-- Same rules as the preview pictures: readable while the listing is public, written only by admins. The server uses
-- the service role (and a signed upload link for the browser), so these are a second line of defence.
drop policy if exists "marketplace videos read" on storage.objects;
create policy "marketplace videos read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'marketplace-videos' and (public.listing_is_public((storage.foldername(name))[1]) or public.is_admin()));
drop policy if exists "marketplace videos admin write" on storage.objects;
create policy "marketplace videos admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'marketplace-videos' and public.is_admin());
drop policy if exists "marketplace videos admin delete" on storage.objects;
create policy "marketplace videos admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'marketplace-videos' and public.is_admin());
