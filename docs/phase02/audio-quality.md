# VELORA Phase 02 — Audio Quality Reporting & Equalizer Architecture

## Source Properties vs. Browser Output Path

`TechnicalAudioModal` and `VerifiedTrackAudioProperties` maintain an explicit boundary between:

1. **Verified Source Properties** (read from the track or binary header parser):
   - Container / format (`FLAC`, `WAV`, `MP3`, etc.)
   - Source sample rate (`44.1 kHz` – `192 kHz` when present in `STREAMINFO` or WAV `fmt `)
   - Source bit depth (`16-bit`, `24-bit`, `32-bit` for integer/float PCM and FLAC headers)
   - Channel count, file size, bitrate, and header verification status (`verifiedBySignature`)
2. **Browser Output & DSP Path** (honest runtime capabilities):
   - `AudioContext` mix sample rate (reported directly from `ctx.sampleRate`, OS-mixer governed)
   - Internal processing format (`32-bit float (Browser Web Audio mix)`)
   - Equalizer active vs. bypassed routing state
   - Exclusive hardware / bit-perfect status (`Unsupported in web browsers`)

## 10-Band Web Audio Equalizer & Safety Stage

Implemented across `EqualizerProcessor.ts` and `AudioProcessingGraph.ts`:

- **10 Bands:** `31 Hz` (lowshelf), `62 Hz`, `125 Hz`, `250 Hz`, `500 Hz`, `1 kHz`, `2 kHz`, `4 kHz`, `8 kHz` (peaking `Q = 1.1`), `16 kHz` (highshelf), gain clamped cleanly to `[-12, +12]` dB.
- **Presets (`src/data/devices.ts`):** `Flat`, `Bass Boost`, `Bass Reducer`, `Treble Boost`, `Treble Reducer`, `Warm`, `Vocal Focus`, `Bright`, `Classical`, `Rock`, `Electronic`, `Acoustic`, plus persisted user custom presets.
- **True Bypass:** Disabling the EQ routes audio exclusively through the dry `bypassGain` path and ramps `wetGain` down cleanly without audio glitches.
- **Anti-Clipping Protection:** Outputs from the equalizer stage pass through a `DynamicsCompressorNode` (`threshold: -1.5 dB`, `knee: 6`, `ratio: 12`, `attack: 2 ms`, `release: 150 ms`) before `masterGain`.
