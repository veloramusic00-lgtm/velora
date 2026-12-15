# VELORA — Phase 01 System Architecture

## Overview
VELORA preserves the approved Crimson / Ember Glass frontend and Web Audio engine while separating client-only playback concerns from Supabase cloud persistence.

## Layer Separation
1. **Presentation Layer (`src/pages/`, `src/components/`):** React UI routes and components preserving approved typography, responsive shells, and ColorOS 7 pill glow interactions.
2. **State Orchestration (`src/context/`, `src/hooks/`):**
   - `ThemeContext`: Visual theme state synced bidirectionally with `user_settings.theme` on authentication.
   - `AuthContext` (`useAuthContext`): Session management (`PKCE` + auto-refresh), email auth, Google OAuth, password recovery, account switching purge, and Edge Function account deletion.
   - `AppStateContext`: Account profile (`profiles`), preferences (`user_settings`), device heartbeat (`user_devices`), and toast/error handling.
   - `PlayerContext`: Local Web Audio synthesis/local-file playback (never persisted per 250ms tick to Postgres) paired with optimistic cloud mutations (`playlists`, `liked_tracks`, `listening_history`, debounced EQ sync).
3. **Repositories (`src/repositories/`):** Encapsulated PostgREST, RPC, and Storage calls separated from React components (`catalog`, `profile`, `playlist`, `library`, `history`, `settings`, `storage`).
4. **Services (`src/services/`):** Controlled `localStorage` -> Supabase migration manager (`migration.service.ts`).
5. **Supabase Infrastructure (`supabase/`):**
   - Versioned SQL migrations (`supabase/migrations/202612110001` through `0005`).
   - Edge Function (`supabase/functions/delete-account/index.ts`) for privileged account + storage removal.

## Data Ownership Matrix
- **PostgreSQL + Storage (`auth.uid()` scoped):** User profile, avatars, playlists, playlist track ordering, liked tracks, listening history, settings/EQ presets, registered web/mobile devices, and custom playlist artwork.
- **Browser Local Only (`localStorage` / Memory):** Active track position (`velora_position_v1`), volume, playback queue, browser file picker `blob:` URLs (`localTracks`), demo download queue, demo output device selector, and guest fallback caches.
