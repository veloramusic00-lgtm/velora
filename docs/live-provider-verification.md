# VELORA Live Provider Verification Report

**Verification date:** 2026-12-15

This report contains only results observed in the live execution environment. It does not infer connectivity from credential presence, source code, or provider documentation.

## Environment result

- DNS resolution and outbound HTTP API calls failed in the execution environment.
- No `.env`, `.env.local`, `.dev.vars`, or `supabase/.env` credential file was present.
- No provider credential variable was present in the process environment.
- Therefore private authentication, OAuth, server-account, metadata, artwork, lyrics, and playback tests could not be executed.

## Actual public endpoint probes

| Provider | Probe | Observed result |
|---|---|---|
| MusicBrainz | Recording search | HTTP 000 / DNS resolution failed |
| Cover Art Archive | Release artwork index | HTTP 000 / DNS resolution failed |
| Deezer | Track search | HTTP 000 / DNS resolution failed |
| LRCLIB | Lyrics search | HTTP 000 / DNS resolution failed |
| Audius | Track search | HTTP 000 / DNS resolution failed |
| Internet Archive | Open-audio advanced search | HTTP 000 / DNS resolution failed |

No public provider is marked `Connected`, `Metadata Working`, or `Playback Working` in the settings UI because live connectivity could not be established.

## Provider-by-provider status

| Provider | Credential/config discovery | Authentication | Metadata/artwork/lyrics | Playback | Final current status |
|---|---|---|---|---|---|
| Supabase storage | No public or private Supabase environment configured | Not tested | Not tested | Not tested | Not Configured |
| Local device | No credential required | Not tested | Local file metadata supported | Local audio can be authorized and does not require network credentials | API Error (live environment not applicable) |
| MusicBrainz | Public endpoint | Not applicable | DNS failed | Not applicable | API Error |
| Cover Art Archive | Public endpoint | Not applicable | DNS failed | Not applicable | API Error |
| AcoustID | `ACOUSTID_CLIENT_KEY` missing | Not tested | Real Chromaprint fingerprint not bundled | Not applicable | Not Configured |
| TheAudioDB | `THEAUDIODB_API_KEY` missing | Not tested | Not tested | Not applicable | Not Configured |
| Last.fm | `LASTFM_API_KEY` missing | Not tested | Not tested | Not applicable | Not Configured |
| Discogs | `DISCOGS_TOKEN` missing | Not tested | Not tested | Not applicable | Not Configured |
| Spotify | Client ID and secret missing | Not tested | Not tested | Raw playback/download intentionally unsupported | Not Configured |
| YouTube Data API | API key missing | Not tested | Not tested | Extraction intentionally unsupported | Not Configured |
| Apple Music | Developer token missing | Not tested | Not tested | FairPlay playback intentionally unsupported | Not Configured |
| Deezer | Public metadata endpoint | Not applicable | DNS failed | Raw playback/download intentionally not extracted | API Error |
| LRCLIB | Public endpoint | Not applicable | DNS failed | Not applicable | API Error |
| Audius | Public endpoint; app name optional | DNS failed | Search not verified | Stream resolution not verified | API Error |
| Internet Archive | Public endpoint | Not applicable | DNS failed | Item-level playback/download not verified | API Error |
| Jamendo | `JAMENDO_CLIENT_ID` missing | Not tested | Not tested | Creative Commons permissions not live-verified | Not Configured |
| Bandcamp | Partner proxy not configured | Not tested | Not tested | Official authorization not live-verified | Not Configured |
| Qobuz | Partner proxy not configured | Not tested | Not tested | User entitlement and stream not live-verified | Not Configured |
| SoundCloud | OAuth application/user authorization missing | Not tested | Not tested | Not tested | Not Configured |
| Navidrome | Server URL/username/password missing | Not tested | Not tested | Not tested | Not Configured |
| Subsonic/OpenSubsonic | Server URL/username/password missing | Not tested | Not tested | Not tested | Not Configured |
| Ampache | URL/username/password missing | Not tested | Not tested | Catalogue only; playback not authorized | Not Configured |
| Funkwhale | URL missing | Not tested | Not tested | Server stream permissions not live-verified | Not Configured |
| Mopidy | JSON-RPC URL missing | Not tested | Not tested | Backend playback not live-verified | Not Configured |

## UI status behavior

The settings status formatter now uses:

- `Connected`
- `Not Configured`
- `Authentication Failed`
- `API Error`
- `Metadata Working`
- `Playback Working`

It no longer derives `Connected` from credential presence. Public providers with live verified metadata response use `Metadata Working`; verified authenticated providers use `Connected`; missing credentials use `Not Configured`; rejected credentials use `Authentication Failed`; network/provider failures use `API Error`.
