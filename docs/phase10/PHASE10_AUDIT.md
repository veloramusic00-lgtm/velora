# VELORA Phase 10 — Complete Application, Audio, Database & Security Audit

**Audit Date:** 2026-12-12  
**Audited Commit:** `a151133` (branch `master`)  
**Production URL:** `https://velora.veloramusic00.workers.dev`  
**Supabase Project:** `zbeegacjlvuqgrttutol`  

This audit inspected all 186 files under `src/`, all migrations and Edge Functions under `supabase/`, Cloudflare static/security headers (`public/_headers`, `wrangler.jsonc`), and live PostgreSQL schemas, RLS policies, triggers, RPCs, and security advisors (`npm audit` returned `0` vulnerabilities).

---

## 1. Feature & Readiness Matrix (All 25 Audited Areas)

| Feature Area | Works | Backend | Refresh Persists | Auth User | Guest User | Mobile | Loading | Error | Empty | Feedback | Highest Priority |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1. Home (`/home`) | Partial | Yes (Audius + Supabase) | Partial (`externalOpenTracks` ephemeral) | Yes | Yes | Yes | Yes | Yes | Yes | Yes | P2 (`DiscoveryFilters` don't filter track lists) |
| 2. Explore (`/explore`, `/genres`, `/genre/:id`, `/trending`, `/new-releases`) | Partial | Yes | Partial | Yes | Yes | Partial (`GenreCard` contrast) | Yes | Partial (silent error in `GenreDetail` / `CollectionList`) | Yes | Yes | P2 |
| 3. Search (`/search`) | Partial | Yes (MB + IA + Audius) | Partial (`recentSearches` synced) | Yes | Yes | Yes | Partial | **Gap** (`externalError` hidden when 0 local hits; ISRC search `null`) | Yes | Yes | P1 |
| 4. Library (`/library`, `/library/liked`) | Partial | Yes | Yes | Yes | Yes (isolated leak on sign-out) | Yes | Yes | Yes | Yes | Partial (`viewMode` stale; invalid `?tab=` blank) | P0 (Sign-out PII leak) |
| 5–6. Playlists & Detail (`/playlist/:id`) | Partial | Yes | Yes | Yes | Partial (`canEdit` true on `!isAuthenticated`) | Partial (<36px reorder btns) | Yes | Yes | Partial (Add Tracks modal missing empty state) | Partial (No delete confirmation; toasts behind modal) | P1 |
| 7–9. Album / Artist / Track Details | Partial | Partial (catalog DB + live open) | Partial | Yes | Yes | Yes | Yes | Yes | Yes | Yes | P2 (`artist-unknown` broken link) |
| 10. Downloads (`/downloads`) | Partial | Yes (`download_tasks` + IndexedDB) | Yes | Yes | Yes | Partial (360px row wrapping) | Yes | Partial (legacy vs V2 split; ID3v2 >256KB bug; WebM missing) | Yes | Yes | P1 |
| 11. Local Music (`/local-music`) | Partial | Partial (Vault uploads vanish on reload; `local-*` leaks to public `tracks`) | **Session-only** (Web file handles; vault broken on reload) | Partial | Yes | Partial (`webkitdirectory`) | Yes | **Gap** (`handleIdentify` swallows errors) | Yes | Yes | P1 |
| 12–14. Audio Centre, EQ & Listening Test (`/audio`) | Yes | Partial (`eqState` synced; DSP/Viz local) | Yes | Partial | Yes | Partial (small slider/btn targets) | Yes | Yes | N/A | Yes | P1 (`browser-standard` bypass / 10-band restore bug) |
| 15. Acquisition (`/acquire`) | Partial | Yes | Yes | Yes | Yes | Partial (custom dialog missing Esc/focus trap) | Yes | **Gap** (`handleSearch` missing catch) | Yes | Yes | P1 |
| 16–18. Profile, Settings & Auth (`/profile`, `/settings`, `/auth`, `/auth/callback`, `/reset-password`) | Partial | Yes | Yes | Partial (double PKCE exchange on callback) | Yes | Partial (`SettingsPage` nowrap) | Partial (`AuthCallbackPage` hangs w/o params) | Yes | Partial | Partial (Quality enum mismatch; 3 unwired settings) | P1 |
| 19. Notifications (`HomeHeader`) | Yes | Local-only | Yes (leaks across sign-out) | Partial | Yes | Yes | N/A | N/A | Yes | Yes | P2 |
| 20–21. Now Playing & Queue | Partial | Yes | Partial (`MobileMiniPlayer` hidden on reload) | Yes | Yes | Partial (swipe vs scroll collision) | Partial (`animate-spin` undefined) | Yes | Yes | Partial (`inspectedTrackId` stale; Next skips broken on Repeat One) | P0 (Crossfade deck swap) |
| 22–23. Context Menus & Sharing | Partial | Yes (share links + `get_shared_playlist`) | Yes | Yes | Yes | Yes | N/A | Yes | N/A | Partial (toasts behind native `<dialog>`) | P1 |
| 24–25. Desktop & Mobile Navigation | Yes | N/A | Yes | Yes | Yes | Yes (minor active state gaps on secondary routes) | N/A | N/A | N/A | Yes | P3 |

---

## 2. Prioritized Findings Register (P0 – P3)

### P0 — Critical Security, Data Isolation & Playback Integrity Issues
1. **P0-1: Sign-Out Data Leak & Cross-Account Guest Contamination (`PlayerContext.tsx`, `AppStateContext.tsx`)**  
   Guest `localStorage` persistence `useEffect` hooks run before the sign-out cleanup `useEffect` hooks. When `signOut()` sets `isAuthenticated = false`, private cloud profile/email, playlists, liked tracks, history, EQ, follows, saved albums, pinned playlists, and recent searches are written to guest `localStorage` and immediately read back into guest/next-user state.
2. **P0-2: Crossfade Fails to Swap Active Deck & Abruptly Cuts Off / Jumps Tracks (`AudioEngine.ts`, `AudioProcessingGraph.ts`, `PlayerContext.tsx`)**  
   Crossfade begins playing `standbyDeck` without swapping `activeDeck`/`standbyDeck`, advancing `QueueManager`, or syncing `state.trackId`; EOF on the fading `activeDeck` triggers `nextTrack()` mid-song on `standbyDeck`. Additionally, `browser-standard` `setDeckGain` snaps volume instantaneously (`element.volume = clampGain(gain)`).

### P1 — Major Broken Functionality, Persistence Gaps & Security Hardening
3. **P1-1: Supabase Trigger `handle_new_user()` Inserts Legacy Demo Defaults** (`spotify-android` theme replaced by `'velora-crimson'`; `defaultQualityPreference: 'High Resolution (Demo)'`; `demoAudioSynthEnabled: true`).
4. **P1-2: `upsert_open_track_record` RPC & Public Catalog Exposure of User Local Tracks**  
   `upsert_open_track_record` is executable by `anon` (`get_advisors`), forces `download_eligible = true` for stream-only Audius items, allows overwriting curated slugs via `ON CONFLICT (slug) DO UPDATE`, and `resolveOrEnsureTrackUuid` inserts private `local-*` files into publicly `SELECT`able `public.tracks`. Meanwhile `uploadLocalTrackToCloud` never links `track_id` or reloads user Vault tracks after refresh.
5. **P1-3: `metadata-proxy` Open Relay Risk (`supabase/functions/metadata-proxy/index.ts`)**  
   Uses wildcard `Access-Control-Allow-Origin: *` and zero auth/origin restriction, exposing `ACOUSTID_CLIENT_KEY` / `JAMENDO_CLIENT_ID` quotas and unsynchronized per-isolate MusicBrainz throttling.
6. **P1-4: Double PKCE Exchange & Hang in `AuthCallbackPage.tsx`**  
   Calling `exchangeCodeForSession(code)` manually when `supabase-js` already runs `detectSessionInUrl: true` (`flowType: 'pkce'`) consumes single-use codes twice and triggers spurious failures; missing `?code` / `?error` traps the UI in `"Completing Sign-In..."`.
7. **P1-5: `AudioEngine` Shuffle Mismatch, Load Races, ReplayGain Race, Expired Signed URL Refresh & `browser-standard` Bypass**  
   - `QueueManager.peekNextTrackId()` returns `candidates[0]` instead of the shuffled track that `advanceNext()` picks; `prevTrack()` uses `> 4s` instead of `> 3s`; manual `nextTrack` fails to skip past `repeat === 'one'`.
   - Async source resolution & async `localFile` ReplayGain reads lack generation guards, risking out-of-order track/gain overwrites.
   - `attachAccessibleAudioAssetsToTracks` omits `storageBucket` and `storagePath` (`source_key`), preventing signed URL refresh on expiry, and `AudioEngine` has no mid-stream signed-URL recovery.
   - `AudioProcessingGraph` wipes 10-band EQ on `browser-standard` without restoring it on switch back, `PlayerContext` re-applies EQ during `browser-standard`, and `LocalImporterService` + `AudioSourceManager` allocate duplicate `URL.createObjectURL` handles.
8. **P1-6: `MusicSearchEngine` Ignores ISRC & `SearchPage` Hides External Errors When Local Hits = 0**  
   `executeCatalogueSearch` passes `isrc: null` instead of `track.isrc ?? null`; `SearchPage` nests `externalError` inside the non-empty branch, hides errors when both providers reject in `Promise.allSettled`, omits `AudiusAudioProvider` from `searchExternalOpenAudio`, and retains stale `mbArtworkById`.
9. **P1-7: Playlist Track Removal/Reorder Bugs, Cloud Settings Race & Value Mismatches**  
   - `removeTrackFromPlaylist` ignores `extraTrackUuidRef`, silently skipping DB deletion for freshly added Audius/IA tracks; `createDbPlaylist` leaves orphan rows on track-insert failure.
   - `settings.repository.ts` hydrates legacy `'High Resolution (Demo)'` / `'Lossless (Demo)'` mismatching `SettingsPage` options; `defaultQualityPreference`, `maxDemoCacheMb` warning, and `wifiOnlyPreference` are unwired; cloud `remotePlaybackSnapshot` hydration can trigger a premature `saveUserSettingsToDb` overwrite on login; `migration.service.ts` passes empty `existingDbSourceLocalIds`.
10. **P1-8: `DownloadValidator` Rejects Valid MP3s with >256KB Art & WebM/Opus; Split DownloadManager vs OfflineManager**  
    - 256 KB header slice fails when ID3v2 art exceeds 256 KB; WebM/EBML signature parser missing.
    - `DownloadManager` lacks pre-download duplicate/quota checks, HTTP 416 safeguard at 100%, and pause `bytesReceived` flush; `OfflineManager.downloadAuthorizedTrack` bypasses SHA-256 verification.
11. **P1-9: Stale `inspectedTrackId`, Toasts Hidden Behind `<dialog>`, Swallowed Errors & Dialog Accessibility**  
    - `DesktopBottomPlayer` & `NowPlayingOverlay` open Lyrics/AudioInfo without clearing `inspectedTrackId`.
    - Native `showModal()` places `<dialog>` above `.v-toast-region`.
    - `LocalMusicPage.handleIdentify` & `AcquisitionPage.handleSearch` lack `catch` error handling; `AcquisitionPage`, `NowPlayingOverlay`, `BottomSheet`, and `ContextMenu` lack focus traps / arrow navigation / Esc support.

### P2 — Medium Usability, State, Performance & Security Defense-in-Depth Issues
- **P2-1**: Protocol-relative `//evil.com` accepted in URL/redirect validators (`AudioSourceManager`, `metadataValidator`, `AuthCallbackPage`, `auth.ts`).
- **P2-2**: Missing CSP & HSTS headers in `public/_headers`.
- **P2-3**: `HomePage` `DiscoveryFilters` do not filter tracks; `MobileMiniPlayer` hidden after refresh (`hasActiveSession = false`); `/now-playing` missing `document.title` and opens empty overlay when `currentTrack === null`.
- **P2-4**: `PlaylistDetailPage` allows unauthenticated `canEdit` and lacks Delete/Clear History confirmations and empty-state in Add Songs modal; `AlbumDetailPage` links broken `'artist-unknown'`.
- **P2-5**: Performance hotspots — `SpectrumVisualizer` per-frame `getComputedStyle`, `AudioProcessingGraph` per-tick `Uint8Array`, `DownloadPersistence`/`OfflineDatabase` repeated DB open/close, `PlayerContext` unmemoized value & per-render `detectAvailableBackends()`.
- **P2-6**: Missing `.animate-spin` CSS keyframes, reduced-motion coverage gaps, `GenreCard` WCAG AA contrast fail, `SettingsPage` 360px flex-wrap overflow, `DialogModal` duplicate `<h1>`, long-press/click overlap in `TrackRow`, `NowPlaying` vertical swipe vs scroll conflict, `InternetArchiveAudioProvider` Lucene escaping.

### P3 — Minor Polish & Dead Code Cleanup
- Touch targets `< 36px` on mobile controls (`OnboardingPage`, `SearchPage`, `LibraryPage`, `PlaylistDetailPage`, `DownloadsPage`, `EqualizerPanel`, `SettingsPage`, `DesktopBottomPlayer`, `QueuePanel`, `ToastRegion`).
- Hardcoded dark hex strings instead of theme variables (`NowPlayingOverlay`, `LibraryPage`, `MobileMiniPlayer`), `"Save Name"` & `"PLAYING FROM ALBUM"` copy inaccuracies, hidden file `<input>` `aria-label`, `ContextMenu` Lyrics icon (`Mic2`).
- Unused files: `src/components/music/FeaturedCollectionCard.tsx`, `src/App.css`, `src/index.css`.
