# Phase 05: Parametric Equalizer (`ParametricEqProcessor.ts` & `DspMath.ts`)

## Supported Biquad Filters
Configurable per band (`peq-1` .. `peq-5`):
- `peaking`, `lowshelf`, `highshelf`, `lowpass`, `highpass`, `notch`, `bandpass`.
- Each band exposes `enabled`, `frequencyHz` (`20 Hz .. min(20000, fs * 0.45)`), `gainDb` (`-18 .. +18 dB`), and `q` (`0.1 .. 20`).

## Analytical Frequency Response & Stability
- `computeBiquadCoefficients()` in `src/audio/dsp/DspMath.ts` computes RBJ Audio EQ Cookbook coefficients normalized by `a0`.
- `isBiquadStable()` verifies Jury pole-stability criteria (`a2 < 1` and `|a1| < 1 + a2`) against finite bounds.
- `computeCombinedFrequencyResponse()` sums log-frequency magnitude responses (`|H(e^{jw})|` in dB across `20 Hz .. 20 kHz`) for Graphic EQ + Parametric EQ + Preamp, rendered live in `ParametricEqPanel.tsx`.
