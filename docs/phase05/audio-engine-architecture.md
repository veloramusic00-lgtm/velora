# VELORA Phase 05 — Audiophile Audio Engine & DSP Architecture

## Signal Flow Topology (`AudioPipeline` + `AudioProcessingGraph`)

```text
  [Deck A / Deck B MediaElementSource]
                   │
                   ▼
         [Per-Deck GainNode]  (Equal-power crossfade cos/sin ramp + gapless swap)
                   │
                   ▼
          [Input Sum Node]
             │           \
   (DSP OFF: True Bypass)  (DSP ON: Processed Path)
             │             ▼
             │     [ReplayGain GainNode]   (Off / Track / Album, anti-double-apply guard, peak clamp)
             │             ▼
             │     [Preamp GainNode]       (-12 dB .. +12 dB smooth target ramp)
             │             ▼
             │     [10-Band Graphic EQ]    (31, 62, 125, 250, 500, 1k, 2k, 4k, 8k, 16k Hz Biquads)
             │             ▼
             │     [Parametric EQ Chain]   (Configurable Peaking, Low/High Shelf, LP/HP, Notch, BP)
             │             ▼
             │     [Optional Safety Limiter] (DynamicsCompressor -1.5 dBFS / or bypassable)
             │             ▼
             ▼             │
          [Output Merge] ◄─┘
                   │
                   ▼
          [Master Volume Gain] ──► [Real-Time Peak/Clip Monitor + AnalyserNode (fftSize=512)] ──► AudioDestination
```

## Module Breakdown (`src/audio/`)
- `types/dsp.types.ts`: Strong types for parametric bands, filter kinds, ReplayGain tags/modes, A-B loop state, visualization config, backend modes, and diagnostics snapshots.
- `dsp/DspMath.ts`: Stable RBJ Audio EQ Cookbook biquad coefficient math (`H(jw)` magnitude & phase evaluation from `20 Hz .. 20 kHz`) for UI frequency response plotting + validation guards.
- `dsp/PreampProcessor.ts`: `-12 .. +12 dB` preamp & peak clipping monitor detecting signal excursions `>= 0.99` (`-0.08 dBFS`) and counting clip events.
- `dsp/ReplayGainProcessor.ts`: Embedded ReplayGain tag extractor (ID3v2 `TXXX` & Vorbis `REPLAYGAIN_*`), normalization calculator (`off | track | album` + strength `0..1` + peak ceiling protection), and single-pass application guard.
- `equalizer/ParametricEqProcessor.ts` & `equalizer/EqPresets.ts`: Full 15+ preset library (`Flat`, `Bass Boost`, `Bass Reducer`, `Treble Boost`, `Treble Reducer`, `Vocal`, `Acoustic`, `Classical`, `Electronic`, `Jazz`, `Rock`, `Pop`, `Hip Hop`, `Hindi Vocal`, plus user custom presets) and runtime parametric Biquad chain.
- `playback/PlaybackEnhancements.ts`: Equal-power crossfade gains, gapless predecode/standby handoff helpers, validated A-B repeat state machine (`B > A`), and speed/seek helpers.
- `visualization/AudioSpectrumAnalyzer.ts` & `visualization/WaveformAnalyzer.ts`: FFT spectrum sampling + peak hold tracking (`bars`, `smooth`, `mirrored`, `circular`, `minimal`) and real-file Web Audio `decodeAudioData` peak extraction with Map cache.
- `backends/AudioBackend.ts`: Backend registry & capability reporting (`browser-standard`, `browser-webaudio`, `native-tauri-bridge`).
- `analysis/AudioDiagnostics.ts`: Consolidated grounded diagnostic report merging Phase 04 `AudioQualityReport`, active DSP state, decoded AudioContext mix rate, and honest OS/hardware limitations.
