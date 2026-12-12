# Phase 07: Known Limitations & Reference Disclosure

1. **No Live Spotify Android Device / Emulator Reference**: `adb` and a physical/emulated Android device running Spotify were unavailable in this Windows workspace (`adb devices` failed / not installed). Consequently, visual alignment is calibrated from publicly observable Spotify Android UI references rather than side-by-side device pixel telemetry.
2. **Browser Audio & Hardware Constraints**: Web Audio DSP, OS mixer resampling, and browser output-device restrictions remain unchanged from Phases 02–06.
3. **Catalog Demonstration Assets**: Seeded catalog demonstration tracks without attached audio assets continue to display honest `No audio source` notices rather than fabricated audio.
4. **Supabase Auth Plan & Vercel CLI Auth**: Previously documented Phase 06 external gates (Supabase Pro plan required for Leaked Password Protection; local `vercel login` required to push the first Vercel production deployment) remain unchanged.
