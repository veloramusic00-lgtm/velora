-- VELORA Phase 01 - Supabase Storage Buckets & Access Policies

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('playlist-artwork', 'playlist-artwork', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('user-assets', 'user-assets', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read access for user avatars & custom playlist artwork (strictly scoped writes)
CREATE POLICY "avatars_public_select" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'avatars');

CREATE POLICY "avatars_user_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "avatars_user_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "avatars_user_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Playlist artwork bucket
CREATE POLICY "playlist_artwork_public_select" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'playlist-artwork');

CREATE POLICY "playlist_artwork_user_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'playlist-artwork'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "playlist_artwork_user_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'playlist-artwork'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'playlist-artwork'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "playlist_artwork_user_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'playlist-artwork'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Private user-assets bucket (strictly owner-only SELECT/INSERT/UPDATE/DELETE)
CREATE POLICY "user_assets_own_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'user-assets'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "user_assets_own_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'user-assets'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "user_assets_own_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'user-assets'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'user-assets'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "user_assets_own_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'user-assets'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );
