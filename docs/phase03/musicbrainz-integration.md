# VELORA Phase 03 — MusicBrainz & Server Proxy Integration

## Client Implementation (`MusicBrainzProvider.ts`)
- Base API: `https://musicbrainz.org/ws/2` with `?fmt=json`.
- Supported operations: `lookupRecording`, `lookupRelease`, `lookupReleaseGroup`, `lookupArtist`, `lookupByIsrc`, `searchRecordings`, `searchReleases`.
- Rate limiting: `RateLimitedScheduler` spaces consecutive dispatches by `>= 1050 ms` and backs off exponentially on HTTP `429`/`503`.
- Edition Safety: Recording titles containing edition cues (`Remastered`, `Live`, `Acoustic`, `Radio Edit`) are preserved separately and penalized during matching if they differ from the queried edition.

## Optional Server Proxy (`supabase/functions/metadata-proxy/index.ts`)
- Because browsers forbid setting a custom HTTP `User-Agent` header in client `fetch()`, `metadata-proxy` injects compliant `User-Agent: VELORA/1.0 (https://velora.audio)` server-side alongside optional secret-gated calls to `ACOUSTID_CLIENT_KEY` and `JAMENDO_CLIENT_ID`.
- Note: Edge Function code is committed at `supabase/functions/metadata-proxy/index.ts` and ready for `supabase functions deploy metadata-proxy` via Supabase CLI access token; the client `MusicBrainzProvider` continues functioning natively via CORS-enabled HTTPS `GET` endpoints cleanly.
