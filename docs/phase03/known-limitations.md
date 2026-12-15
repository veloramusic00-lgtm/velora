# VELORA Phase 03 — Known Limitations & External Constraints

1. **Browser `User-Agent` Header Restriction on Direct MusicBrainz Requests:** Standard browser `fetch()` prohibits overriding the `User-Agent` header. When deployed, route MusicBrainz lookups through `supabase/functions/metadata-proxy/index.ts` (set via CLI access token) so server-side requests send `User-Agent: VELORA/1.0 (https://velora.audio)`.
2. **AcoustID Fingerprinting Requires API Key & Chromaprint Binary:** Real acoustic fingerprinting requires a developer `ACOUSTID_CLIENT_KEY` secret plus a ~2 MB `fpcalc.wasm` native Chromaprint build. VELORA ships the consent-gated `AcoustIDProvider` adapter and surfaces capability requirements cleanly without bloating the bundle.
3. **Jamendo API Requires Developer `client_id`:** Configure `JAMENDO_CLIENT_ID` as a server-side secret. Never expose it through `VITE_*`. Without it, `JamendoAudioProvider` reports `AUDIO_SOURCE_UNAUTHORIZED` cleanly.
4. **Seeded Catalogue Audio Availability:** Seeded demonstration entries remain metadata-only (`No Audio`) unless paired with a local file, user-owned `user-audio` vault file, or open-licensed external track.
5. **Commercial DRM Platforms Rejected:** Spotify, Apple Music, and YouTube do not authorize raw audio extraction or unrestricted browser downloading and are explicitly excluded.
6. **Hardware / OS Audio Constraints Carried from Phase 02:** Browsers still lack WASAPI Exclusive, ASIO, hardware DAC clock locking, bit-perfect passthrough, and host OS filesystem scanning beyond sandboxed IndexedDB and user file pickers.
