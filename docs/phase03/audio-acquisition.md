# VELORA Phase 03 — Audio Acquisition & Source Resolution

## Source Providers (`src/music/sources/`)
All audio acquisition runs cleanly through `AudioProvider` adapters coordinated by `AudioSourceResolver.ts`:
1. **`offline-store` (`OfflineManager`):** Serves verified IndexedDB offline blobs first (`blob:` Object URL).
2. **`LocalAudioProvider`:** Resolves local `File` / Object URL sessions registered via `/local-music`.
3. **`SupabaseAudioProvider`:** Signs short-TTL (`1800s`) URLs from the private `user-audio` Storage bucket for user-owned uploaded audio, refreshing expired URLs automatically via `refreshAuthorization()`.
4. **`InternetArchiveAudioProvider`:** Keyless REST search (`archive.org/advancedsearch.php` + `/metadata/{id}`) filtered strictly to permissive `Public Domain` / `Creative Commons` `licenseurl` recordings (`downloadEligible: true`, preferring `FLAC` > `OGG` > `MP3`).
5. **`JamendoAudioProvider`:** Creative Commons REST v3 adapter (`api.jamendo.com/v3.0/tracks/`) gated explicitly on configured `VITE_JAMENDO_CLIENT_ID` (non-commercial tier; throws typed `AUDIO_SOURCE_UNAUTHORIZED` cleanly when unconfigured).

## Non-Blocking & Explicit Unavailable Behavior
Seeded metadata-only catalogue records without local, cloud, or openly licensed audio assets resolve cleanly to `AUDIO_SOURCE_UNAVAILABLE` (`No Audio` indicator) instead of playing placeholder audio tones.
