# VELORA — Phase 02 Audio Engine Architecture

## 1. Module Layout (`src/audio/`)

```text
src/audio/
  core/
    AudioEngine.ts          # Singleton controller implementing public playback API & dual-deck transitions
  sources/
    AudioSourceManager.ts   # Resolves & validates local File/Blob, remote HTTP(S), Supabase Storage, or unavailable states
  processing/
    AudioProcessingGraph.ts # Single AudioContext manager: Deck gains -> EQ bypass/filter chain -> safety limiter -> master volume -> analyser
    EqualizerProcessor.ts   # 10-band Web Audio BiquadFilterNode processor with true bypass & clipping headroom
  queue/
    QueueManager.ts         # Stateful queue manager: upcoming queue, session history stack, repeat modes, Fisher-Yates shuffle
    QueuePersistence.ts     # Safe serialization excluding ephemeral blob: URLs
  capabilities/
    AudioCapabilities.ts    # Aggregates codec probing + browser output capabilities
    CodecSupport.ts         # Runtime canPlayType() & Web Audio decode checks for FLAC, WAV, ALAC, MP3, AAC, M4A, OGG, Opus
    OutputCapabilities.ts   # Enumerates audiooutput devices & checks setSinkId() support transparently
  types/
    audio.types.ts          # PlaybackStatus, AudioSourceDescriptor, TrackAudioProperties, AudioCapabilities, AudioPlaybackError
  utils/
    audioMetadata.ts        # Binary container header parser (FLAC STREAMINFO, RIFF WAVE fmt, MP3 ID3/MPEG, Ogg/Opus, MP4/ALAC)
    audioErrors.ts          # Safe typed error mapper for decode, network, expired URL, autoplay, and security failures
```

---

## 2. Core Interfaces & Contracts

### 2.1 Track Source Resolution
Every track resolves to one of five explicit adapters before loading:
1. `local-file` (`File` reference + managed `blob:` object URL).
2. `blob` (existing valid session `blob:` URL owned by `AudioSourceManager`).
3. `remote-url` (validated `https:` / `http:` audio URL; checks seeking/range capability once headers arrive; rejects unsafe `javascript:`, `data:`, `file:` schemes).
4. `supabase-storage` (signed Storage URL with explicit `expiresAtMs` tracking so expired URLs fail explicitly with `EXPIRED_SIGNED_URL` and trigger refresh hooks).
5. `unavailable` (catalogue demonstration records without a real playable audio asset — cleanly surfaces `UNAVAILABLE_SOURCE` without synthesizing fake song audio).

### 2.2 Public `AudioEngine` API
All React contexts (`PlayerContext`) and UI components interact exclusively through the typed facade on `AudioEngine`:
- `loadTrack(track, options?)`
- `play()`
- `pause()`
- `togglePlayback()`
- `seek(seconds)`
- `setVolume(volume)`
- `setMuted(muted)`
- `setPlaybackRate(rate)`
- `nextTrack()` (via controller callback / queue delegation)
- `previousTrack()`
- `stop()`
- `getCurrentTime()`
- `getDuration()`
- `getPlaybackState()`
- `getCapabilities()`
- `setOutputDevice(deviceId)` (`setSinkId`)
- `preloadTrack(track)` (standby deck preloading for low-gap transitions)
- `configureTransitions({ crossfadeSec, gapless })`
- `applyEqualizer(enabled, gains)`
- `subscribe(listener)`
- `destroy()`

UI components NEVER access internal `HTMLAudioElement`, `AudioContext`, `BiquadFilterNode`, or deck gain nodes directly.

---

## 2.3 Purist Mode
`DspRuntimeConfig.puristMode` is persisted locally and in the existing user-settings JSONB preferences, and bypasses VELORA's graphic/parametric EQ, ReplayGain, preamp, limiter, and crossfade processing. It does not control the browser or Android system mixer, hardware output format, or sample-rate conversion. Therefore it is not a bit-perfect guarantee; the diagnostics screen states this limitation explicitly.

---

## 3. Dual-Deck Processing & Signal Flow

```text
[Deck A <audio>] --MediaElementAudioSourceNode--> [Deck A Gain] --+
                                                                   +--> [EQ Input]
[Deck B <audio>] --MediaElementAudioSourceNode--> [Deck B Gain] --+        |
                                                                           +-- if eq.enabled --> [10-Band BiquadFilter Chain] --+
                                                                           +-- if !eq.enabled (true bypass) --------------------+
                                                                                                                                v
                                                      [Destination] <-- [AnalyserNode] <-- [Master Gain (Volume/Mute)] <-- [Safety Limiter]
```

- When `eq.enabled === false`, nodes dynamically bypass the EQ filter chain directly from `EQ Input` -> `Safety Limiter` so unprocessed playback does zero extra filter computation.
- A gentle `DynamicsCompressorNode` limiter (`threshold: -1.5 dBFS`, `ratio: 12`, `attack: 0.003s`) prevents harsh digital clipping when users boost multiple EQ bands to `+12 dB`.
- Equal-power crossfade ramps active deck gain down via cosine/exponential curve while bringing standby deck up when crossfade (`> 0s`) is active.
- `AudioContext` is initialized lazily on user gesture / playback start, resumed automatically when `state === 'suspended'`, and singleton-scoped for the lifetime of the app until `destroy()`.

---

## 4. Persistence Boundaries

| Data | Scope | Storage | Rules |
| :--- | :--- | :--- | :--- |
| Queue track IDs & playback history | Account / Guest | `localStorage` + `user_settings.playback_preferences` | Filter out temporary `local-*` / `blob:` tracks cleanly on cloud sync |
| Current track ID & position | Account / Guest | `localStorage` + `user_settings.playback_preferences` | Restore position cleanly on load without auto-playing unprompted; never write 250ms ticks to Supabase |
| Volume, mute, shuffle, repeat, speed, crossfade | Account / Guest | `localStorage` + `user_settings.playback_preferences` | Debounced sync (`550ms`) to `user_settings` |
| Equalizer enabled, active preset, custom curves | Account / Guest | `localStorage` + `user_settings.audio_preferences` | Applied live to Web Audio graph and debounced to `user_settings` |
| Listening history events | Account | `listening_history` table | Recorded once genuine playback passes threshold (`>= 10s` or `>= 50%` or track completion), deduplicated against rapid skipping |
| Output device ID | Browser local | `localStorage` (`velora_output_device_v1`) | Hardware IDs are browser-origin scoped via `setSinkId()` and stay device-local |
