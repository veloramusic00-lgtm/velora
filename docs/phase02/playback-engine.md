# VELORA Phase 02 — Playback Engine Specification

## Engine Core (`src/audio/core/AudioEngine.ts`)

`AudioEngine` encapsulates the runtime playback lifecycle behind an explicit API decoupled from React views:

- `loadTrack(track, { positionSec, autoplay, onTrackEnded })`
- `play()` / `pause()` / `togglePlayback()` / `stop()`
- `seek(seconds)` (with `SEEK_UNSUPPORTED` detection for unseekable streams)
- `setVolume(volume)` / `setMuted(muted)` / `setPlaybackRate(rate)`
- `preloadTrack(nextTrack)` and `configureTransitions(crossfadeSec, gaplessPlayback)`
- `applyEqualizer(enabled, gains)`
- `setOutputDevice(deviceId)` via `HTMLAudioElement.setSinkId` and `AudioContext.setSinkId`
- `getCurrentTime()`, `getDuration()`, `getPlaybackState()`, `getCapabilities()`, `destroy()`

## Dual-Deck Transition Graph

- **Active & Standby Decks (`A` / `B`):** Each deck binds its own `HTMLAudioElement` routed into a dedicated Web Audio `GainNode`.
- **Gapless Preloading:** When gapless playback is enabled in Settings, `PlayerContext` preloads the next queued track onto the standby deck (`preload = 'auto'`) before the current track completes, allowing seamless deck swap on track advance.
- **Crossfade:** When `crossfadeSec > 0` and the active track approaches completion (`duration - current <= crossfadeSec`), the standby deck starts early and deck gains cross-ramp linearly into the shared EQ + anti-clipping limiter stage.

## Source Resolution & Lifecycle (`src/audio/sources/AudioSourceManager.ts`)

- Manages temporary `blob:` Object URL creation for local `File` inputs and revokes URLs cleanly on removal or engine teardown (`unregisterTrack` / `revokeAll`).
- Enforces safe URL scheme validation (`https:`, `blob:`, same-origin `/`, or local dev `http://localhost` / `http://127.0.0.1`), rejecting `javascript:`, `data:`, and arbitrary non-HTTPS URLs.
- Checks `signedUrlExpiresAt` before loading Supabase Storage signed URLs and emits `EXPIRED_SIGNED_URL` when stale.
- Explicitly returns `UNAVAILABLE_SOURCE` for seeded catalog metadata entries without attached media URLs rather than synthesizing fake audio.
