# VELORA — LocalStorage to Supabase Data Migration

## Strategy (`src/services/migration.service.ts`)
Existing unauthenticated or pre-Phase-1 browser data stored under `velora_*_v1` keys is preserved cleanly without destructive deletion:

1. **Idempotent Completion Marker:** Tracked per user in `velora_supabase_migration_v1_<userId>`.
2. **Migrated Collections (Authenticated First Run):**
   - **Profile:** Non-default `displayName`, `favouriteGenres`, and `onboardingCompleted` from `velora_profile_v1` / `velora_onboarding_done_v1`.
   - **Playlists:** Custom playlists (`category === 'User'`) from `velora_playlists_v1` mapped to catalog track UUIDs and inserted with `source_local_id = playlist.id` under a unique constraint `(user_id, source_local_id)` so retries never duplicate playlists.
   - **Liked Tracks:** Non-seed / user-selected track IDs mapped to catalog UUIDs via idempotent `ON CONFLICT (user_id, track_id) DO NOTHING`.
   - **Listening History:** Non-seed genuine playback entries from `velora_history_v1`.
   - **Settings & Equalizer:** `velora_theme_v1`, `velora_settings_v1`, and `velora_eq_v1` synced into `user_settings`.
3. **Failure Recovery:** If any network/database step fails, the marker records `status: 'failed'`, legacy `localStorage` keys remain intact, and the migration can safely re-run on next session without creating duplicates.
4. **Local-Only Keys:** Playback position, volume, queue order, local file object URLs, demo download queue, and demo output devices remain local to the device.
