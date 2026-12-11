# VELORA — Supabase Storage Architecture

## Buckets
Configured in `supabase/migrations/202612110003_storage_buckets.sql`:
1. **`avatars`** — Public-read bucket, `2 MB` size limit, `image/jpeg`, `image/png`, `image/webp`. Used for user profile photos.
2. **`playlist-artwork`** — Public-read bucket, `5 MB` size limit, `image/jpeg`, `image/png`, `image/webp`. Used for custom playlist cover uploads.
3. **`user-assets`** — Private bucket (`public = false`), `10 MB` size limit, `image/jpeg`, `image/png`, `image/webp`. Strictly owner-only read & write via short-lived signed URLs.

## Security & Orphan Prevention
- Write (`INSERT`, `UPDATE`, `DELETE`) policies enforce `(storage.foldername(name))[1] = (select auth.uid())::text` so no authenticated user can upload or overwrite files inside another user's UID prefix.
- `src/repositories/storage.repository.ts` validates MIME type and byte size client-side before sending requests, scopes object keys to `${userId}/${prefix}-${timestamp}.${ext}`, removes the previous user-owned asset when replaced, and delegates server-side cleanup during account deletion to the `delete-account` Edge Function.
- Phase 2+ music audio binaries are strictly excluded from Storage in Phase 1.
