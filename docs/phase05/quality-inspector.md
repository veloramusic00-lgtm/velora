# Phase 05: Audio Quality Inspector (`AudioDiagnostics.ts` & `TechnicalAudioModal.tsx`)

## Grounded Reporting Contract
`buildAudioDiagnosticSnapshot()` separates:
1. **Source File Properties**: Codec, container, header-verified sample rate, bit depth, channels, bitrate, size, and binary header confirmation (`verifiedBySignature`).
2. **Decoded & OS Output Info**: Browser `AudioContext` mix sample rate, 32-bit float processing path, active `AudioBackendInfo`, active DSP stages (10-band EQ count, parametric band count, preamp dB, ReplayGain dB), and active output endpoint.
3. **Bit-Perfect Transparency**: Explicitly reports `isBitPerfect: false` ("False (Browser OS Mixer Active)") whenever running on standard Web Audio/browser output, never confusing `96 kHz` source FLAC headers with hardware DAC clock locking.
