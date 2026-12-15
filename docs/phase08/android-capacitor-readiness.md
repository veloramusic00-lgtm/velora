# VELORA Phase 08 — Android & Capacitor Readiness Architecture

**Status:** Web / PWA Shell Ready + Shared TypeScript Platform Abstraction Implemented (`src/platform/`)  
**Important Honesty Guarantee:** No `@capacitor/*` packages or native Android Studio project have been generated yet in Phase 08 (per directive). Native Android background playback, foreground services, and APK packaging are **not yet active** and require a dedicated Phase 09 native Android build once approved.

---

## 1. Capacitor Compatibility Assessment

Evaluated compatibility of the existing stack (`React 19.3.1` + `Vite 8.4.2` + `TypeScript 7.0.2` + `React Router DOM` + `Supabase JS` + `IndexedDB` + `Web Audio API`) with **Capacitor 7/8**:

| Component | Compatibility with Capacitor Android WebView | Action Required for Native Android Phase |
|---|---|---|
| React 19 + Vite 8 (`dist/`) | Directly compatible (`webDir: "dist"`). Dynamic imports and ES2023 execute cleanly on modern Android System WebView (Chrome 115+). | Set `server.androidScheme: "https"` and `allowMixedContent: false` in future `capacitor.config.ts` so Secure Context APIs (`crypto.subtle`, IndexedDB, Web Audio) work identically. |
| React Router `BrowserRouter` | Compatible when `androidScheme: "https"` serves from `https://localhost/...`. | Bind `@capacitor/app` `appUrlOpen` listener to translate external Android App Links into React Router `navigate()` calls. |
| Supabase Auth + Google OAuth | Email/password works cleanly inside WebView; Google OAuth blocks embedded WebViews (`disallowed_useragent`). | Add and wire `@capacitor/browser` (not currently installed) for Chrome Custom Tabs, plus Android App Link / custom scheme (`velora://auth/callback`) for session handoff. |
| `AudioEngine` (Web Audio + `HTMLAudioElement`) | Plays cleanly while WebView is in foreground, **but Android suspends JS timers and Web Audio when screen turns off or app is backgrounded**. | Replace/augment `BrowserAudioBackend` in `src/audio/backends/` with a `CapacitorNativeAudioBackend` backed by Kotlin **AndroidX Media3 (`ExoPlayer`) + `MediaSessionService`** (foreground service). |
| Offline IndexedDB Vault | Works inside WebView up to browser storage quota, but OS cache cleanup can evict WebView data under extreme disk pressure. | Implement native storage adapter using `@capacitor/filesystem` (`Directory.Data`) for durable lossless FLAC/WAV user vaults. |

---

## 2. Shared Code vs. Platform Bridge Boundary (`src/platform/`)

All shared business logic (`src/audio/`, `src/music/`, `src/repositories/`, `src/services/`, `src/context/`) remains **100% platform-agnostic**, delegating OS-specific interactions through `src/platform/`:

1. **`src/platform/platformRuntime.ts` (`detectPlatformRuntime`)**
   - Detects `web` vs `pwa-standalone` vs `capacitor-android` vs `capacitor-ios` without bundling `@capacitor/core` yet.
   - Publishes an honest `capabilities` matrix distinguishing `supported`, `partial` (browser limitation), and native Android targets (`Media3`, `AudioManager`, `@capacitor/app`, `@capacitor/share`, `@capacitor/filesystem`).
2. **`src/platform/mediaSessionBridge.ts`**
   - Wired directly into `PlayerContext.tsx`.
   - Publishes live track title, artist, album, absolute artwork URL (`MediaMetadata`), `playbackState`, and bounded `setPositionState` (`position <= duration` guard).
   - Binds hardware/lock-screen/Bluetooth AVRCP transport handlers (`play`, `pause`, `nexttrack`, `previoustrack`, `seekto`, `seekforward`, `seekbackward`, `stop`) cleanly with leak-free cleanup.
3. **`src/platform/navigationBridge.ts`**
   - Wired in `App.tsx` with ordered overlay priorities (`ContextMenu: 50` -> `PlaylistModal: 45` -> `AudioInfo: 40` -> `Lyrics: 30` -> `Queue: 20` -> `NowPlayingOverlay: 10`).
   - Ready for `@capacitor/app` `backButton` events so hardware/gesture back dismisses overlays before popping router history.
4. **`src/platform/shareBridge.ts`**
   - Priority chain: Capacitor `Plugins.Share.share` (Android Intent Sheet) -> `navigator.share` (Web Share API) -> `copyTextToClipboard` fallback.
   - Consolidated across `SharePlaylistModal.tsx`, `NowPlayingOverlay.tsx`, `AlbumDetailPage.tsx`, and `ContextMenu.tsx`.
5. **Android PWA Shell (`public/manifest.webmanifest` + `index.html`)**
   - `start_url: "/home"`, `display: "standalone"`, `#121212` background and `<meta name="theme-color" content="#121212">` matching the Phase 07 dark charcoal shell.

---

## 3. Native Android Capabilities Matrix & Requirements (Future Kotlin Phase)

To ship VELORA as a Google Play Store / native Android music app, the following native components are required beyond the current WebView layer:

1. **Foreground Media Service (`MediaSessionService` + `ExoPlayer` / Media3)**:
   - Permissions: `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK`, `POST_NOTIFICATIONS` (Android 13+).
   - True background & screen-off playback for lossless FLAC/WAV/ALAC/MP3 streams and offline files.
2. **Audio Focus & Noisy Audio Handling**:
   - `AudioManager.requestAudioFocus` (duck on navigation prompts, pause on phone calls).
   - `BroadcastReceiver` for `AudioManager.ACTION_AUDIO_BECOMING_NOISY` (auto-pause when Bluetooth/wired headphones disconnect).
3. **Android App Links & Deep Links**:
   - Host `/.well-known/assetlinks.json` on `velora.indians.workers.dev` (once SHA-256 signing fingerprint exists) + `<intent-filter android:autoVerify="true">` for `/auth/callback`, `/playlist/:id`, `/album/:id`, `/track/:id`.
4. **Adaptive Icons & Splash Screen**:
   - Prepare monochrome + `#121212` foreground/background vector drawables (`ic_launcher`, Android 12+ `SplashScreen` API) matching VELORA branding before generating Android resources.
