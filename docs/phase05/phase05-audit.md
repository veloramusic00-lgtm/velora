# VELORA Phase 05 — Complete Audio System Audit (`Stage 1`)

**Milestone Baseline:** Phase 02 (`38950a5`), Phase 03 (`b2246cf`), Phase 04 (`575113f`)  
**Scope:** Complete inspection of `src/audio/`, `src/context/`, `src/components/audio/`, `src/components/player/`, `src/pages/audio/`, `src/data/devices.ts`, and Phase 02–04 docs.

## 1. Existing Audio Architecture Inventory

### Reusable Core Infrastructure
- `src/audio/core/AudioEngine.ts`: Dual-deck (`A` / `B`) coordinator managing `HTMLAudioElement` playback, queue transitions, `play()`/`pause()`/`seek()`/`stop()`, `setVolume()`, `setMuted()`, `setPlaybackRate()`, `setOutputDevice()`, and playback state subscription (`PlaybackEngineState`).
- `src/audio/processing/AudioProcessingGraph.ts`: Manages singleton `AudioContext`, deck `GainNode`s, `EqualizerProcessor`, fixed `-1.5 dBFS` `DynamicsCompressorNode`, `masterGain`, and small `AnalyserNode` (`fftSize = 64`).
- `src/audio/processing/EqualizerProcessor.ts`: 10-band `BiquadFilterNode` chain (`31 Hz .. 16 kHz`) with smooth dry/wet gain cross-routing (`bypassGain` vs `wetGain`).
- `src/audio/sources/AudioSourceManager.ts` & `src/music/sources/services/AudioSourceResolver.ts`: Local `File` registration, `Blob` object URL lifecycle management, signed URL expiration handling, and multi-provider resolution.
- `src/audio/capabilities/`: `AudioCapabilities.ts`, `CodecSupport.ts`, and `OutputCapabilities.ts` handling `canPlayType`, `mediaDevices.enumerateDevices()`, and `setSinkId()` capability reporting.
- `src/music/quality/`: `AudioQualityAnalyzer.ts`, `AudioFormatDetector.ts`, `AudioTechnicalMetadata.ts`, `LosslessValidator.ts`, `QualityClassifier.ts` (Phase 04).

### Existing UI Surface
- `src/pages/audio/AudioCentrePage.tsx`: Tabbed control center (`eq`, `presets`, `devices`, `dac`, `test`, `settings`).
- `src/components/audio/EqualizerPanel.tsx`, `OutputDevicesPanel.tsx`, `DacInfoPanel.tsx`, `ListeningTestPanel.tsx`.
- `src/components/player/`: `NowPlayingOverlay.tsx`, `DesktopBottomPlayer.tsx`, `MobileMiniPlayer.tsx`, `WaveformProgress.tsx`, `TechnicalAudioModal.tsx`, `PlaybackControls.tsx`, `PlaybackOrbit.tsx`.

## 2. Gaps & Technical Limitations Identified for Phase 05
1. **Default DSP / Crossfade Violations vs Phase 05 Spec:**
   - `PlayerContext.tsx` initialized `DEFAULT_EQ.enabled = true`, and `AudioProcessingGraph` routed audio permanently through `safetyLimiter` (`DynamicsCompressorNode`) even when EQ was disabled. Phase 05 requires DSP/EQ and crossfade (`AppStateContext.tsx` currently `crossfadeSec = 3`) to be disabled by default, with true bypass preserving unprocessed PCM when all DSP stages are off.
2. **No Preamp, Parametric EQ, Clipping Monitor, or Toggleable Limiter:**
   - Lacks `-12 dB .. +12 dB` preamp attenuation/headroom node, peak/clipping detector, toggleable limiter, and arbitrary parametric filter bands (`peaking`, `lowshelf`, `highshelf`, `lowpass`, `highpass`, `notch`, `bandpass`) with Q validation & analytical response computation.
3. **Missing EQ Presets & Preset Management:**
   - `EQUALIZER_PRESETS` lacks `Pop`, `Hip Hop`, `Hindi Vocal`, `Jazz`; UI lacks rename, delete, reset-to-flat comparison, and side-by-side preset diffing.
4. **No ReplayGain / Loudness Normalization Engine:**
   - `settings.playback.volumeNormalisation` exists as an unused boolean flag in `AppStateContext` with no ID3v2/Vorbis ReplayGain parser, no `off | track | album` normalization modes, and no double-application guard.
5. **Linear Crossfade Instead of Equal-Power & Basic Gapless Handling:**
   - `AudioEngine.ts` uses `linearRampToValueAtTime`, causing a `-3 dB` to `-6 dB` mid-transition energy dip rather than an equal-power (`cos`/`sin`) curve, and omits standby `0.5x` speed option and A-B loop repeat.
6. **Minimal Visualization (`fftSize = 64`) & Static Track Waveforms:**
   - `AudioProcessingGraph.getEnergyLevel()` exposes only a scalar average. Lacks multi-mode real-time spectrum visualization (`bars`, `smooth`, `mirrored`, `circular`, `minimal` with peak hold, sensitivity, smoothing) and decoded progressive waveform analysis/caching for imported local/offline files.
7. **No Backend Interface Abstraction / Native Capability Contract:**
   - `AudioEngine` directly owns `AudioProcessingGraph` without an explicit `AudioBackend` contract distinguishing Browser Standard, Browser Enhanced DSP, and optional unattached Native Desktop backends.

## 3. Reusable Modules & Preservation Strategy
- Preserve external method signatures on `AudioEngine`, `PlayerContext`, `EqualizerPanel`, `NowPlayingOverlay`, `TechnicalAudioModal`, and all Phase 01–04 Supabase/Acquisition/Playlist modules.
- Preserve `velora-crimson`, `ember-glass`, and ColorOS 7 cursor/touch pill glow (`App.tsx`, global CSS tokens).
- Extend `src/audio/` cleanly with dedicated subdirectories (`dsp/`, `equalizer/`, `visualization/`, `playback/`, `analysis/`, `backends/`, `types/`) wired through `AudioEngine` and `PlayerContext`.
