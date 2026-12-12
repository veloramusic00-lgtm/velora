-- VELORA personal library upload hardening.
-- Existing frontend and application validation already restrict user-audio uploads
-- to FLAC/WAV; this migration aligns the private bucket server-side.
-- Do not apply automatically. Review and deploy as an explicit database migration.

UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'audio/flac',
    'audio/x-flac',
    'audio/wav',
    'audio/wave',
    'audio/x-wav'
  ]::text[]
WHERE id = 'user-audio';
