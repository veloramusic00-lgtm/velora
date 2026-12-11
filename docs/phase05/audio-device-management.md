# Phase 05: Audio Output Device & Backend Management

## Browser Output Capabilities (`OutputDevicesPanel.tsx`, `OutputCapabilities.ts`)
- Enumerates audio outputs via `navigator.mediaDevices.enumerateDevices()` and refreshes cleanly on `devicechange` events.
- Routes output via `HTMLMediaElement.setSinkId()` and `AudioContext.setSinkId()` where supported (Chromium/Edge); honestly falls back with a warning notice when `setSinkId` is unavailable (e.g. Safari/Firefox strict defaults).

## Multi-Backend Registry (`AudioBackend.ts`)
1. `browser-standard`: Minimal `<audio>` playback without DSP chain processing.
2. `browser-webaudio`: Full 32-bit float Web Audio DSP chain.
3. `native-tauri-bridge`: Typed probe for Tauri / native desktop bridge (`__TAURI_INTERNALS__` / `__VELORA_NATIVE_AUDIO__`); cleanly marked disabled/unavailable in pure browser execution.
