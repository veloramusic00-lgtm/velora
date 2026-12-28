# VELORA Batch 5 — Hardware, Android & Live Stream Validation Checklist

This checklist separates **automated unit/jsdom tests** from **real-world browser, Android, and USB DAC hardware verification**. Never mark an item passed based on mocked tests alone.

---

## 1. Deployment Model Verified in Repo
- **Desktop & Mobile Browser / PWA:** React + Vite web app using HTMLMediaElement / Web Audio API (`AudioEngine.ts`) and Media Session API.
- **Native Android App:** Capacitor + Media3 ExoPlayer (`android/app/src/main/java/music/velora/android/VeloraPlaybackManager.java`, `VeloraPlaybackService.java`, `VeloraPlaybackPlugin.java`, `VeloraAudioDiagnostics.java`).
- **Honest Output Limitations:**
  - Desktop browsers mix in 32-bit float via OS mixer (`bitPerfectOutput: false`).
  - Chrome Android does not expose programmatic USB DAC / exclusive output selection via `setSinkId()`. Do not present fake output selectors.
  - Native Android `VeloraAudioDiagnostics.java` reports `exclusiveOutputSupported: false`, `bitPerfectVerified: false`.

## 2. Live Remote Stream Validation (Repeatable)
For each authorized source tested manually in a real browser:
- [ ] Record provider ID, HTTP status (`200` / `206`), `Content-Type`, `Accept-Ranges`, `Content-Range`
- [ ] Confirm `Range: bytes=0-63` header check never downloads the entire track
- [ ] Confirm `MediaCapabilities.decodingInfo()` (or `canPlayType()`) result
- [ ] Confirm `loadedmetadata`, `canplay`, `play()` Promise resolution, `playing`, and `timeupdate` progression
- [ ] Confirm seeking lands near requested timestamp (`seeked`)
- [ ] Confirm failover preserves track identity, queue, and position when primary source fails
- [ ] Confirm diagnostics omit tokens, `Authorization` headers, signed query strings, and cookies

## 3. Desktop Browser Output Checklist
- [ ] Enumerate devices via `navigator.mediaDevices.enumerateDevices()` (after permission where needed)
- [ ] Verify `setSinkId()` switching on Chromium-based browsers and graceful unsupported message on Firefox/Safari
- [ ] Disconnect selected output device mid-playback and verify fallback to system default
- [ ] Verify Media Session lock-screen metadata, play/pause, next/prev, and seek actions

## 4. Physical Android & USB DAC Hardware Checklist (Not Executed Here)
> Requires physical Android device + Android SDK / JDK 17–21 to build APK + physical USB DAC.

- [ ] Install debug APK and verify `VeloraAudioDiagnostics.getDiagnostics()` returns real sink devices and `activeOutputRoute` (API 33+)
- [ ] Connect wired headphones → unplug → verify playback pauses cleanly (`ACTION_AUDIO_BECOMING_NOISY`)
- [ ] Connect Bluetooth A2DP/BLE headset → verify routing, lock-screen controls, and reconnect behavior
- [ ] Connect external USB DAC → confirm `usbAudioDeviceConnected: true`, inspect reported `supportedSampleRatesHz` / `supportedEncodings`
- [ ] Verify background playback with screen locked for >10 minutes
- [ ] Confirm Android OS mixer/resampling limitations remain accurately reported in UI diagnostics
