# Phase 05: Gapless Playback, Crossfade, A–B Repeat & Transport Controls

## Transitions & Scheduling
- **Gapless Standby Deck Handoff**: `AudioEngine.preloadTrack()` loads the next queued track into `standbyDeck` with `preload='auto'`. On transition at track boundary, `loadTrack()` swaps active and standby decks cleanly without resetting destination audio nodes.
  - *Browser Limitation*: Sample-accurate 0-sample gapless across arbitrary codec boundaries is constrained by browser `<audio>` media-pipeline frame padding; standby deck preloading reduces transition gaps cleanly without blocking UI or duplicating AudioContexts.
- **Equal-Power Crossfade (`buildEqualPowerCrossfadeCurves`)**: Disabled by default (`crossfadeSec: 0`). Supports `0, 2, 4, 6, 8, 10, 12` seconds using `cos(t * pi / 2)` fade-out and `sin(t * pi / 2)` fade-in (`fadeOut^2 + fadeIn^2 = 1.0`), avoiding perceived mid-crossfade volume dips.
- **A–B Repeat Loop (`PlaybackEnhancements.ts`)**: `setAbPointA`, `setAbPointB` (validates `B > A + 0.25s`), and `clearAbLoop`, displayed on `WaveformProgress` with vertical A/B markers and controlled directly from `NowPlayingOverlay`.
- **Playback Speed (`0.5x .. 2.0x`) & Seeking**: Supports `[0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0]` with `preservesPitch = true` where browser elements support it, plus pointer-captured drag & arrow-key waveform seeking.
