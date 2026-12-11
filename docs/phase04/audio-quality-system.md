# Phase 04: Audio Quality Intelligence (`src/music/quality/`)

## Modules
- `Quality.types.ts`: Models `AudioQualityReport` with separate `reportedProperties`, `verifiedProperties`, and `estimatedProperties`, plus `QualityTier` (`hi-res`, `cd-quality`, `lossless`, `lossy`, `unknown`).
- `AudioFormatDetector.ts`: Wraps Phase 02 header parsing (`inspectAudioFile`) and adds big-endian `FORM`/`AIFF`/`AIFC` chunk parsing including IEEE-754 80-bit extended float sample rates.
- `AudioTechnicalMetadata.ts`: Parses embedded ID3v2 (`TIT2`, `TPE1`, `TALB`, `TSRC`, `TSSE`, `TDRC`/`TYER`, `TRCK`), safe Base64 `APIC` cover art data URLs, FLAC `VORBIS_COMMENT` metadata, and MP3 `Xing`/`Info`/`VBRI` header detection for CBR vs VBR telemetry.
- `LosslessValidator.ts`: Cross-checks filename extension against verified magic bytes to reject spoofed containers (e.g., `.flac` text/MP3 payloads) and inspects 24-bit PCM WAV sample buffers for zero-padded low bytes (catching 16-bit -> 24-bit upsampling).
- `QualityClassifier.ts` & `QualityComparison.ts`: Classifies `hi-res` strictly when verified lossless + signature confirmed + non-upsampled + (`sampleRate > 48 kHz` or `bitDepth > 16`), keeping browser Web Audio output transparency intact.
