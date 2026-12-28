# VELORA Batch 2.1 — Production Configuration & Verification Report

**Date:** 2026-12-28
**Branch:** `master` (local, ahead of `origin/master` — no push performed)
**Project ID (`supabase/config.toml`):** `zbeegacjlvuqgrttutol`

## 1. Environment Status

| Tool / Variable | Status | Observed |
| --- | --- | --- |
| Node.js | Verified Working | `v26.13.0` |
| npm | Verified Working | `11.20.0` |
| Git | Verified Working | `2.56.1.windows.2` |
| Java | Installed (Compatibility Note) | `OpenJDK 25.0.5.1` (AGP 8.13.0 / Gradle 8.14.3 typically expects JDK 17 or 21) |
| Supabase CLI | Blocked / Not Installed | Missing from PATH |
| Deno | Blocked / Not Installed | Missing from PATH |
| Android SDK (`ANDROID_HOME` / `ANDROID_SDK_ROOT` / `android/local.properties`) | Blocked / Not Configured | Empty / missing |
| `.env` / `.env.local` | Awaiting Manual Configuration | Not present in repo |

## 2. Supabase Project Status

- **Status:** `Awaiting Manual Configuration`
- `supabase/config.toml` references project `zbeegacjlvuqgrttutol` with:
  - `metadata-proxy` (`verify_jwt = true`)
  - `lrclib-proxy` (`verify_jwt = true`)
  - `delete-account` (`verify_jwt = true`)
  - `personal-music-proxy` (`verify_jwt = false`, enforces Bearer JWT internally for POST and short-lived HMAC `?token=` for GET)
  - `nexus-worker` (`verify_jwt = false`, enforces `X-Nexus-Worker-Secret`)
- Live `supabase status` / `supabase projects list` could not be executed because Supabase CLI is not installed locally.

## 3. Database Migration Readiness

**Audited migration:** `supabase/migrations/202612280001_batch2_supabase_production_hardening.sql`

- **Audit finding fixed:** Removed 3 redundant index definitions that duplicated indexes already created in `202612120001_phase03_music_intelligence.sql`:
  - `idx_audio_assets_track_id` (already exists)
  - `idx_tracks_isrc_lookup` (duplicated `idx_tracks_isrc`)
  - `idx_tracks_mb_recording_id` (duplicated `idx_tracks_mb_rec_unique`)
- **Remaining indexes verified unique & non-destructive:**
  - `idx_audio_assets_owner_status`
  - `idx_nexus_provider_accounts_owner_status`
  - `idx_nexus_audit_events_owner_recent`
  - `idx_download_tasks_owner_status`
- **Constraints & grants verified:**
  - `chk_audio_assets_safe_storage_path` uses `NOT VALID`, so existing records will not fail migration while all future inserts/updates are enforced.
  - `REVOKE EXECUTE ON FUNCTION public.nexus_validate_job_transition()` safely guarded by `pg_proc` existence check.
  - `REVOKE ALL ON public.nexus_provider_credentials / nexus_oauth_transactions` preserves service-role-only isolation.
- **Status:** `Awaiting Manual Configuration` (ready for manual `supabase db push` after explicit approval).

## 4. Edge Function Secrets Status

No `.env`, `.env.local`, or Supabase CLI session is present locally; therefore production secret presence could not be queried. Required secret names:

- **Required security secrets (generate 32+ random bytes each):**
  - `PERSONAL_MUSIC_ENCRYPTION_KEY`
  - `PLAYBACK_TOKEN_SECRET`
- **Optional CORS override:**
  - `ALLOWED_ORIGINS`
- **Optional provider secrets (only for providers you want enabled):**
  - `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI`
  - `LASTFM_API_KEY`
  - `THEAUDIODB_API_KEY`
  - `DISCOGS_TOKEN`
  - `YOUTUBE_DATA_API_KEY`
  - `APPLE_MUSIC_DEVELOPER_TOKEN`, `APPLE_MUSIC_KEY_ID`, `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_PRIVATE_KEY`, `APPLE_MUSIC_STOREFRONT`
  - `JAMENDO_CLIENT_ID`
  - `ACOUSTID_CLIENT_KEY`
  - `BANDCAMP_PROXY_URL`, `BANDCAMP_CLIENT_ID`, `BANDCAMP_CLIENT_SECRET`
  - `QOBUZ_PROXY_URL`, `QOBUZ_APP_ID`, `QOBUZ_APP_SECRET`
  - `SOUNDCLOUD_CLIENT_ID`, `SOUNDCLOUD_CLIENT_SECRET`
  - `AMPACHE_URL`, `AMPACHE_USERNAME`, `AMPACHE_PASSWORD`
  - `FUNKWHALE_URL`, `FUNKWHALE_TOKEN`
  - `MOPIDY_RPC_URL`

## 5. Deno & Edge Function Validation

- **Status:** `Blocked` (Deno CLI not installed)
- **Official Windows install command (manual):**
  ```powershell
  irm https://deno.land/install.ps1 | iex
  ```
- **Manual validation command after install:**
  ```powershell
  deno check supabase/functions/personal-music-proxy/index.ts supabase/functions/metadata-proxy/index.ts supabase/functions/lrclib-proxy/index.ts supabase/functions/delete-account/index.ts supabase/functions/nexus-worker/index.ts
  ```
- Unit/integration logic is verified via Vitest (`handler.test.ts`, `providerStatus.test.ts`, `theaudiodb.test.ts`, `jamendo.test.ts`, `rateLimit.test.ts`).

## 6. Android SDK & Gradle Validation

- **Status:** `Blocked` (no Android SDK / `local.properties` configured)
- **Project versions:** `compileSdk 36`, `targetSdk 36`, `minSdk 24`, AGP `8.13.0`, Gradle wrapper `8.14.3`, Media3 `1.8.0`.
- **Java note:** Installed `OpenJDK 25.0.5.1`; use Android Studio's bundled JDK 17/21 when building AGP 8.13.0.
- **Manual steps after installing Android Studio & SDK:**
  ```powershell
  cd C:\Users\avik\velora
  npm run android:sync
  cd android
  .\gradlew.bat testDebugUnitTest assembleDebug
  ```

## 7. Provider & Personal Server Status

| Category | Provider | Status |
| --- | --- | --- |
| Public Metadata | MusicBrainz, Cover Art Archive, Deezer, LRCLIB | Implemented, Not Live Verified |
| Public Audio | Audius, Internet Archive | Implemented, Not Live Verified |
| Credentialed Metadata | Spotify, Last.fm, TheAudioDB, Discogs, Apple Music, YouTube Data API, AcoustID | Awaiting Credentials |
| Credentialed Audio | Jamendo | Awaiting Credentials |
| Partner-Gated Audio | Bandcamp, Qobuz, SoundCloud | Awaiting Credentials |
| Personal Cloud | Supabase Private Storage (`user-audio`) | Awaiting Manual Configuration |
| Personal Servers | Navidrome, Subsonic Compatible Server | Implemented, Not Live Verified (awaiting secrets + user server) |
| Open Servers | Ampache, Funkwhale, Mopidy | Awaiting Credentials |

## 8. Security Audit

- **Secret scan (`git grep` for `sk_live`, `service_role`, `client_secret`, `PRIVATE_KEY` excluding `.md`/`.sql`/`.example`):** 0 secret values exposed. Only 1 prose notice in `src/music/sources/providers/BandcampProvider.ts:49`.
- **CORS:** Strict `ALLOWED_ORIGINS` allowlist with `Vary: Origin` across `personal-music-proxy`, `metadata-proxy`, `lrclib-proxy`, and `delete-account` (zero wildcard CORS).
- **SSRF / Redirects:** HTTPS-only, blocks private/loopback/link-local/metadata/IPv6/numeric IP hosts, blocks cross-origin redirects.
- **Encryption & Tokens:** AES-GCM with AAD binding for personal server credentials; HMAC-SHA256 short-lived playback tokens; zero plaintext password storage.
- **Stream Validation:** Rejects HTML/JSON/XML/text responses disguised as HTTP 200, zero-byte responses, and malformed `Content-Range` headers.
- **Rate Limiting:** Bounded sliding-window rate limiter on `personal-music-proxy`, `metadata-proxy`, and `lrclib-proxy`.

## 9. Automated Validation Results (Batch 2.1)

See final commit summary for exact `npm run build`, `npm run lint`, `git diff --check`, and `npx vitest run` results.
