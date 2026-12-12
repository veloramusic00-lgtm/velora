# VELORA Phase 07: Spotify Android Design System

## 1. Colour Palette & Semantic Tokens (`src/styles/spotify-design-tokens.css`)
- **Primary Background**: `--v-bg: #121212` (near black)
- **Secondary / Sidebar Background**: `--v-bg-secondary: #000000`
- **Card & Surface**: `--v-surface: #181818`, `--v-surface-card: #1a1a1a`
- **Elevated / Bottom Sheet / Quick Tile**: `--v-surface-elevated: #282828`, `--v-surface-hover: #2a2a2a`, `--v-surface-pressed: #333333`
- **Primary Text**: `--v-text-primary: #ffffff`
- **Secondary / Muted Text**: `--v-text-secondary: #b3b3b3`, `--v-text-muted: #a7a7a7`, `--v-text-disabled: #6a6a6a`
- **Accent**: `--v-accent: #1db954`, `--v-accent-hover: #1ed760`, `--v-accent-pressed: #169c46` (with `#000000` foreground text on active pills & primary buttons for high contrast)
- **Semantic Status**: `--v-success: #1ed760`, `--v-warning: #ffa42b`, `--v-error: #f15e6c`, `--v-info: #509bf5`
- **Alternate Themes Preserved**: `velora-crimson` and `ember-glass` remain selectable in `SettingsPage` (`Appearance`) via `ThemeContext`.

## 2. Typography & Spacing Tokens
- **Screen horizontal padding**: `--sp-screen-px: 16px`
- **Section vertical gap**: `--sp-section-gap: 24px`
- **Quick-access grid gap**: `--sp-grid-gap: 8px`
- **Carousel card gap**: `--sp-card-gap: 14px`
- **Track row minimum height**: `--sp-row-h: 56px`
- **Bottom navigation height**: `--sp-bottom-nav-h: 60px` (+ `env(safe-area-inset-bottom)`)
- **Mini player height**: `--sp-mini-player-h: 58px`
- **Bottom sheet top radius**: `--sp-sheet-radius: 16px`

## 3. Shared Component Primitives
- `BottomSheet.tsx` & `ProgressSlider.tsx` in `src/components/spotify-ui/`
- Refactored `HomeHeader`, `DiscoveryFilters`, `MediaCard` (`AlbumCard`, `ArtistCard`, `PlaylistCard`, `GenreCard`), `PlaylistRow`, `FeaturedCollectionCard`, `ContextMenu`, `MobileNavigation`, `MobileMiniPlayer`, and `NowPlayingOverlay`.
