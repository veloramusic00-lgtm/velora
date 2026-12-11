# Phase 05: Preamp, Clipping Protection & Safety Limiter (`PreampProcessor.ts`)

## Headroom & Limiter Architecture
- **Preamp Stage**: GainNode adjustable between `-12 dB` and `+12 dB` (default `0 dB`) converted linearly via `10^(dB/20)` and smoothed with `setTargetAtTime(..., 0.02)`.
- **Bypassable Safety Limiter**: `DynamicsCompressorNode` (`threshold = -1.2 dBFS`, `knee = 3`, `ratio = 16`, `attack = 1.5 ms`, `release = 120 ms`) toggleable via `dryBranch` vs `wetBranch`.
- **Real-Time Clipping Telemetry**: Dedicated 256-sample time-domain `AnalyserNode` evaluates `max(|sample|)` periodically while playing without deprecated `ScriptProcessorNode` main-thread callbacks, surfacing peak `dBFS` and clip excursions (`>= 0.99` linear) cleanly inside `EqualizerPanel.tsx`.
- **Disabled-by-Default Policy**: DSP initializes bypassed (`dspEnabled: false`, `preampDb: 0`, `eqEnabled: false`).
