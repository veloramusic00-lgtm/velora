# Phase 07: Mobile Navigation & Android Safe Areas

## 1. Persistent Bottom Navigation Bar (`MobileNavigation.tsx`)
- **Structure**: 3-column fixed bottom bar (`sp-bottom-nav`) anchored above `env(safe-area-inset-bottom, 0px)` on mobile (`< 768px`):
  1. **Home** (`/home`, plus `/explore`, `/genre/*`, `/trending`, `/new-releases`)
  2. **Search** (`/search`)
  3. **Your Library** (`/library`, plus `/playlist/*`, `/album/*`, `/artist/*`, `/acquire`, `/downloads`, `/local-music`, `/history`)
- **Visual States**: `#ffffff` bold icon & label when active (`strokeWidth: 2.4`), `#b3b3b3` inactive (`strokeWidth: 1.8`), subtle dark top-fade gradient + blur scrim.

## 2. Safe-Area & Scroll Clearance (`spotify-mobile.css`)
- `.v-shell__content` reserves `calc(136px + env(safe-area-inset-bottom, 0px))` bottom padding on `< 768px` so scrolled track lists and action bars never hide behind the `58px` Mini Player or `60px` Bottom Navigation bar.
- Top headers respect `env(safe-area-inset-top, 0px)` across all primary & detail screens.
- Desktop (`>= 768px`) retains `DesktopSidebar` and `DesktopBottomPlayer` with `.sp-bottom-nav` and `.sp-mini-player` hidden cleanly.
