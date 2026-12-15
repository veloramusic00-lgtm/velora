# VELORA Phase 04 — Provider Integration Research & Official Policies

> Historical research snapshot. Provider access, licensing, regional availability, and production approval below were not independently verified in the current audit. Do not treat adapter presence as evidence of authorized/live playback. See [the current acquisition audit](../phase03/genuine-lossless-acquisition-audit.md).

All candidate acquisition providers were audited against official documentation before writing provider adapters.

| Provider | Priority | Official API / Endpoint | Auth Required | Streaming | Downloads | Highest Supported Formats | Licence / Legal Constraints | VELORA Status |
|---|---|---|---|---|---|---|---|---|
| **Local Device Importer** | P0 | W3C File API + Web Directory Picker | Local user gesture | Local `blob:` | Already local | FLAC, WAV, AIFF, ALAC, MP3, AAC, M4A, OGG, Opus | User-owned local media; no unrestricted OS FS scanning | **Implemented & Verified** |
| **Supabase Private Vault** | P0 | `user-audio` Storage + `audio_assets` | Supabase JWT + Owner RLS | Signed HTTPS Range (`1800s` TTL) | Authorized owner download | FLAC, WAV, AIFF, M4A, MP3, OGG, Opus (up to 50 MB) | Strictly private (`public = false`) per authenticated user | **Implemented & Verified** |
| **MusicBrainz / Cover Art Archive** | P0 | `musicbrainz.org/ws/2`, `coverartarchive.org` | Descriptive `User-Agent` (no key) | Metadata / Artwork only | Cover images (`250`/`500`/`1200`) | JSON + PNG/JPEG cover art | Strict `1 req/s` average cap; no audio files hosted | **Implemented & Reused** |
| **Bandcamp** | P0 | Enterprise / Label Partner OAuth (`bandcamp.com/api`) | Partner OAuth 2.0 Bearer | No public consumer streaming API | No public self-service download API | FLAC, ALAC, WAV, AIFF, MP3 (label/purchase exports) | No open consumer API; scraping collection pages violates ToS | **OAuth-Gated Adapter (Requires Partner Token)** |
| **Internet Archive** | P1 | `archive.org/advancedsearch.php`, `/metadata/{id}` | None (Keyless) | Direct HTTPS + HTTP Range | Explicitly allowed for PD / CC0 / CC-BY | FLAC, OGG Vorbis, MP3 | Filtered strictly by verified `licenseurl` (PD / CC0 / CC) | **Implemented & Verified** |
| **Jamendo** | P1 | `api.jamendo.com/v3.0/tracks/` | Server-side `JAMENDO_CLIENT_ID` | Creative Commons MP3 | `audiodownload_allowed` only | MP3 (320 kbps); FLAC/WAV on commercial plan | Verify current plan terms and creator permissions before use | **Credential-Gated Adapter** |
| **Audius** | P2 | `api.audius.co/v1/tracks/*` | Keyless public REST / OAuth | `/v1/tracks/{id}/stream` (`is_streamable`) | `/v1/tracks/{id}/download` (`is_downloadable`) | MP3 stream; original creator download where enabled | Honors creator Open Music License (OML) & CC flags | **Implemented (`is_downloadable` enforced)** |
| **Qobuz** | P2 | Partner API (`qobuz.com/api.json/0.2`) | Partner `app_id` + `app_secret` + `X-User-Auth-Token` | Partner subscription only | Partner purchase entitlement only | Up to 24-bit/192 kHz FLAC (with partner access) | Closed partner program (`api@qobuz.com`); scraping prohibited | **Partner-Credential Adapter (Blocked without `app_id`/token)** |
| **SoundCloud** | P2 | `api.soundcloud.com/tracks/*` | Approved runtime OAuth token | Track `streamable` | Creator `downloadable` + `download_url` only | Not verified | Per-track creator permission and API approval remain unverified | **Adapter only; no authorized runtime OAuth flow configured** |

## Configuration for Credential-Gated Providers

Use the centralized provider configuration documented in `.env.example`. Public client-safe values may use `VITE_*`; private keys and OAuth credentials must be stored as Supabase Edge Function secrets and must never be embedded in the frontend bundle. In particular, keep Jamendo credentials server-side, use only an authorized Bandcamp partner proxy, and use Qobuz credentials only with approved partner access. SoundCloud access tokens must come from an approved runtime OAuth flow and must not be placed in `VITE_*` variables.
