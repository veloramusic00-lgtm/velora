# Phase 05: Ten-Band Equalizer & Preset System

## Frequency Bands & Processing (`src/audio/processing/EqualizerProcessor.ts`)
- 10 fixed bands matching `EQ_BANDS`: `31 Hz` (low-shelf), `62 Hz`, `125 Hz`, `250 Hz`, `500 Hz`, `1 kHz`, `2 kHz`, `4 kHz`, `8 kHz` (peaking filters, `Q = 1.1`), and `16 kHz` (high-shelf).
- Gain range clamped strictly to `-12 dB .. +12 dB`.
- Smooth ramping via `AudioParam.setTargetAtTime(..., currentTime, 0.025)` prevents zipper noise and clicks during slider sweeps.
- **True Bypass Architecture**: Disabled state smoothly cross-switches `wetGain -> 0` and `bypassGain -> 1` in 20 ms (`DEFAULT_EQ.enabled = false`).

## Complete Preset Bank (`src/audio/equalizer/EqPresets.ts`)
Built-in presets: `Flat`, `Bass Boost`, `Bass Reducer`, `Treble Boost`, `Treble Reducer`, `Vocal`, `Acoustic`, `Classical`, `Electronic`, `Jazz`, `Rock`, `Pop`, `Hip Hop`, `Hindi Vocal`, `Warm`.
Users can create, apply, rename, delete custom presets (`velora_eq_v1`), reset to Flat, and compare any target preset side-by-side in `EqualizerPanel.tsx`.
