# VELORA Phase 03 — Repository Inspection & Baseline Audit

## 1. Repository State Verified
- **Milestone Baseline:** Phase 02 committed cleanly on `master` at `38950a5` (`feat: Phase 02 professional audio engine, capabilities, and documentation`).
- **Tooling & Dependencies (`package.json`):** React `19.3.1`, TypeScript `~7.0.2`, Vite `^8.4.0`, `@supabase/supabase-js` `^2.120.0`, `react-router-dom` `^7.18.7`, `lucide-react` `^1.90.0`, Vitest `^5.1.2`, Oxlint `^1.94.0`.
- **Supabase Project:** `zbeegacjlvuqgrttutol` (`VELORA`, PostgreSQL `17.12.0.002`, `ap-southeast-1`, `ACTIVE_HEALTHY`).

## 2. Existing Infrastructure Inventory
- **Phase 02 Audio Core (`src/audio/`):**
  - `AudioEngine.ts`: Dual-deck (`A`/`B`) playback, preloading, crossfade ramps, playback speed (`0.5x`–`2x`), seeking, volume/mute, EQ, `setSinkId()` output device selection, state subscription.
  - `AudioSourceManager.ts`: Local `File`/`blob:` Object URL lifecycle, URL scheme sanitization, Supabase signed URL expiry checks (`EXPIRED_SIGNED_URL`), explicit `UNAVAILABLE_SOURCE` handling.
  - `audioMetadata.ts`, `CodecSupport.ts`, `OutputCapabilities.ts`, `AudioCapabilities.ts`: Binary container header inspection (`FLAC`, `WAV`, `ALAC`, `MP3`, `AAC`, `M4A`, `OGG`, `Opus`) and live browser codec/sink capability detection.
  - `EqualizerProcessor.ts` & `AudioProcessingGraph.ts`: 10-band EQ (`31 Hz`–`16 kHz`) with dry/wet true bypass, `-1.5 dBFS` safety limiter, and analyser.
  - `QueueManager.ts` & `QueuePersistence.ts`: Sequential queue, non-repeating Fisher-Yates shuffle, repeat modes, session back-history, and sanitized cloud persistence.
- **Phase 01 Supabase Schema (`supabase/migrations/202612110001`–`0005`):**
  - Existing tables: `genres`, `profiles`, `artists`, `albums`, `album_artists`, `tracks`, `track_artists`, `track_editions`, `playlists`, `playlist_tracks`, `liked_tracks`, `user_devices`, `listening_history`, `user_settings`.
  - Existing storage buckets: `avatars` (public, 2 MB), `playlist-artwork` (public, 5 MB), `user-assets` (private, 10 MB).
  - Existing Edge Function: `supabase/functions/delete-account/index.ts`.
- **Existing UI Routes (`src/App.tsx`):**
  - `SearchPage`, `ArtistDetailPage`, `AlbumDetailPage`, `TrackDetailPage`, `LibraryPage`, `DownloadsPage`, `LocalMusicPage`, `HistoryPage`, `AudioCentrePage`, `PlayerContext`, `AppStateContext`.

## 3. Gaps Identified for Phase 03
1. **External Metadata Intelligence:** No `src/music/metadata/` providers (MusicBrainz API v2, rate-limited scheduler, normalization across Hindi/Devanagari & English text, ISRC validation/resolution, confidence scoring, provenance tracking).
2. **Album Artwork System:** No Cover Art Archive integration (`/release/{mbid}`, `/release-group/{mbid}`), dimension-aware thumbnail selection (`250`/`500`/`1200`), or artwork cache with fallback/provenance.
3. **Music Identification:** No ISRC workflow for local files or metadata match review workflow; no AcoustID adapter + explicit consent guard.
4. **Structured Catalogue & Asset Separation:** `tracks` table lacks explicit normalized recording MBID/provenance/confidence columns, `releases` / `release_tracks` pressing granularity, normalized `audio_assets` separation, or private `user-audio` storage bucket for user-owned uploads.
5. **Intelligent Ranked Search:** Current `SearchPage.tsx` uses flat `.includes(q)` substring filtering without Unicode normalization, transliteration, token ranking, typo tolerance, or cancellation.
6. **External & Cloud Audio Acquisition:** Seeded catalogue tracks have no audio assets; no Internet Archive / Audius / Jamendo adapters or user-owned Supabase audio upload/streaming repository exist yet.
7. **Offline Library Storage:** `DownloadsPage.tsx` only displays a static demo queue (`startDemoDownload`) rather than a real IndexedDB / Cache Storage offline library gated on explicit ownership/licensing eligibility, SHA-256 checksums, and browser quota handling.

## 4. Implementation Strategy
1. Keep Phase 02 `AudioEngine` untouched at its API boundary and extend `AudioSourceManager` via pluggable `src/music/sources/` providers.
2. Add `src/music/metadata/`, `src/music/artwork/`, `src/music/identification/`, `src/music/search/`, `src/music/sources/`, and `src/music/offline/` cleanly without creating duplicate types or altering approved VELORA visual themes.
3. Apply non-destructive PostgreSQL migrations (`202612120001`+) adding MusicBrainz provenance, releases/assets tables, private `user-audio` bucket policies, and strict RLS.
4. Keep metadata/artwork fetching asynchronous and off the playback critical path.
