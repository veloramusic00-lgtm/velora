# Phase 05: Performance & Stability Engineering

1. **Singleton AudioContext & Node Reuse**: `AudioProcessingGraph` allocates one `AudioContext` on user interaction, reusing deck gains, ReplayGain, 10-band EQ, parametric chain, preamp/limiter, master gain, and analyser across track transitions.
2. **Glitch-Free Parameter Smoothing**: All gain, frequency, Q, and bypass transitions use `setTargetAtTime` (`20–25 ms` time constants) instead of abrupt synchronous step changes.
3. **Bounded Analyzer Overhead**: Clipping peak telemetry polls at `220 ms` only while `isPlaying` is true; canvas spectrum animation suspends cleanly when paused or unmounted.
4. **Waveform Decode Budget**: Large blobs (> 60 MB) skip eager preview decoding to protect browser heap memory, and decoded waveforms stay cached in a 64-entry Map.
