# Phase 05: ReplayGain & Loudness Normalization (`ReplayGainProcessor.ts`)

## Capabilities
- **Embedded Tag Parsing**: `extractReplayGainFromHeader()` scans FLAC `VORBIS_COMMENT` / ID3v2 headers for `REPLAYGAIN_TRACK_GAIN`, `REPLAYGAIN_ALBUM_GAIN`, `REPLAYGAIN_TRACK_PEAK`, and `REPLAYGAIN_ALBUM_PEAK` without altering or writing original audio files.
- **Decoded Loudness Fallback**: `analyzeBufferLoudness()` computes RMS loudness and true sample peak targeting `-18 dBFS` RMS reference.
- **Three Modes**:
  - `off`: 0 dB gain pass-through.
  - `track`: Normalizes individual tracks using `trackGainDb` (preserving `albumGainDb` fallback).
  - `album`: Uses `albumGainDb` consistently across an album release to preserve intentional inter-track dynamic contrast.
- **Safety Controls**: Adjustable strength (`0% .. 100%`), anti-clipping headroom cap (`preventClipping: true`, capping boost below `-0.5 dBFS`), and `appliedTrackKeys` double-application prevention guard.
