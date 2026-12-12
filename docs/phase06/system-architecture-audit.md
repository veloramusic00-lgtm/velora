# VELORA System Architecture Audit

## Layered Architecture Verification
VELORA separates concerns cleanly across four layers without circular imports:
1. **Presentation Layer (`src/pages/`, `src/components/`, `src/styles/`)**: Preserves Velora Crimson (`#10080B` / `#E6645A`), Ember Glass, ColorOS 7 cursor/touch pill radial glows (`--gx`/`--gy`), and responsive desktop/tablet/mobile shells.
2. **State & Context Layer (`src/context/`)**:
   - `AuthContext.tsx`: Supabase session lifecycle, PKCE OAuth, catalog hydration fallback.
   - `AppStateContext.tsx`: Theme, settings (`crossfadeSec: 0`, `gaplessPlayback: true`), profile, debounced cloud preferences sync.
   - `PlayerContext.tsx`: Centralized playback transport, queue, playlist/library/history cloud sync, Phase 04 `DownloadManager` / `LocalImporterService`, and Phase 05 DSP/Visualization/A–B Repeat state.
3. **Domain Engines (`src/audio/`, `src/music/`)**:
   - `src/audio/`: Standalone Web Audio DSP graph (`AudioProcessingGraph`, `EqualizerProcessor`, `ParametricEqProcessor`, `PreampProcessor`, `ReplayGainProcessor`), dual-deck transition engine (`AudioEngine`), spectrum/waveform visualizers, backend probe (`AudioBackend`).
   - `src/music/`: MusicBrainz/CoverArt/ISRC intelligence, normalized `AcquisitionManager`, IndexedDB resumable `DownloadManager` + `DownloadValidator`, `AudioQualityAnalyzer`, `DuplicateDetector`, and `OfflineManager`.
4. **Persistence & Infrastructure (`src/repositories/`, `src/lib/supabase/`, `supabase/`)**:
   - PostgreSQL 26-table normalized schema with RLS, 4 Storage buckets (`avatars`, `playlist-artwork`, `user-assets`, `user-audio`), and Deno Edge Functions (`delete-account`, `metadata-proxy`).
