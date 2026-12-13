# VELORA

VELORA is an audiophile-focused, open-music and personal-library application built with React, Vite, Supabase and Capacitor. It combines real provider search, metadata resolution, local audio import, offline playback, audio diagnostics and Android Media3 playback.

## Features

- Supabase authentication, RLS-protected libraries and private user audio storage
- Progressively ranked open-provider search and automatic source resolution
- MusicBrainz, AcoustID, TheAudioDB, Jamendo and Cover Art Archive metadata
- LRCLIB plain and synchronized lyrics
- Browser and Android offline playback
- Android Media3 playback, MediaSession controls and persistent native queues
- Storage Access Framework local music import
- Android app-scoped download storage and download task recovery
- Audiophile quality evidence, Purist Mode, EQ and DSP
- Personalized listening recommendations based on real listener activity

## Technology

- React 19, TypeScript, Vite
- Supabase Auth, Postgres, Storage and Edge Functions
- Capacitor 8
- Android Media3/ExoPlayer
- AndroidX MediaSession and Android DownloadManager
- IndexedDB browser offline storage
- Vitest and Testing Library

## Local development

```bash
npm ci
npm run dev
```

Create `.env.local` from `.env.example` and provide only public environment values. Never place a Supabase service-role key or private credential in Vite environment variables.

Common commands:

```bash
npm run build
npm run lint
npx vitest run
npx cap sync android
```

## Supabase setup

1. Create a Supabase project.
2. Apply migrations under `supabase/migrations` in filename order.
3. Configure Storage buckets as described by the migration scripts.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. Deploy required functions under `supabase/functions`.

The database relies on Row Level Security. Personal audio should use signed URLs and owned-storage paths. Do not use or expose a service-role key in the frontend or Android application.

## Provider configuration

Provider behavior is configured through the existing Supabase client and optional environment settings. Jamendo downloads are permitted only when the provider reports `audiodownload_allowed`. External URLs are validated before playback or download.

Supported metadata infrastructure includes MusicBrainz, AcoustID, TheAudioDB, LRCLIB and Cover Art Archive. Provider credentials and proxy configuration remain server-side.

## Android setup

Requirements:

- Android Studio with a recent Android SDK
- JDK compatible with the installed Gradle/Android Gradle Plugin
- an Android device or emulator

```bash
npm run android:sync
npm run android:open
npm run android:build
```

Native sources live under `android/app/src/main/java/music/velora/android`. The app registers:

- `VeloraPlaybackPlugin` with Media3/ExoPlayer
- `VeloraLocalLibraryPlugin` with Storage Access Framework
- `VeloraDownloadsPlugin` with Android DownloadManager
- `VeloraDevicePlugin` for discovered Android audio outputs

Bluetooth permissions are requested only when the user opens device discovery. Android controls active system routing; VELORA does not claim arbitrary device switching or exclusive DAC control.

## Storage architecture

- Browser: IndexedDB offline assets and chunked persistence
- Android: app-scoped external Music storage with DownloadManager records
- Local music: persistent SAF `content://` permissions and native metadata indexing
- Cloud: Supabase private storage and signed URLs

Removing an offline copy removes VELORA's copy; it does not delete an original user file.

## Native playback architecture

React resolves a track through `AudioSourceResolver`, synchronizes queue payloads to the native bridge and delegates playback to Media3. MediaSession integration provides background and lock-screen controls. Native source failures trigger the existing strict identity-aware failover logic.

## Testing

```bash
npx vitest run
npm run build
npm run lint
```

Android unit tests:

```bash
cd android
./gradlew test
./gradlew assembleDebug
```

Mocked provider and native bridge tests are part of the Vitest suite. Live provider and physical Android behavior require configured credentials and a real device.

## Deployment

The frontend is deployable to the existing Cloudflare/Vite environment:

```bash
npm run build
npx wrangler deploy
```

Do not deploy or push automatically. Review environment configuration and Supabase migrations before production changes.

## Known limitations

- Audio format support depends on the installed Android device and Media3 decoders.
- Android DownloadManager does not expose a general pause/resume API; interrupted downloads are retried or restarted from persisted state.
- Android may expose output devices but does not guarantee arbitrary per-device switching.
- USB and Bluetooth routing, sample rate and direct DAC verification require a real device.
- Live external provider availability and credentials cannot be verified without network access and provider configuration.
