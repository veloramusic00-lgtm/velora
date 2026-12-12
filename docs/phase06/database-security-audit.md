# Database & Security Audit Report (`Stage 3–4`)

**Project:** `zbeegacjlvuqgrttutol`  
**Audit Date:** 2026-12-12

## 1. PostgreSQL Row Level Security (RLS) Verification
Executed live introspection and an atomic `BEGIN; ... ROLLBACK;` two-user isolation test (`User A` vs `User B` JWT claims under `SET LOCAL ROLE authenticated`):
- **All 26 public schema tables** confirmed `rowsecurity = true`.
- **Cross-Tenant Isolation Proof (`ALL_CROSS_TENANT_RLS_CHECKS_PASSED`)**:
  - User B was blocked (`0` rows returned / `0` rows mutated) when attempting to read, update, or delete User A's private `playlists`, `download_tasks`, `download_assets`, `storage_usage`, `audio_assets`, `profiles`, `liked_tracks`, and `listening_history`.
  - Calling `public.get_shared_playlist(v_pl, NULL, v_share)` with a valid `share_token` while playlist `visibility = 'private'` returned `NULL` to User B cleanly.
- **Anonymous Probe (`verify-live-backend.mjs`)**: Confirmed `profiles` returns `0` rows to `anon`, `playlists` insert is rejected by RLS, while seeded public catalogue tables (`genres`: `7`, `tracks`: `20`) are safely readable.

## 2. Storage Bucket Audit (`storage.buckets`)
- `user-audio`: `public = false`, `file_size_limit = 52428800` (50 MB), strict audio MIME allowlist (`audio/flac`, `audio/wav`, `audio/mpeg`, `audio/mp4`, `audio/aac`, `audio/ogg`, `audio/opus`, `audio/webm`), owner-scoped `storage.objects` policies (`user_audio_own_*`).
- `user-assets`: `public = false`, `10 MB` image allowlist.
- `avatars` / `playlist-artwork`: Public read for profile/cover display; owner-only `INSERT`/`UPDATE`/`DELETE` constrained by `(storage.foldername(name))[1] = auth.uid()::text`.

## 3. Supabase Security Advisor Findings & Edge Function Fixes
- **`anon_security_definer_function_executable` / `authenticated_security_definer_function_executable` (`public.get_shared_playlist`)**: Audited full PL/pgSQL source (`SET search_path = 'public'`). Strictly enforces `visibility = 'public'`, `is_system = true`, owner `auth.uid()`, OR `visibility = 'unlisted' AND share_token = p_share_token`, never leaking email/PII. Deliberately callable via RPC for share links.
- **`auth_leaked_password_protection`**: Flagged as dashboard-level Auth recommendation (`HaveIBeenPwned` compromised password check currently disabled in hosted Auth settings — enable in Supabase Dashboard > Authentication > Password Protection).
- **Fixed Defect (P1) — `supabase/functions/delete-account/index.ts`**: Updated storage cleanup bucket list from `["avatars", "playlist-artwork", "user-assets"]` to `["avatars", "playlist-artwork", "user-assets", "user-audio"]` so deleting an account also purges private `user-audio` binaries (Edge Function file updated in repo; requires `supabase functions deploy delete-account` on Supabase project).
- **Fixed Defect (P1) — `supabase/functions/metadata-proxy/index.ts`**: Enforced resource path allowlist (`/^\/(recording|release|release-group|artist|isrc|work)\b/i`) and rejected traversal/special characters (`..`, `//`, `\`, `@`, `#`) + clamped Jamendo `limit` (`1..25`).
