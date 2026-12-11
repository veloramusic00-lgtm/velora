# Phase 05: Audio Spectrum & Waveform Visualization

## Real-Time Spectrum (`AudioSpectrumAnalyzer.ts` & `SpectrumVisualizer.tsx`)
- Uses `AnalyserNode` (`fftSize = 512`, 256 bins) logarithmically mapped across display buckets.
- Five selectable modes: `bars`, `smooth`, `mirrored`, `circular`, `minimal`.
- Adjustable `sensitivity` (`0.5x .. 2.5x`), `smoothingTimeConstant` (`0.1 .. 0.92`), and peak-hold decay indicators.
- Animation loop pauses cleanly when playback stops or when components unmount (`cancelAnimationFrame`).

## Real-File Waveform Analysis (`WaveformAnalyzer.ts`)
- Decodes local/offline audio buffers (`OfflineAudioContext.decodeAudioData`) safely for files up to `60 MB` without interrupting active playback.
- Caches normalized 48/64-bar amplitude arrays inside an LRU Map (`MAX_WAVEFORM_CACHE_ENTRIES = 64`) keyed by `(trackId, byteSize)` so tracks never re-decode redundantly.
- `WaveformProgress.tsx` renders interactive drag/arrow-key seeking plus A–B Repeat boundary indicators.
