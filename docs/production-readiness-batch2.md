# VELORA Integration Repair Batch 2 — Production Readiness

This document covers the configuration, deployment, and verification steps for the Batch 2 infrastructure hardening changes on `master`.

## 1. Environment Variables (Names Only)

Configure **public** frontend variables in `.env.local` (never put secrets in `VITE_*`):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_AUDIUS_APP_NAME`
- `VITE_BANDCAMP_PROXY_URL`
- `VITE_QOBUZ_PROXY_URL`
- `VITE_SPOTIFY_REDIRECT_URI`
- `VITE_APPLE_MUSIC_STOREFRONT`
- `VITE_AUDIO_NATIVE_BRIDGE`

Configure **private** Supabase Edge Function secrets via `supabase secrets set`:

- `PERSONAL_MUSIC_ENCRYPTION_KEY` (32+ random bytes — AES-GCM key for encrypted per-user Navidrome/Subsonic connections)
- `PLAYBACK_TOKEN_SECRET` (32+ random bytes — HMAC-SHA256 signing key for short-lived stream tokens)
- `ALLOWED_ORIGINS` (optional comma-separated list of additional allowed origins)
- `THEAUDIODB_API_KEY`
- `LASTFM_API_KEY`
- `DISCOGS_TOKEN`
- `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI`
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

## 2. Supabase Migration & Edge Function Deployment (Manual)

Review and apply migrations manually when ready (never applied automatically):

```powershell
supabase db push
```

Additive migration added in Batch 2:
- `supabase/migrations/202612280001_batch2_supabase_production_hardening.sql` (covering indexes, trigger privilege revoke, `NOT VALID` safe `storage_path` check constraint, service-role credential lock-down).

Edge Functions configured in `supabase/config.toml`:
- `metadata-proxy` (`verify_jwt = true`)
- `lrclib-proxy` (`verify_jwt = true`)
- `delete-account` (`verify_jwt = true`)
- `personal-music-proxy` (`verify_jwt = false` — supports short-lived HMAC `?token=` streaming and validates Bearer JWT internally for all control-plane actions)
- `nexus-worker` (`verify_jwt = false` — protected by `X-Nexus-Worker-Secret`)

Manual deploy command:

```powershell
supabase functions deploy metadata-proxy lrclib-proxy personal-music-proxy delete-account nexus-worker
```

## 3. Deno & Android Validation (Environment Dependencies)

Deno is not installed in the current Windows environment. Once Deno is installed, type-check Edge Functions with:

```powershell
deno check supabase/functions/personal-music-proxy/index.ts supabase/functions/metadata-proxy/index.ts supabase/functions/lrclib-proxy/index.ts supabase/functions/delete-account/index.ts
```

Android SDK (`ANDROID_HOME` / `ANDROID_SDK_ROOT` / `android/local.properties`) is not configured in the current environment. Once Android Studio / SDK is configured, validate native Media3 playback with:

```powershell
cd C:\Users\avik\velora
npm run android:sync
cd android
.\gradlew.bat testDebugUnitTest assembleDebug
```

## 4. Known Limitations

- **Pre-existing baseline test failure:** `src/phase10Audit.test.tsx` (`filters HomePage sections when selecting DiscoveryFilters pills`) fails on baseline `master` and was left untouched as outside Batch 2 scope.
- **In-memory rate limiting:** `supabase/functions/_shared/rateLimit.ts` uses bounded per-isolate memory; for multi-region hard quotas, back it with Supabase/Redis counters later.
- **Live upstream credentials:** No private API credentials were present in the local environment, so live upstream verification of credentialed providers (`Spotify`, `Last.fm`, `TheAudioDB`, `Discogs`, `Jamendo`, `YouTube`, `Apple Music`) awaits secret configuration.
- **Android 14+ receiver safety:** `VeloraPlaybackManager.java` now uses `ContextCompat.registerReceiver(..., RECEIVER_NOT_EXPORTED)` for `ACTION_AUDIO_BECOMING_NOISY`.
