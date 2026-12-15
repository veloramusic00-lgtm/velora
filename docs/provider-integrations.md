# VELORA Provider Integrations

VELORA keeps provider credentials server-side whenever an upstream API requires a secret. Browser code may use only public configuration and Supabase authenticated Edge Function calls.

## Metadata and discovery

| Provider | Official documentation | Credentials | Implemented capabilities | Playback/licensing limits |
|---|---|---|---|---|
| MusicBrainz | https://musicbrainz.org/doc/MusicBrainz_API | No key; descriptive User-Agent via Edge proxy | Recording, release, artist, release-group and ISRC search/lookup | Metadata only |
| Cover Art Archive | https://musicbrainz.org/doc/Cover_Art_Archive/API | None | Release/release-group artwork lookup | Image licence varies; retains attribution |
| AcoustID | https://acoustid.org/webservice | `ACOUSTID_CLIENT_KEY`; real Chromaprint fingerprint | Consent-gated fingerprint lookup, normalized AcoustID to MusicBrainz workflow | Metadata only; browser Chromaprint WASM is not bundled |
| TheAudioDB | https://www.theaudiodb.com/free_music_api.php | `THEAUDIODB_API_KEY` | Artist, album, track metadata and artwork | Metadata/artwork only; licence and commercial-key restrictions apply |
| Last.fm | https://www.last.fm/api | `LASTFM_API_KEY` | Track metadata/discovery search | Metadata/discovery only |
| Discogs | https://www.discogs.com/developers | `DISCOGS_TOKEN` | Release/discovery search and release artwork lookup | Metadata/artwork only; artwork reuse rights remain with the image owner |
| Spotify Web API | https://developer.spotify.com/documentation/web-api | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Metadata and track search via client credentials | No raw stream or download URL; previews/Full playback require approved Spotify SDK/OAuth paths and user entitlement |
| YouTube Data API | https://developers.google.com/youtube/v3 | `YOUTUBE_DATA_API_KEY` | Video discovery metadata/search | Metadata only; no stream extraction or download support |
| Apple Music API | https://developer.apple.com/documentation/applemusicapi | `APPLE_MUSIC_DEVELOPER_TOKEN`, optional `APPLE_MUSIC_STOREFRONT` | Song metadata/discovery search | FairPlay/Apple playback and download rights are not bypassed |
| Deezer | https://developers.deezer.com/api | None | Track metadata/discovery search | Metadata/search only; no unauthorized stream/download extraction |
| LRCLIB | https://lrclib.net/docs | None | Exact and search lyrics lookups through `lrclib-proxy` | Lyrics availability and wording licences vary; cacheable metadata only |

## Open audio and personal servers

| Provider | Official documentation | Credentials | Implemented capabilities | Playback/licensing limits |
|---|---|---|---|---|
| Audius | https://docs.audius.org/developers/api | Public app name | Search, trending, stream resolution, creator-authorized downloads | Artist stream/download flags and licence are enforced |
| Jamendo | https://developer.jamendo.com/v3.0 | `JAMENDO_CLIENT_ID` | Creative Commons search and permitted download/stream variants | Free tier terms/non-commercial restrictions; commercial use requires paid licence |
| Internet Archive | https://archive.org/developers/index.html | None | Open/public-domain audio search and per-item file resolution | Only items with recognized CC/public-domain licences are exposed |
| Navidrome | https://www.navidrome.org/docs/developer/api/ | `NAVIDROME_URL`, `NAVIDROME_USERNAME`, `NAVIDROME_PASSWORD` | Subsonic-compatible search and Range-proxied playback | User/server rights control download/offline rights |
| Subsonic compatible | https://opensubsonic.netlify.app/ | `SUBSONIC_URL`, `SUBSONIC_USERNAME`, `SUBSONIC_PASSWORD` | Search and Range-proxied playback | Download is disabled unless the server/operator explicitly permits it |
| Ampache | https://ampache.org/api/api-introduction.html | `AMPACHE_URL`, `AMPACHE_USERNAME`, `AMPACHE_PASSWORD` | Catalogue search adapter | Playback is metadata-only until an explicit authorized stream endpoint is integrated |
| Funkwhale | https://docs.funkwhale.audio/ | `FUNKWHALE_URL`, optional `FUNKWHALE_TOKEN` | Catalogue search adapter | Playback/download follows Funkwhale track and library permissions |
| Mopidy | https://docs.mopidy.com/en/latest/api/http/ | `MOPIDY_RPC_URL` | Library JSON-RPC search | Playback requires local/authorized backend; no direct commercial stream extraction |

## Supabase configuration

Configure secrets with the Supabase CLI or project dashboard:

```bash
supabase secrets set \
  LASTFM_API_KEY=... \
  DISCOGS_TOKEN=... \
  SPOTIFY_CLIENT_ID=... \
  SPOTIFY_CLIENT_SECRET=... \
  YOUTUBE_DATA_API_KEY=... \
  APPLE_MUSIC_DEVELOPER_TOKEN=... \
  ACOUSTID_CLIENT_KEY=... \
  THEAUDIODB_API_KEY=... \
  JAMENDO_CLIENT_ID=...
```

Personal server and Mopidy credentials must remain in Edge Function secrets. Add the matching variables listed in `.env.example` to the Supabase function environment rather than `VITE_*`.

`Settings → Provider Connections` reports missing, invalid, configured, authenticated and connected states without returning credential values. Public APIs are marked `public` or `connected` and do not require credentials.

## Registration links

- Last.fm: https://www.last.fm/api/account/create
- Discogs: https://www.discogs.com/settings/developers
- Spotify: https://developer.spotify.com/dashboard
- YouTube: https://console.cloud.google.com/apis/credentials
- Apple Developer: https://developer.apple.com/account
- AcoustID: https://acoustid.org/new-client
- TheAudioDB: https://www.theaudiodb.com/api_guide.php
- Jamendo: https://developer.jamendo.com/v3.0
- Navidrome: https://www.navidrome.org/
- Ampache: https://ampache.org/
- Funkwhale: https://docs.funkwhale.audio/

## Quality and rights rules

- `lossless`, `hi-res`, MP3 and AAC labels are used only for provider-reported or signature-verified evidence.
- MP3/AAC are never represented as lossless.
- Download/offline eligibility requires an explicit provider flag and license record.
- VELORA does not extract DRM streams or add yt-dlp, spotDL, SpotiFlyer or equivalent download tooling.
