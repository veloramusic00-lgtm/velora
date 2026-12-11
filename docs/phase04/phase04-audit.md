# VELORA Phase 04 — Repository & Architecture Audit

## 1. Baseline State Verified
- **Git Baseline:** Phase 03 committed on `master` at `b2246cf`; Phase 02 committed at `38950a5`.
- **Reusable Audio Core (`src/audio/`):**
  - `AudioEngine.ts`, `AudioSourceManager.ts`, `AudioProcessingGraph.ts`, `EqualizerProcessor.ts`, `QueueManager.ts`, `AudioCapabilities.ts`, `audioMetadata.ts`.
  - Phase 02 `audioMetadata.ts` inspects `FLAC`, `WAV`, `MP3`, `AAC`, `M4A/ALAC`, `OGG`, `Opus` headers, but lacks `AIFF`, embedded `ID3v2` (`TIT2`, `TPE1`, `TALB`, `TSRC`) / `APIC` artwork parsing, `FLAC` Vorbis Comment / `PICTURE` blocks, quality tier classification (`CD Quality` vs `Hi-Res` vs `Lossy`), and suspicious upsampling heuristics.
- **Reusable Phase 03 Music Intelligence (`src/music/`):**
  - `MusicBrainzProvider`, `ISRCResolver`, `MetadataMerger`, `MetadataResolver`, `CoverArtArchiveProvider`, `ArtworkResolver`, `TrackIdentifier`, `MusicSearchEngine`.
  - `AudioSourceResolver`, `LocalAudioProvider`, `SupabaseAudioProvider`, `InternetArchiveAudioProvider`, `JamendoAudioProvider`.
  - `OfflineManager`, `OfflineDatabase` (IndexedDB `velora_offline_v1`), `OfflineEligibility`.
- **Reusable Supabase Infrastructure (`supabase/migrations/`):**
  - Tables: `artists`, `albums`, `tracks`, `releases`, `release_tracks`, `audio_assets`, `user_library_items`, `metadata_review_queue`, `playlists`, `listening_history`, `user_settings`.
  - Private Audio Bucket: `user-audio` (`public = false`, `50 MB`, owner-only folder RLS).

## 2. Phase 04 Gaps Identified
1. **Unified Acquisition Normalization & License Matrix:** Providers need a richer normalized `AcquisitionItem` model distinguishing stream/preview vs download/offline eligibility, multiple selectable quality versions (`24-bit/96kHz FLAC`, `16-bit/44.1kHz FLAC`, `320kbps MP3`), and Priority 0–2 provider adapters (`Bandcamp`, `Audius`, `Qobuz`, `SoundCloud`).
2. **Deep Quality Intelligence (`src/music/quality/`):** Need `AudioQualityAnalyzer` (AIFF, ID3v2/FLAC tags, embedded artwork, lossless validation, CD/Hi-Res classification, upsampling suspicion check, source vs output separation).
3. **Production Download Engine (`src/music/downloads/`):** Need concurrent scheduler, HTTP `Range` resumable partial downloads (`If-Range` / `Content-Range` server validation), pause/resume/cancel/retry backoff, speed/ETA telemetry, persistent IndexedDB partial/task store, crash recovery markers, and post-download integrity verification.
4. **Intelligent Duplicate Engine:** Need multi-key duplicate grouping distinguishing identical `SHA-256` files from distinct masters, alternate bit depths/codecs, and live/remastered editions.
5. **Supabase Phase 04 Acquisition Schema:** Need `acquisition_sources`, `acquisition_items`, `download_tasks`, `download_history`, `download_assets`, `quality_reports`, and `storage_usage` with owner-scoped RLS.
6. **UI Integration:** Need Discovery/Acquisition Hub, Quality Comparison selector, active Download Manager (queue/active/paused/history tabs), and Storage Dashboard while preserving all approved VELORA themes and layout patterns.
