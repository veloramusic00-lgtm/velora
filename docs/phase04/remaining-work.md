# Phase 04 remaining-work status

This report covers new Phase 04 work only. Existing Phases 01–03 remain unchanged except for the Android local-library source handoff required by SAF URIs.

## Implemented

- Added the native `VeloraLocalLibrary` plugin and Android Storage Access Framework pickers for files and folder trees.
- Persisted tree/file read grants, supported multiple selected folders, kept a private URI index, rescanned at launch, and represented missing or inaccessible indexed entries explicitly.
- Extracted tags, embedded artwork, duration, codec MIME, and available sample/channel/bitrate/PCM encoding information without using file extensions as codec evidence.
- Connected SAF `content://` sources to the existing native Media3 player only on Android. Web URL validation and web playback behavior are unchanged.
- Added Android Local Music controls for file/folder import and rescan, and startup hydration for app-restart recovery.
- Added focused bridge and source-resolution tests.

## Reused and audited

- Existing private Supabase uploads remain owner-scoped, deduplicate identical uploads by SHA-256, limit each object to 50 MiB, attempt cleanup if database association creation fails, and refresh private signed URLs. There is no trustworthy server-enforced aggregate per-user quota in the current client/schema. Implementing aggregate enforcement requires an approved server-side policy or reviewed migration; none was applied.
- Existing output diagnostics already report Android device routes, declared device capabilities, and platform resampling limitations. There is still no direct/exclusive USB routing API or measured active DAC sample rate, and no new hardware capability is claimed.
- Existing acquisition reports provider latency and metadata-cache hits, but not time to first decoded audio or production fallback success rates.
- Existing provider adapters are not evidence of production authorization or playback. The current Phase 03 audit records no live authorized playback for Qobuz, TIDAL, Jamendo, Audius, Internet Archive, SoundCloud, or Bandcamp. This environment's DNS/TLS dependency access failure also prevented fresh official-provider verification.

## Validation and blockers

- `npm run build`: passed after the Phase 04 TypeScript changes.
- `npx cap sync android`: passed and found the existing four Capacitor Android plugins before Phase 04 implementation.
- JDK-21 `:app:assembleDebug`: blocked before compilation by the exact Gradle repository failures documented in [Android build setup](android-build-setup.md). The Android SDK is absent; no APK was generated.
- Android SAF, process-restart recovery, local FLAC/WAV playback, background playback, and USB behavior have not been tested on an emulator or physical device.
- Automated test, lint, final sync, and final diff checks are reported separately after they are run. No deployment, production Supabase changes, or migrations were performed.
