# Audio Engine & DSP Quality Audit (`Stage 5`)

## Signal Path Verification
1. **True Bypass When Disabled**: `DEFAULT_EQ.enabled = false`, `DEFAULT_DSP_CONFIG.dspEnabled = false`, and `crossfadeSec = 0`. When bypassed, `EqualizerProcessor` routes through dry unity `bypassGain`, `ParametricEqProcessor` wires `inputGain -> outputGain`, `ReplayGain` applies `1.0` (`0 dB`), and `PreampProcessor` routes through unattenuated unity gain.
2. **Mathematical & Filter Stability (`DspMath.ts`)**: All 7 filter types (`peaking`, `lowshelf`, `highshelf`, `lowpass`, `highpass`, `notch`, `bandpass`) satisfy Jury pole-stability bounds (`isBiquadStable`) and clamp cutoff frequencies below `0.45 * fs` (Nyquist guard).
3. **Preamp & Clipping Safety**: `-12 .. +12 dB` smooth ramping + bypassable `-1.2 dBFS` `DynamicsCompressorNode` safety limiter + real-time float `AnalyserNode` peak clip monitor (zero deprecated `ScriptProcessorNode` usage).
4. **ReplayGain Integrity**: Honors `off | track | album` modes cleanly, scales by `strength (0..1)`, clamps boost below `-0.5 dBFS` ceiling, preserves original files unmodified, and guards against double application via `appliedTrackKeys`.
5. **Format Support Matrix**:
   - Container signature verification supported for `FLAC`, `WAV` (16/24/32-bit + zero-padded 24-bit upsample heuristic), `AIFF`/`AIFC` (IEEE-80 extended rate parsing), `MP3` (`ID3v2` + `Xing`/`VBRI`), `OGG`/`Opus`, `M4A`/`ALAC`/`AAC`.
   - Browser decoding & playback reliability depends on host browser codecs (`HTMLAudioElement.canPlayType()`).
6. **Hardware Transparency**: Browser `AudioContext` mixes at `32-bit float` via the OS shared audio mixer (`48 kHz` observed in Chromium on Windows). `TechnicalAudioModal` explicitly reports `Bit-Perfect Hardware Lock: False (Browser OS Mixer Active)` and never fabricates USB DAC hardware descriptors or WASAPI/ASIO locks.
