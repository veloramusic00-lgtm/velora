# VELORA Batch 6 — Native Android Media3 Real Device Validation Guide

## 1. Existing Native Architecture
- `android/app/src/main/java/music/velora/android/VeloraPlaybackService.java` — `MediaSessionService` with `DefaultMediaNotificationProvider`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `START_STICKY`, and clean `onDestroy()` / `onTaskRemoved()` handling.
- `android/app/src/main/java/music/velora/android/VeloraPlaybackManager.java` — Single-instance Media3 ExoPlayer controller (audio focus, becoming-noisy receiver, queue, seeking, Purist mode).
- `android/app/src/main/java/music/velora/android/VeloraPlaybackPlugin.java` — Capacitor plugin bridge.
- `android/app/src/main/java/music/velora/android/VeloraAudioDiagnostics.java` — Real `AudioManager` sink enumeration, USB audio detection, `activeOutputRoute` (API 33+), `MediaCodecList` decoders, and honest flags (`exclusiveOutputSupported: false`, `bitPerfectVerified: false`).
- `src/audio/playback/sharedPlaybackContract.ts` & `src/audio/playback/nativePlaybackAdapter.ts` — Shared typed playback contract unifying web and native Android Media3.

## 2. Physical Device Validation Procedure (Executable When Device Connected)

```powershell
# 1. Confirm connected device
adb devices

# 2. Build & sync
npm run build
npx cap sync android
cd android
.\gradlew.bat testDebugUnitTest assembleDebug

# 3. Install debug APK (only with explicit approval on your own test device)
adb install -r app\build\outputs\apk\debug\app-debug.apk

# 4. Monitor native playback logs
adb logcat -s VeloraPlayback ExoPlayerImpl MediaSessionService
```

## 3. Verification Checklist (Physical Hardware)
- [ ] Play authorized open-licensed stream (e.g., Audius) → confirm audible output and `veloraState` sync
- [ ] Lock screen & background app for 10+ minutes → verify continuous playback and notification controls
- [ ] Bluetooth headset play/pause/next/prev controls
- [ ] Wired headphone unplug pauses playback (`ACTION_AUDIO_BECOMING_NOISY`)
- [ ] External USB DAC connected → verify `VeloraAudioDiagnostics` reports `usbAudioDeviceConnected: true`, supported sample rates, and encodings
- [ ] Verify honest diagnostics: no fake bit-perfect claims or fake device selector on Android browsers
- [ ] Kill/restart app → confirm clean queue & session recovery without multiple player instances
