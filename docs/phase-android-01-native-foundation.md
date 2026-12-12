# VELORA Android 01 — Native Playback Foundation

## Generated project

- Capacitor 8 Android project in `android/`
- Application ID: `music.velora.android`
- Web source: `dist/`
- Android scheme: `https`
- Minimum SDK: 24
- Target and compile SDK: 36

## Native implementation

- `android/app/src/main/java/music/velora/android/MainActivity.java` registers the custom Capacitor playback plugin.
- `VeloraPlaybackPlugin.java` exposes load, queue, play, pause, stop, seek, rate, volume, next, and previous operations plus native state/error/transport events.
- `VeloraPlaybackManager.java` owns AndroidX Media3 `ExoPlayer`, `MediaSession`, audio attributes, queue metadata, playback position, and playback error state.
- `VeloraPlaybackService.java` extends `MediaSessionService` and keeps playback independent from React/Activity lifecycle. Its `START_STICKY` service and foreground media-session behavior support background and lock-screen use.
- `VeloraTrack.java` provides the native media-item payload.

## Integration

`src/platform/nativePlaybackBridge.ts` is the only TypeScript bridge to the custom plugin. `PlayerContext` selects it only on an Android Capacitor shell and leaves `AudioEngine` active for web/PWA playback. Native track resolution still uses `AudioSourceResolver`; the existing queue remains authoritative in `QueueManager`.

Native track URLs are restricted to HTTPS, HTTP, file, and content URI schemes. Browser blob URLs are not sent to Android. Signed URLs are resolved by the existing web source-resolution path before native loading.

## Permissions

- `INTERNET`
- `WAKE_LOCK`
- `FOREGROUND_SERVICE`
- `FOREGROUND_SERVICE_MEDIA_PLAYBACK`
- `POST_NOTIFICATIONS` (requested at native plugin load on Android 13+)

No USB, DAC, location, contacts, storage, or promotional notification permission is used.

## Not yet hardware-validated

The Android project exists and the Media3 implementation sources are present, but Gradle dependency resolution is blocked in this environment by DNS/TLS failures reaching Google Maven and Maven Central. A successful APK/AAB build, device lifecycle test, hardware audio test, and notification appearance test have not been performed.
