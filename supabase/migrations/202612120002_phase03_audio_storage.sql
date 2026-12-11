-- VELORA Phase 03 - Private User Audio Storage Bucket & Strict Owner RLS

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-audio',
  'user-audio',
  false,
  52428800,
  ARRAY[
    'audio/flac',
    'audio/x-flac',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/x-m4a',
    'audio/aac',
    'audio/ogg',
    'audio/opus',
    'audio/webm'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "user_audio_own_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'user-audio'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "user_audio_own_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'user-audio'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "user_audio_own_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'user-audio'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'user-audio'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE POLICY "user_audio_own_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'user-audio'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );
