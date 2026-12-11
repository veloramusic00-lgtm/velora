# Phase 04: Private Supabase Audio Storage (`user-audio`)

## Bucket & Access Model
- Reuses private Supabase Storage bucket `user-audio` (non-public; strict owner-folder path `${userId}/${timestamp}-${rand}.${ext}`).
- Enforces client-side + Storage validation in `src/repositories/audioAssets.repository.ts`:
  - Max file size: `50 MB` (`MAX_USER_AUDIO_BYTES`).
  - Allowed MIME types & audio extensions: FLAC, WAV, MP3, M4A/AAC, OGG, Opus, WebM.
  - Pre-upload SHA-256 deduplication per `owner_user_id`.
- Orphan prevention: failed `audio_assets` database inserts automatically invoke `supabase.storage.from('user-audio').remove([storagePath])`.
- Short-lived signed URLs (`createSignedAudioUrl(..., 1800)`) power secure playback and authenticated downloads; `DownloadWorker` automatically renews expiring tokens via `refreshSignedUrl`.
- `fetchUserStorageStats(userId)` and `deletePrivateUserAudioAsset(...)` maintain owner-only quota accounting and synchronized deletion.
