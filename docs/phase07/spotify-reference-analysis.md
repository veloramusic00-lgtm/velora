# Phase 07: Spotify Android Reference Analysis & Repository Inventory

## 1. Reference Environment & Limitation Disclosure
- **Device / APK Check**: `adb devices` was checked in this Windows development environment (`adb` is not installed / no physical Android device or Android emulator with Spotify installed is attached).
- **Reference Basis**: Because a live Spotify Android binary/emulator is unavailable in this workspace, exact pixel measurements are **not** claimed as device-measured. All layout proportions, color hierarchy, typography roles, navigation structure, and interaction patterns below are derived from publicly observable Spotify Android UI references and standard Android Material / Spotify design conventions, adapted cleanly to VELORA's existing web architecture and legal original assets.

---

## 2. Screen-by-Screen Visual & Interaction Analysis (Spotify Android)

### 2.1 Primary Navigation (Bottom Navigation Bar)
- **Structure**: Persistent bottom navigation bar pinned above `env(safe-area-inset-bottom)` across primary routes (`/home`, `/search`, `/library`, `/explore`, `/acquire`, `/downloads`, `/audio`, `/settings`, detail pages).
- **Destinations**: 3 core primary tabs matching Spotify Android:
  1. **Home** (`/home`)
  2. **Search** (`/search`)
  3. **Your Library** (`/library`)
  *(With Audio Centre, Acquire, Downloads, Local Music, Explore, Settings, and Profile seamlessly reachable from Library filters, Home header shortcuts, Now Playing bottom bar, and Desktop sidebar so zero existing VELORA routes are lost.)*
- **Visual Style**: Dark translucent gradient / `#121212` bar (not a floating crimson pill), crisp `22–24px` outline/filled icons, `11px` concise labels underneath, solid `#FFFFFF` active state, `#B3B3B3` inactive state.

### 2.2 Android Home Screen (`/home`)
- **Top Header**: Compact row (`~56px`) with user avatar (navigates to `/profile`), personalized greeting (`Hi, Alexander` / time greeting) + quick filter/action buttons (Notifications/Explore/Settings), followed immediately by horizontal scrollable **Filter Chips** (`All`, `Popular`, `Trending`, `New Release`, `Music`, `Playlists`, `Albums`, `Artists`) using pill capsules (`#2A2A2A` default, `#1ED760` / `#1DB954` active with dark text `#000000`).
- **2-Column Quick-Access Shortcuts Grid**: Dense 2-column grid of compact horizontal cards (`48–56px` height, `4px` border radius, `8px` gap) featuring square thumbnail artwork on the left and 1–2 line bold title on `#2A2A2A` / `#242424` charcoal surface for one-tap resumption (Liked Songs, Top Trending / Fock fest 2025, Top Playlists, Recently Played).
- **Content Carousels**: Vertically stacked sections with bold `20–22px` section headings + `See All` links and horizontally snapping card carousels (`148–164px` square album/playlist cards, circular artist cards):
  - Recently Played
  - Top Trending & Featured
  - Top Playlists
  - Popular Hindi Music & Popular English Music
  - Made For You / Based on Your Listening
  - New Releases & Recently Added
  - Recommended Artists & Browse Genres

### 2.3 Search Screen (`/search`)
- **Search Landing**:
  - Header with user avatar + `Search` (`24px` bold) + quick Audio/Acquire shortcut.
  - High-contrast rounded search input bar (`#FFFFFF` / high-contrast surface with dark `#121212` icon & placeholder `"What do you want to listen to?"` + clear `X` button on mobile, consistent focus ring).
  - **Browse All / Categories Grid**: 2-column vibrant colored cards (`aspect-ratio` ~`1.65:1` or `96–104px` height, `8px` radius, bold white title top-left, rotated `25deg` square artwork peeking at bottom-right).
- **Active Search**:
  - Recent searches chips/rows with individual clear + `"Clear recent searches"`.
  - Horizontal filter tabs (`All`, `Songs`, `Artists`, `Albums`, `Playlists`, `Local`).
  - Live debounced search preserving VELORA's Devanagari & Romanized Hindi search + MusicBrainz / Open Audio external discovery trigger.

### 2.4 Your Library (`/library`)
- **Header**: User avatar + `Your Library` (`24px` bold) + `+` (Create playlist) & Search toggle icon on right.
- **Filter Chips**: Horizontal scrollable pills (`All`, `Playlists`, `Songs`, `Albums`, `Artists`, `Downloads`, `Local`).
- **Sort & View Bar**: Sort trigger (`Recent`, `Title`, `Artist`) opening a bottom sheet on mobile, paired with List / Grid view toggle.
- **Items**:
  - **Liked Songs** pinned gradient tile (`linear-gradient(135deg, #450af5, #8e8ee5)` or VELORA emerald-charcoal accent) with liked count.
  - Square thumbnails (`56–64px` list / `1:1` grid) for playlists & albums; **circular** avatars for artists; green download badge icon & pin indicator when applicable; long-press / `⋮` overflow sheet.

### 2.5 Mini Player
- **Placement**: Floats cleanly directly above the Bottom Navigation Bar (`bottom: calc(64px + env(safe-area-inset-bottom))`), `8px` horizontal margin, `8px` border radius, `~58–62px` height.
- **Visuals**: Dynamic artwork-tinted dark charcoal background (`#242424` / subtle album tint), `42px` rounded-4px square artwork on left, track title (`13.5px` medium-semibold) + artist/status subtitle (`12px` `#B3B3B3`), right-side Heart/Device indicator + Play/Pause icon button, and a slim `2px` progress bar along the bottom edge.
- **Interaction**: Tapping anywhere on the track info opens full-screen Now Playing; zero layout jump when active/hidden.

### 2.6 Full-Screen Now Playing
- **Background**: Dynamic vertical gradient derived from the track/artwork palette fading down into `#121212`.
- **Top Header**: Down-chevron collapse button (`ChevronDown`), centered `"PLAYING FROM"` label + source/album title, right `⋮` more options button.
- **Artwork**: Large centered square artwork (`rounded-lg` / `8px` radius, clean `1:1` aspect ratio, optional audio-reactive spectrum/orbit toggle for audiophile mode without hiding standard Spotify layout).
- **Track Info Row**: Bold `22px` track title + `15px` `#B3B3B3` artist link on left, Heart/Save icon button + Quality badge on right.
- **Progress**: Full-width seekable slider with crisp white track/thumb and tabular timestamps (`0:00` / `4:05`) below.
- **Transport Controls**: 5-button row — Shuffle, Previous, large `64px` white circular Play/Pause icon button (`#FFFFFF` bg, `#000000` icon), Next, Repeat.
- **Bottom Bar**: Connect/Output Device button on left, Share + Queue + Lyrics + Audio Centre EQ shortcuts cleanly arranged.
- **Gestures**: Swipe down to dismiss, swipe left/right on artwork area to skip next/previous track.

### 2.7 Playlist, Album & Artist Details
- **Playlist & Album Detail**: Artwork-tinted top gradient fading to `#121212`, large centered `~200–220px` square artwork, bold title, description/year/type metadata, creator/artist attribution, action bar (Heart/Save + Download + Share + `⋮` on left; Shuffle + large `48–54px` `#1DB954` green circular Play/Pause button on right), compact numbered/artwork track rows.
- **Artist Detail**: Full-bleed hero image with bottom dark gradient, bold artist headline, honest catalog track/album counts (no fabricated monthly listeners), `Follow` pill button + `⋮` + Shuffle + green Play FAB, `Popular` track rows, `Discography` (Albums & Singles), `Related Artists`.

### 2.8 Context Menus, Bottom Sheets, Queue, Lyrics, Profile & Settings
- **Mobile Bottom Sheets**: `#282828` surface, `16px` top border radius, centered `36×4px` drag handle, backdrop overlay (`rgba(0,0,0,0.6)`), Escape / backdrop-click / Close button dismissal. Used for Track Overflow Menu, Sort Sheet, Playlist/Album/Artist Overflow, Share Sheet, Add to Playlist, and Create Playlist.
- **Queue & Lyrics**: Queue shows `Now Playing` card + `Next in Queue` with remove/reorder/clear; Lyrics uses a vibrant tinted reader view with timed highlighting when synced timestamps exist and honest static display otherwise.
- **Profile & Settings**: Grouped `#121212` list sections (`Account`, `Audio Quality`, `Playback & DSP`, `Downloads & Storage`, `Appearance`, `Account Actions`), preserving all real Supabase & AudioEngine controls including VELORA Crimson and Ember Glass alternate themes.

---

## 3. Existing VELORA Component Inventory & Migration Plan

| Subsystem | Existing Files | Action in Phase 07 |
|---|---|---|
| **Design Tokens & CSS** | `src/styles/tokens.css`, `src/styles/components.css`, `src/styles/global.css`, `src/context/ThemeContext.tsx` | Add `spotify-design-tokens.css`, `spotify-components.css`, `spotify-mobile.css`; make Spotify Android dark (`#121212` / `#1DB954`) default while retaining `velora-crimson` & `ember-glass` theme switches |
| **Navigation & Shell** | `src/App.tsx`, `src/components/navigation/MobileNavigation.tsx`, `src/components/navigation/DesktopSidebar.tsx` | Refactor `MobileNavigation` to Spotify Android 3-tab bottom bar (`Home`, `Search`, `Your Library`); refine `DesktopSidebar` & `AppShell` safe areas |
| **Shared Spotify UI Kit** | `src/components/music/*`, `src/components/ui/*` | Refactor `HomeHeader`, `DiscoveryFilters`, `MediaCard`, `TrackRow`, `PlaylistRow`, `ContextMenu`, `DialogModal`, `Skeletons`; add `BottomSheet.tsx` & `ProgressSlider.tsx` |
| **Players & Overlays** | `src/components/player/MobileMiniPlayer.tsx`, `NowPlayingOverlay.tsx`, `DesktopBottomPlayer.tsx`, `QueuePanel.tsx`, `LyricsPanel.tsx` | Redesign `MobileMiniPlayer` (above bottom nav, 2px progress, square art), `NowPlayingOverlay` (Spotify Android gradient, square art, white Play FAB, swipe gestures), `QueuePanel`, `LyricsPanel` |
| **Core Pages** | `HomePage.tsx`, `SearchPage.tsx`, `LibraryPage.tsx`, `LikedSongsPage.tsx`, `PlaylistDetailPage.tsx`, `AlbumDetailPage.tsx`, `ArtistDetailPage.tsx`, `TrackDetailPage.tsx` | Full Spotify Android layout transformation preserving all existing Supabase/catalog/AudioEngine hooks and accessible test contracts |
| **Secondary & Utility Pages** | `ExplorePage.tsx`, `AcquisitionPage.tsx`, `DownloadsPage.tsx`, `LocalMusicPage.tsx`, `HistoryPage.tsx`, `AudioCentrePage.tsx`, `ProfilePage.tsx`, `SettingsPage.tsx`, `AuthPage.tsx`, `OnboardingPage.tsx` | Harmonize all pages with Spotify Android dark surface tokens, mobile-first spacing, headers, and touch targets |
| **Unchanged Core Infrastructure** | `src/audio/*`, `src/music/*`, `src/repositories/*`, `src/lib/supabase/*`, `src/context/AuthContext.tsx`, `AppStateContext.tsx`, `PlayerContext.tsx` | Preserved intact (zero audio/backend regressions) |
