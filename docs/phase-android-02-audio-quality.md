# VELORA Android 02 — Native Audio Quality and Hardware Validation

## Build audit

| Component | Repository setting | Assessment |
|---|---:|---|
| Gradle wrapper | 8.14.3 | Meets the Android Gradle Plugin 8.13 line |
| Android Gradle Plugin | 8.13.0 | Compatible with the wrapper and Android SDK 36 |
| Capacitor | 8.7.1 | Android module compiles Java 21 |
| Java | 21 required for this project | JDK 27 initially failed inside Gradle's bundled Groovy |
| Android SDK | min 24, compile/target 36 | No Android SDK/platform is installed in this environment |
| Media3 | 1.8.0 for common, ExoPlayer and session | Versions are aligned; no dependency was upgraded |
| Repositories | `google()` and `mavenCentral()` | Configured for both buildscript and project dependencies |

With JDK 27, Gradle 8.14.3 stopped with `Unsupported class file major version 71`. Retrying under JDK 21 reached dependency resolution but failed before compilation:

```text
Could not resolve com.android.tools.build:gradle:8.13.0
dl.google.com: No address associated with hostname
repo.maven.apache.org: SSL handshake exception
PKIX path building failed: SunCertPathBuilderException
Could not resolve com.google.gms:google-services:4.4.4
```

The Android SDK is also absent. No APK was built, and the added Android JUnit tests could not run. `npx cap sync android` completed and found all four installed Capacitor Android plugins. The wrapper, plugin, SDK and Media3 versions were not arbitrarily changed.

## Native codec and source-quality reporting

The native diagnostics report Media3 container extraction separately from Android decoder availability. Decoder names and MIME types are read from `MediaCodecList`; the implementation does not infer a codec from a filename or URL extension.

| Format | Media3 container/extractor path | Decoder evidence |
|---|---|---|
| FLAC | FLAC extractor | Device-specific `audio/flac` MediaCodec enumeration |
| ALAC | MP4/M4A extractor | Device-specific `audio/alac` MediaCodec enumeration; may be unavailable |
| WAV / PCM | WAV extractor | `audio/raw` decoder enumeration |
| AIFF | No AIFF extractor in the bundled Media3 default extractor set | PCM decoder presence alone does not make AIFF containers playable |
| MP3 | MP3 extractor | `audio/mpeg` decoder enumeration |
| AAC | ADTS / MP4 extractors | `audio/mp4a-latm` decoder enumeration |
| OGG Vorbis | Ogg extractor | `audio/vorbis` decoder enumeration |
| Opus | Ogg / WebM extractors | `audio/opus` decoder enumeration |

The live Android decoder matrix remains device-dependent and was not exercised here. Source data is collected from Media3's parsed input `Format` and decoder initialization events: container MIME type, codec MIME type/name, sample rate, channels, average bitrate when present, decoder name, and player duration. Bit depth is only reported when the parsed PCM encoding supplies it; compressed formats with no exposed source depth remain `Unknown`.

## Output and USB diagnostics

The plugin now reports connected Android output devices, device type, USB presence, declared sample rates/channel counts/encodings, the AudioTrack system-default rate and a default-route stereo PCM16 buffer probe. On Android 13+, it also asks `AudioManager` for the media-usage route. Older Android versions expose connected devices but not an equivalent active-route query here.

The AudioTrack native rate and buffer probe are **not** the active stream output configuration and are not DAC-specific. The current output sample rate/configuration is deliberately reported as unknown. Android may mix or resample. Media3/AudioTrack does not provide an exclusive USB output selector; USB connection and removal are observed through `AudioDeviceCallback`, while Android controls automatic routing. No direct or exclusive USB DAC support is claimed.

## Purist Mode and playback lifecycle

- PlayerContext forwards Purist Mode to the native manager. Native playback has no VELORA EQ, ReplayGain, preamp, limiter or crossfade stages; Purist Mode additionally forces 1x playback and restores the requested rate when disabled.
- Diagnostics identify the Media3 → Android AudioTrack → Android audio-policy path. Exclusive output and bit-perfect playback remain unsupported/unverified claims.
- Media3 audio-focus handling and `setHandleAudioBecomingNoisy(true)` remain enabled for focus interruptions and noisy-route changes. Output-device callbacks refresh diagnostics.
- State errors are retained in native state; invalid queue entries are rejected; queue append operations are guarded against stale async resolutions. The bridge restores native state/queue IDs on activity recreation and re-resolves a saved current track without autoplay after process loss.
- Queue URLs are kept in memory only. If the Android process dies, source URLs are not persisted; the resumed app must resolve a fresh URL. Existing resolution can refresh a URL known to be expired before playback, but an expiry while the app is backgrounded is surfaced as a playback error rather than silently retried.
- The plugin no longer requests notification permission during load. The Android media-session notification and lock-screen controls remain owned by `MediaSessionService`; there are no new app popup notifications.

These are implementation-level checks only. Background playback, screen lock, calls/audio-focus transitions, wired/Bluetooth changes, USB removal, process recreation, notification appearance and queue recovery were **not tested on an Android device or emulator**.

## Automated checks

Final automated run results:

- `npm run build`: passed.
- Full Vitest suite: 102/103 tests passed across 14 files. The native bridge and queue recovery tests passed; the single failure is the auth-page password-mismatch test, which received the missing Supabase environment-variable message instead.
- Native bridge tests cover queue/state recovery parameters, output/codec diagnostic shapes, Purist Mode calls and device-change listener registration. Native queue reconciliation tests cover background advancement and stale/missing native queue cases.
- Android local unit tests were added for codec MIME mapping, unknown bit depth, Media3 extractor-vs-decoder reporting, USB device classification and Purist Mode rate behavior; not run because Android dependencies/SDK could not be resolved.
- `npm run lint`: exited 0 with oxlint warnings.
- `git diff --check`: passed.
- Hardware tests: none.

No Supabase configuration or database, deployment, repository production settings or hardware state was changed.
