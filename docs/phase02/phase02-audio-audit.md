# VELORA — Phase 02 Audio Engine Audit

**Project Root:** `C:\Users\avik\.gemini\antigravity\scratch\velora`  
**Audit Date:** 2026-12-11  
**Baseline Phase:** Phase 01 completed (`zbeegacjlvuqgrttutol` Supabase backend active)

---

## 1. Current Implementation Inventory

### 1.1 `src/utils/audioEngine.ts` (`VeloraAudioEngine`)
- Instantiates a single `AudioContext`, one `HTMLAudioElement`, one `MediaElementAudioSourceNode`, a 10-band `BiquadFilterNode` chain (`31 Hz`–`16 kHz`), one `masterGain` (`GainNode`), and one `AnalyserNode`.
- `startLocalAudio()` attaches a single `HTMLAudioElement` via `createMediaElementSource()` and plays local `blob:` URLs through the EQ filter chain.
- `startDemoSynth()` builds temporary sine/triangle `OscillatorNode` chords routed through a lowpass filter whenever a non-local catalogue track is played.
- Exposes `getAudioElement()`, `startLocalAudio()`, `startDemoSynth()`, `pause()`, `seekLocal()`, `setVolume()`, `applyEqualizer()`, and `getEnergyLevel()`.

### 1.2 `src/context/PlayerContext.tsx`
- Holds playback state (`currentTrackId`, `hasActiveSession`, `isPlaying`, `positionSec`, `durationSec`, `volume`, `muted`, `shuffle`, `repeat`, `playbackRate` missing), queue state (`upNextIds`), local tracks (`localTracks`), equalizer state (`eqState`), downloads (`downloads`), and Phase 01 Supabase sync (`playlists`, `likedTrackIds`, `history`, `eqState`).
- Polls playback position on a `250ms` `setInterval`:
  - For `local-file`, reads `audioEngine.getAudioElement().currentTime`.
  - For catalogue tracks, increments a fake wall-clock `positionSec` by `0.25s` and plays oscillator chords if `demoAudioSynthEnabled` is true.
- Persists `currentTrackId`, `positionSec`, `volume`, `upNextIds` purely to `localStorage` without syncing queue/volume/shuffle/repeat preferences cleanly to `user_settings`.

### 1.3 Existing Source & Format Handling (`src/utils/format.ts`, `LocalMusicPage.tsx`)
- `inferAudioCodecFromFile(file)` determines codec solely from file extension and browser-reported `file.type` MIME string.
- Never inspects binary file signatures (`fLaC`, `RIFF`/`WAVE`, `ID3` / MPEG frame headers, `OggS` / `OpusHead`, `ftyp` / `alac` / `mp4a`).
- Cannot handle remote signed URLs, HTTP range support checks, URL expiration recovery, or unavailable track states without triggering fake oscillator tones.

### 1.4 Equalizer, Output Devices & Player UI
- **Equalizer (`EqualizerPanel.tsx`):** `10` fixed bands (`31 Hz`–`16 kHz`) wired cleanly to `PlayerContext`. Note: Web Audio `applyEqualizer` currently sets gain to `0 dB` across 10 filters rather than truly bypassing the filter nodes cleanly, and lacks a soft safety limiter (`DynamicsCompressorNode`) against clipping on boosted gain curves.
- **Output Devices (`OutputDevicesPanel.tsx`, `DacInfoPanel.tsx`):** Strictly static `DEMONSTRATION_OUTPUT_DEVICES`; never queries `navigator.mediaDevices.enumerateDevices()`, never detects `HTMLMediaElement.prototype.setSinkId` capability, and never binds an actual browser audio output device.
- **Player Bars & Controls (`DesktopBottomPlayer.tsx`, `MobileMiniPlayer.tsx`, `NowPlayingOverlay.tsx`, `PlaybackControls.tsx`, `QueuePanel.tsx`, `TechnicalAudioModal.tsx`, `TrackDetailPage.tsx`):** Approved VELORA UI layout is complete and clean, communicating exclusively via `usePlayer()`.

---

## 2. Identified Problems

1. **Synthesized Demo Audio Replacing Real Playback:** Clicking any seeded catalogue track plays oscillator tones and advances a synthetic progress timer instead of reporting an honest unavailable/no-source state.
2. **Monolithic Single-Deck Engine:** `audioEngine.ts` only holds one `HTMLAudioElement`, preventing preloading of the upcoming track, gapless mitigation, or smooth dual-deck crossfading.
3. **No Container/Binary Header Inspection:** Bit depth, sample rate, channel count, and real bitrate of local FLAC/WAV/MP3/OGG/Opus/M4A/ALAC files are always `"Unknown"` even when encoded inside the file header.
4. **No Playback Error / Buffering / Stalled Lifecycle:** Decode errors (`MediaError`), autoplay blocks (`NotAllowedError`), network stalls (`waiting`/`stalled`), missing local files, expired Supabase signed URLs, and unseekable remote streams are swallowed silently (`.catch(() => {})`) without updating playback state or notifying the user cleanly.
5. **Untracked Object URL Lifecycle & Missing Destruction API:** Blob URLs aren't managed centrally, previous-track back navigation uses catalog index rather than played-track session history, and there is no `destroy()`, `setPlaybackRate()`, `setMuted()`, `getPlaybackState()`, or `getCapabilities()` engine API.
6. **Shuffle Immediate Repeat Risk & Unsynced Playback Preferences:** Random `Math.floor(Math.random() * len)` selection can repeat recently played queue items; shuffle/repeat/volume/queue are omitted from Supabase `user_settings` sync; `listening_history` logs a row immediately at `0s` on click instead of genuine playback/listen duration.
7. **No Real Output Enumeration (`setSinkId`):** Hardware output switching in supported desktop Chromium browsers is completely unwired.

---

## 3. Existing Reusable Assets & Interfaces
- `src/types/velora.ts` (`Track`, `AudioMetadata`, `EqualizerState`, `Playlist`, `RepeatMode`)
- `src/components/player/*` (`DesktopBottomPlayer`, `MobileMiniPlayer`, `NowPlayingOverlay`, `PlaybackControls`, `PlaybackOrbit`, `WaveformProgress`, `CircularArtwork`, `QueuePanel`, `LyricsPanel`, `TechnicalAudioModal`)
- `src/components/audio/*` (`EqualizerPanel`, `OutputDevicesPanel`, `DacInfoPanel`, `ListeningTestPanel`)
- `src/repositories/settings.repository.ts`, `src/repositories/history.repository.ts`, `src/repositories/storage.repository.ts`
- PostgreSQL tables (`user_settings.playback_preferences`, `user_settings.audio_preferences`, `listening_history`, `track_editions`)

---

## 4. Proposed Architecture Summary
Build a dedicated, UI-independent `src/audio/` subsystem cleanly integrated with `PlayerContext.tsx`:
- `src/audio/types/` — Typed source descriptors (`local-file`, `blob`, `remote-url`, `supabase-storage`, `unavailable`), engine state machine (`idle`, `loading`, `buffering`, `ready`, `playing`, `paused`, `ended`, `error`, `unavailable`), structured `AudioPlaybackError`, and capability descriptors.
- `src/audio/capabilities/` — Dynamic `CodecSupport` (`canPlayType` probing for FLAC, WAV, ALAC, MP3, AAC, M4A, OGG, Opus), `OutputCapabilities` (`enumerateDevices`, `setSinkId` detection, `AudioContext.sampleRate` honest output reporting), and `AudioCapabilities` aggregator.
- `src/audio/utils/` — Pure-TypeScript binary container metadata inspector (`audioMetadata.ts`: FLAC `STREAMINFO`, RIFF/WAV `fmt `, ID3v2/MPEG frames, Ogg/Opus/Vorbis, ISO BMFF `ftyp`/`moov`/`alac`/`mp4a`) and error normalizer (`audioErrors.ts`).
- `src/audio/sources/` — Pluggable `AudioSourceManager` and typed source adapters (`LocalFileSource`, `BlobSource`, `RemoteAudioSource`, `SupabaseStorageSource`) handling URL scheme validation, blob revocation, signed-URL expiry validation, and HTTP range capability probing.
- `src/audio/processing/` — `AudioProcessingGraph` managing dual media decks (`deckA`, `deckB`) -> `GainNode` deck faders -> true-bypassable `EqualizerProcessor` (`BiquadFilterNode` 10-band EQ) -> anti-clipping `DynamicsCompressorNode` limiter -> `VolumeProcessor` -> `AnalyserNode` -> `destination` (plus HTMLAudioElement `setSinkId` routing).
- `src/audio/queue/` — Pure `QueueManager` (play next, add, remove, reorder, history back-stack, repeat one/all/off, non-repeating Fisher-Yates shuffle) + `QueuePersistence` (safe local/user preference serialization without saving dead `blob:` URLs).
- `src/audio/core/` — Singleton `AudioEngine` implementing the full public API (`loadTrack`, `play`, `pause`, `togglePlayback`, `seek`, `setVolume`, `setMuted`, `setPlaybackRate`, `nextTrack`, `previousTrack`, `stop`, `getCurrentTime`, `getDuration`, `getPlaybackState`, `getCapabilities`, `destroy`) consumed cleanly by `PlayerContext`.

---

## 5. Dependencies Evaluation
- **No external runtime decoding packages required initially:** Native `<audio>` + `AudioContext` in Chromium/Edge/Firefox/Safari decode FLAC, WAV, MP3, AAC, M4A, OGG, and Opus cleanly with streaming and HTTP Range seeking support. Adding multi-megabyte WASM decoders without user demand would degrade initial load performance (`779 kB` bundle). Container header parsing is cleanly handled in ~250 lines of dependency-free TypeScript (`DataView`).
- Where a browser lacks native codec support (e.g., ALAC on platforms without Apple/FFmpeg decoder support), `CodecSupport` detects it honestly via `canPlayType()` and reports an explicit unsupported-codec error rather than guessing or degrading lossless streams silently.

---

## 6. Technical Limitations (Browser & OS)
- Web browsers execute `AudioContext` mixing in 32-bit float at the OS/hardware mixer's configured sample rate (`AudioContext.sampleRate`, typically `44.1 kHz` or `48 kHz`); bit-perfect output, ASIO, and WASAPI Exclusive mode are **not possible** in standard browsers.
- `HTMLMediaElement.setSinkId()` is supported in secure contexts (`https://` or `localhost`) on desktop Chromium browsers when microphone/media-device permissions allow enumeration; iOS Safari and Firefox restrict or omit `setSinkId()`.
- `MediaElementAudioSourceNode` output device routing requires routing `HTMLAudioElement` or `AudioContext.setSinkId()` (AudioContextSinkId in Chromium 110+); where an environment lacks `AudioContext.setSinkId`, direct element routing is used or limitation is disclosed transparently.
- Cross-origin remote tracks routed into Web Audio require `CORS` (`crossOrigin = 'anonymous'`); if CORS headers are absent, analyser energy metering degrades safely without failing `<audio>` playback when possible, or reports cleanly.
- Sample-accurate gapless playback across compressed containers (`MP3`/`AAC`) cannot be guaranteed via `<audio>` in all browsers because HTMLMediaElement decodes compressed frames asynchronously; preloading a standby deck minimizes audible gaps cleanly.

---

## 7. Implementation Sequence
1. Complete Stage 2 Architecture Specification (`docs/phase02/audio-architecture.md`) and Git commit Phase 01 baseline.
2. Build `src/audio/` modular core (`types`, `utils`, `capabilities`, `sources`, `processing`, `queue`, `core/AudioEngine`).
3. Refactor `src/utils/audioEngine.ts` to re-export/delegate to `AudioEngine` so no duplicate engine logic exists.
4. Integrate `PlayerContext.tsx` cleanly with `AudioEngine`, `QueueManager`, playback persistence (`user_settings`), and accurate `listening_history` thresholds.
5. Upgrade `DesktopBottomPlayer`, `MobileMiniPlayer`, `NowPlayingOverlay`, `TrackRow`, `TechnicalAudioModal`, `EqualizerPanel`, `OutputDevicesPanel`, and `DacInfoPanel` with buffering/loading/unavailable states, playback speed selector, real source vs output metadata separation, and `setSinkId()` output device selection—without altering the approved visual identity.
6. Run comprehensive unit tests (real WAV/FLAC/MP3/OGG fixtures), Supabase persistence tests, live browser playback & responsive tests, TypeScript, Oxlint, and Vite production build, then author remaining `docs/phase02/` deliverables.
