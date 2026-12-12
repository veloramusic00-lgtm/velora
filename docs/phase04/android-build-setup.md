# Android build setup

The Android project uses the checked-in Gradle 8.14.3 wrapper, Android Gradle Plugin 8.13.0, Capacitor 8.7.1, Media3 1.8.0, and compile/target SDK 36. Use JDK 21 for this repository. Google Maven and Maven Central are already configured; dependency versions were not changed for this setup.

## Android Studio

1. Install Android Studio and open the repository's `android/` directory.
2. In **Settings → Build, Execution, Deployment → Build Tools → Gradle**, set **Gradle JDK** to JDK 21.
3. In **Tools → SDK Manager**, install **Android SDK Platform 36**, **Android SDK Build-Tools 36.0.0**, **Android SDK Platform-Tools**, and **Android SDK Command-line Tools (latest)**.
4. Let Android Studio create `android/local.properties` for the installed SDK. Do not commit this machine-specific file.
5. From the repository root, run `npm ci`, `npm run build`, and `npx cap sync android`. For CLI builds, set `JAVA_HOME` to JDK 21 and add its `bin` directory to `PATH`, then run `cd android && ./gradlew :app:assembleDebug`.

The first Gradle build requires network access to `services.gradle.org`, `dl.google.com`, and Maven Central. Keep TLS certificate validation enabled. If dependency resolution fails, resolve DNS or the machine's trusted certificate configuration rather than substituting untrusted repositories.

## Current environment evidence

This checkout has JDK 21 and Gradle wrapper 8.14.3 but no Android SDK or `ANDROID_HOME`/`ANDROID_SDK_ROOT`. The JDK-21 `:app:assembleDebug` attempt stopped during buildscript dependency resolution: `dl.google.com: No address associated with hostname`; Maven Central failed with `certificate_unknown` and `PKIX path building failed`. No APK was generated. `npx cap sync android` succeeds.

## Local library behavior

The Android `VeloraLocalLibrary` Capacitor plugin uses the Storage Access Framework for individual audio files and folder trees. It persists read grants and URI/index data in app-private preferences, rescans on app launch, and keeps inaccessible indexed entries visible as missing or permission-revoked. Original files are never copied or transcoded by library indexing. Playback passes the granted `content://` URI to the existing Media3 playback path.

Audio codec and stream properties are accepted only when Android `MediaExtractor` exposes an audio track. Bit depth remains unknown unless PCM encoding is exposed. Provider MIME type is recorded as a hint, not treated as proof of the container. Embedded artwork is extracted when available when the embedded image is at most 256 KiB; artwork bytes are not retained in the persistent index and are re-extracted during rescans. Duplicate handling is URI-based; identical content stored under distinct document URIs is not deduplicated.

Native extraction and playback support depends on the Android device's installed extractors and decoders. This code has not been compiled against an installed Android SDK or tested on a device; FLAC/WAV playback, persistent-grant survival, rescanning, and permission revocation still require emulator/device validation.
