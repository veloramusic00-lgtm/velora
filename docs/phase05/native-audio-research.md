# VELORA Phase 05 — Native Desktop & Bit-Perfect Audio Research (`Stage 2 / Stage 8`)

## 1. Why Web Browsers Cannot Deliver Guaranteed Bit-Perfect Playback
1. **Mandatory OS Shared-Mode Mixing:** Both `<audio>` (`HTMLMediaElement`) and `AudioContext` route through the operating system's shared audio mixer (Windows WASAPI Shared Mode, macOS CoreAudio shared graph, Linux PipeWire/PulseAudio). Every stream is converted to floating-point (`32-bit float` in Web Audio API) and resampled to the OS mixer rate (typically `44.1 kHz` or `48 kHz`).
2. **Sample-Rate Locking Missing:** A web page cannot command a USB DAC to switch hardware clock rates (e.g., `44.1 kHz -> 96 kHz -> 192 kHz`) to match each track.
3. **No Hardware Exclusive Access or USB Descriptors:** Browsers do not expose WASAPI Exclusive, ASIO, DoP/DSD passthrough, hardware buffer periods, or USB Audio Class 2.0 descriptors for privacy and sandboxing reasons. `setSinkId()` only selects an OS logical output endpoint where Chrome/Edge allow it.

## 2. Architecture Comparison for Native Bit-Perfect Output

| Option | Runtime Overhead | Windows WASAPI Exclusive | ASIO Support | Decoder Stack | Recommendation for VELORA |
|---|---|---|---|---|---|
| **Pure Browser Web Audio + HTMLAudio** | Zero install | Unsupported (OS mixer always active) | Unsupported | Browser native decoders | **Keep as Backend 1 (`browser-webaudio`)** for universal web deployment. |
| **Tauri v2 + Rust `cpal`** | ~15–25 MB installer, WebView2 | Partial / experimental in standard `cpal` (defaults to Shared Mode) | Opt-in feature flag (Steinberg SDK licensing) | `symphonia` (FLAC/WAV/ALAC/MP3/AAC/OGG) | Good for cross-platform shared output, weaker on strict Windows WASAPI exclusive rate switching. |
| **Tauri v2 + Rust `wasapi` + `symphonia` (+ optional `rubato`)** | ~15–25 MB installer, WebView2 | **Full native support** (`ShareMode::Exclusive`, `WAVEFORMATEXTENSIBLE`, MMCSS `"Pro Audio"` thread priority) | Optional separate driver adapter | `symphonia` + lock-free ring buffer (`rtrb`/`ringbuf`) | **Recommended Native Desktop Backend (`native-tauri-wasapi`)** when packaged as a desktop shell in future Phase 06+. |
| **Electron + Native C++ N-API Addon** | 120+ MB Chromium bundle | Full via COM `IAudioClient` | Full via Steinberg SDK wrapper | FFmpeg / libsndfile | Higher memory footprint and native C++ ABI maintenance per Electron bump. |

## 3. VELORA Implementation Decision
- **Do not migrate the web repo forcibly to Tauri in Phase 05** (would break direct browser CI/Vite workflow and requires Rust toolchain + desktop packaging outside web runtime scope).
- **Implement clean multi-backend abstraction (`AudioBackend.ts`)**:
  1. **Browser Standard (`browser-standard`)**: Unprocessed `<audio>` element pass-through when DSP is disabled (lowest browser CPU overhead, still subject to OS shared mixer).
  2. **Browser Enhanced DSP (`browser-webaudio`)**: Full Web Audio API pipeline (`ReplayGain -> Preamp -> 10-Band EQ -> Parametric EQ -> Optional Limiter -> Master Gain -> Analyser`).
  3. **Optional Native Desktop Bridge (`native-tauri-bridge`)**: Typed Tauri/IPC backend adapter that probes `window.__TAURI_INTERNALS__` (or custom `window.__VELORA_NATIVE_AUDIO__` bridge). When executing inside standard Chromium/Edge/Firefox, it **honestly reports `unavailable`** with exact capability status (`exclusiveModeSupported: false`, `bitPerfectVerified: false`) and never mimics bit-perfect DAC claims.
