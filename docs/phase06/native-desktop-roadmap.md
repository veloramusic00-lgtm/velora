# Native Desktop Audio Roadmap (`Stage 16`)

**Status Classification:** **Research & Typed Interface Only (`unavailable` in Web Runtime)**

## Evaluation Summary
| Capability | Web Browser (`browser-webaudio`) | Tauri v2 + Rust `wasapi` + `symphonia` |
|---|---|---|
| **Bit-Perfect Exclusive Mode** | Unsupported (OS mixer mixes at 32-bit float) | Supported on Windows via `wasapi::ShareMode::Exclusive` + `WAVEFORMATEXTENSIBLE` |
| **Dynamic Sample-Rate DAC Switching** | Unsupported (`AudioContext.sampleRate` fixed to OS mixer) | Supported per track via hardware format negotiation (`44.1..192+ kHz`) |
| **Thread Priority & Glitch Immunity** | Subject to main/compositor contention | MMCSS `"Pro Audio"` real-time thread + lock-free ring buffer (`rtrb`) |
| **ASIO Support** | Unsupported | Optional feature-gated Steinberg ASIO SDK driver wrapper |
| **UI Compatibility** | Current app | Zero React UI rewrite (`src/audio/backends/AudioBackend.ts` IPC contract already prepared) |

## Recommendation
Keep VELORA on the pure Web / React + Vite architecture for web distribution (zero installation friction, mobile/desktop PWA reach), and introduce Tauri v2 + Rust `wasapi` + `symphonia` (`native-tauri-bridge`) ONLY when packaging a dedicated desktop release for USB DAC exclusive bit-perfect hardware output.
