# VELORA Integration Test Report (Journeys A–F)

| Journey | Scope Covered | Verification Mechanism | Status |
|---|---|---|---|
| **A: New User & Auth** | Onboarding -> Home -> SignUp/Login/Recovery validation -> Error normalization -> Session rules | `verify-live-backend.mjs` (live Supabase), `velora.test.tsx`, `phase06Integration.test.tsx` | Verified working (Email confirmation enabled; pre-confirmed login tested via SQL RLS claims) |
| **B: Local Music** | File & Folder import -> Header binary inspection -> Embedded ID3/APIC tags -> SHA-256 duplicate check -> Upsample flag -> Play & Playlist integration | `phase04Acquisition.test.tsx`, Live browser (`/local-music` with real 96kHz/24-bit WAV fixtures) | Verified working |
| **C: Music Discovery** | English, Devanagari (`तुम ही हो`), Romanized Hindi (`Raat Ki Galiyan`), Artist, Album, Track details, Alternate editions, Cover Art Archive fallback | `musicInfrastructure.test.ts`, `phase06Integration.test.tsx`, Live browser (`/search`, `/track/...`) | Verified working |
| **D: Music Acquisition** | Audius Open Protocol HTTP 200 live search, Internet Archive multi-format lookup, license eligibility separation, gated commercial adapters | `phase04Acquisition.test.tsx`, Live browser (`/acquire` live HTTP 200 test) | Verified working |
| **E: Download Recovery** | HTTP `206 Content-Range` resume, `ETag` mismatch clean restart, signed URL expiry refresh, HTML/size/SHA-256 corruption rejection, crash recovery to `paused` | `phase04Acquisition.test.tsx`, `phase06Integration.test.tsx` | Verified working |
| **F: Audiophile Playback** | Real WAV playback, 10-band EQ bypass/presets, Preamp + Limiter, Parametric RBJ filters + SVG curve, ReplayGain Track/Album + clip ceiling, Equal-power crossfade, A–B repeat, 0.5x..2.0x speed, Spectrum & Technical Inspector | `phase05Dsp.test.tsx`, Live browser (`/audio`, `NowPlayingOverlay`, `TechnicalAudioModal`) | Verified working |
