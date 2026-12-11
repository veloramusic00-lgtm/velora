# VELORA Phase 04 — Architecture Blueprint

## Layered Design Extending Phases 01–03
1. **Quality Intelligence Layer (`src/music/quality/`):**
   - `AudioFormatDetector.ts`: Binary magic byte identification (`FLAC`, `WAV`, `AIFF`, `ALAC`, `MP3`, `AAC`, `M4A`, `OGG`, `Opus`).
   - `AudioTechnicalMetadata.ts`: Extracts container technical fields + embedded ID3v2 (`TIT2`, `TPE1`, `TALB`, `TSRC`, `APIC` picture!) / FLAC Vorbis Comment & `PICTURE` metadata.
   - `LosslessValidator.ts` & `QualityClassifier.ts`: Validates genuine lossless codecs, classifies `hi-res`, `cd-quality`, `lossless`, `lossy`, `unknown`, detects suspicious zero-padded 24-bit/high-rate upsampling indicators, and separates `source` vs `output` properties cleanly.
   - `QualityComparison.ts` & `AudioQualityAnalyzer.ts`: Unified facade comparing multiple available download versions without claiming fabricated quality.
2. **Duplicate Prevention Engine (`src/music/duplicates/`):**
   - `DuplicateDetector.ts`: Evaluates `SHA-256`, `ISRC`, `MusicBrainz recording ID`, `duration`, `editionTag`, and normalized `artist + title` to classify `identical_file`, `different_encoding`, `different_master`, `different_edition`, or `unique`.
3. **Concurrent Download Engine (`src/music/downloads/`):**
   - `Download.types.ts`, `DownloadRetryPolicy.ts`, `DownloadValidator.ts`, `DownloadProgress.ts`, `DownloadPersistence.ts`, `DownloadRecovery.ts`, `DownloadWorker.ts`, `DownloadQueue.ts`, `DownloadScheduler.ts`, `DownloadTask.ts`, `DownloadManager.ts`.
   - IndexedDB store (`velora_downloads_v2`) persists task metadata AND partial chunks separately from the verified `velora_offline_v1` library so incomplete/corrupted downloads never pollute verified offline playback!
4. **Expanded Provider Architecture (`src/music/sources/`):**
   - Preserves `LocalAudioProvider`, `SupabaseAudioProvider`, `InternetArchiveAudioProvider`, `JamendoAudioProvider`; adds `AudiusAudioProvider`, `BandcampProvider`, `QobuzProvider`, `SoundCloudProvider`, and `AcquisitionManager` producing multi-version `NormalizedAcquisitionItem` records.
5. **Local Importer & Supabase Vault Upgrades:**
   - Dedicated multi-file + directory importer (`webkitdirectory` / `showDirectoryPicker` feature detection), embedded artwork extraction, duplicate inspection, and Supabase `user-audio` upload progress + deletion consistency.
