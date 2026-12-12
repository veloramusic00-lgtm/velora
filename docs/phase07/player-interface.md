# Phase 07: Mini Player, Full-Screen Player, Queue & Lyrics

## 1. Mini Player (`MobileMiniPlayer.tsx`)
- Floats at `bottom: calc(64px + env(safe-area-inset-bottom, 0px))`, `8px` side margins, `8px` border radius, `58px` height.
- Displays `42×42px` `4px`-rounded square artwork, 1-line title, artist / buffering / unavailable-asset status, quick Heart/Like toggle, Play/Pause button, and a `2px` bottom-edge progress indicator.
- Supports horizontal swipe left/right to skip next/previous tracks and tap to expand Full-Screen Now Playing.

## 2. Full-Screen Now Playing (`NowPlayingOverlay.tsx`)
- Artwork-blurred dark vertical gradient fading into `#121212`.
- **Top Bar**: Down-chevron (`Minimise Now Playing`), `"PLAYING FROM ALBUM"` + clickable album link, and `⋮` menu (Audio Quality Details, Equalizer & DSP, Spectrum & A–B Loop strip toggle, Playback Speed, Track Page).
- **Center**: Large centered `1:1` square artwork (`borderRadius: 10px`), track title + clickable artist + quality badge + Heart button.
- **Controls**: Seekable `ProgressSlider` with tabular elapsed/remaining timestamps, 5-button transport row (`Shuffle`, `SkipBack`, white `64px` circular `Play/Pause`, `SkipForward`, `Repeat`), and bottom action bar (`Output Device`, `Share track`, `Lyrics`, `Queue`).
- **Gestures**: Swipe down to dismiss, swipe up to open queue, swipe left/right to change tracks.
