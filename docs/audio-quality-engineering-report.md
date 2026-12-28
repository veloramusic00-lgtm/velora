# VELORA — Audio Quality Engineering Report

**Branch:** `feat/lossless-audio-engineering` (branched from `master` at `a8fe720`)  
**Scope:** End-to-end lossless audio preservation, source quality selection, strict verification, DSP/Purist transparency, browser & Android diagnostics, and offline download integrity.

---

## 1. Problems Discovered in Code Audit

1. **User quality preference disconnected from playback failover**
   - `AppSettings.playback.defaultQualityPreference` existed and persisted in `settings.repository.ts`, but `PlayerContext.tsx` never passed it into `audioSourceResolver.findAlternativeSources(...)`.
   - `AudioSourceResolver.findAlternativeSources` used its own inline sort rather than reusing `src/music/quality/qualitySelection.ts`.
2. **Missing low-bitrate lossless anomaly detection**
   - `LosslessValidator.ts` caught disguised extensions (`.flac`/`.wav`/`.aiff`/`.alac` with non-lossless headers) and zero-padded 24-bit WAV LSBs, but did not flag implausibly low bitrates (`< 200 kbps`) reported for full-size stereo CD-rate or higher lossless files.
3. **Browser resampling mismatch not explicitly surfaced**
   - `AudioDiagnostics.ts` reported `sampleRateHz` and `outputSampleRateHz` separately but did not emit an explicit transparency note when the browser/OS `AudioContext` resamples the source stream.
4. **Offline download truncation gap**
   - `OfflineManager.downloadAuthorizedTrack` read `Content-Length` for progress calculation but did not reject truncated downloads when `blob.size !== totalBytes` (without `Content-Encoding`).

## 2. Fixes Implemented

- **`src/music/quality/qualitySelection.ts`**
  - Added `mapSettingsQualityPreference()` mapping `AppSettings.playback.defaultQualityPreference` cleanly to `highest-available`, `lossless-preferred`, or `data-saving`.
  - Exported `rankCandidatesForQualityPreference()` as the single source of truth for ranking eligible audio candidates.
  - Verified lossless (`verifiedBySignature === true && isLossless === true`) always outranks unverified claims and lossy sources outside `data-saving`.
- **`src/music/sources/services/AudioSourceResolver.ts`**
  - Updated `findAlternativeSources(track, excludedUrls, signal, qualityPreference = 'highest-available')` to delegate candidate ranking to `rankCandidatesForQualityPreference`.
  - Defaults to `highest-available` so failover never silently downgrades to lossy when an authorized verified lossless source exists.
- **`src/context/PlayerContext.tsx`**
  - Wired `mapSettingsQualityPreference(settings.playback.defaultQualityPreference)` into `audioSourceResolver.findAlternativeSources`.
- **`src/music/quality/LosslessValidator.ts` & `src/music/quality/AudioQualityAnalyzer.ts`**
  - Added implausibly low bitrate detection (`> 0 && < 200 kbps`) for full-size (`>= 64 KiB`) stereo `>= 44.1 kHz` lossless files (`FLAC`, `ALAC`, `WAV`, `AIFF`), setting `suspiciousUpsample = true` with an explicit diagnostic reason.
  - Tiny header-only buffers (`< 64 KiB`) are skipped so size/duration division never generates false positives (verified against `phase04Acquisition.test.tsx`).
- **`src/audio/analysis/AudioDiagnostics.ts`**
  - Preserves honest `isBitPerfect: false` and explicit Purist Mode bypass notes.
  - Emits an explicit resampling diagnostic note whenever `sampleRateHz !== outputSampleRateHz`.
- **`src/music/offline/OfflineManager.ts`**
  - Rejects truncated downloads (`AUDIO_ASSET_CORRUPTED`, `retryable: true`) when `Content-Length` is present, no `Content-Encoding` is applied, and `blob.size !== totalBytes`.
  - Rejects empty (`0 byte`) and HTML error responses before persisting to IndexedDB.

## 3. Platform Capabilities & Honest Limitations

- **Browser Web Audio / HTMLMediaElement:** Mixes at 32-bit float and delegates hardware sample rate control to the OS mixer. True bit-perfect exclusive output is not exposed by browser APIs (`isBitPerfect: false`).
- **Android Media3 (`VeloraAudioDiagnostics.java`):** Already reports output devices, USB DAC presence, supported sample rates/channels/encodings, active output route (API 33+), `MediaCodecList` decoders, and honest flags (`exclusiveOutputSupported: false`, `bitPerfectVerified: false`). Android system mixing, routing, and resampling remain outside application control in standard Media3/`AudioTrack` mode.
- **No impossible guarantees:** A compressed source cannot be turned into genuine lossless audio by upsampling or changing its extension. Codec container headers prove format/container properties, not original studio mastering provenance.

## 4. Verification Tests

- `src/music/quality/qualitySelection.test.ts` (6 tests): settings mapping, verified vs unverified lossless ranking, fallback honesty, data-saving preference.
- `src/music/quality/LosslessValidator.test.ts` (5 tests): genuine FLAC, disguised `.flac`, implausibly low bitrate, unverified signature, zero-padded 24-bit WAV LSBs.
- `src/music/sources/services/AudioSourceResolver.test.ts` (3 tests): track identity matching, verified lossless failover priority, `data-saving` failover ranking.
- `src/music/offline/OfflineManager.test.ts` (2 tests): truncated `Content-Length` rejection, HTML response rejection.
- `src/audio/__tests__/audioDiagnosticsResampling.test.ts` (1 test): honest resampling detection note and `isBitPerfect: false`.

| Check | Result |
| --- | --- |
| `npm run build` | Passed (`BUILD_EXIT=0`, 1.12s) |
| `npm run lint` | Passed (`LINT_EXIT=0`, 0 errors) |
| `npx vitest run` | **43 passed / 43 files, 210 passed / 210 tests, 0 failures** (12.98s) |
| `git diff --check` | Passed (`DIFF_EXIT=0`) |
