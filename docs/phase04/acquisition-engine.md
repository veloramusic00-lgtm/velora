# Phase 04: Acquisition Engine (`AcquisitionManager`)

## Purpose
`src/music/sources/services/AcquisitionManager.ts` coordinates discovery, licensing separation, format comparison, and queueing across authorized external and local music sources.

## Provider Ecosystem
| Provider ID | Display Name | Configured By Default | Licensing & Behavior |
|---|---|---|---|
| `audius` | Audius Open Protocol | Yes (`api.audius.co/v1`) | Separates stream URLs from download URLs using `is_downloadable` and `has_original_file` flags. |
| `internet-archive` | Internet Archive Open Audio | Yes (`archive.org`) | Restricts search/resolution to explicit Public Domain / Creative Commons `licenseurl` items and enumerates multiple container formats (`FLAC`, `WAV`, `OGG`, `MP3`). |
| `jamendo` | Jamendo Creative Commons API | Requires `VITE_JAMENDO_CLIENT_ID` | Separates Jamendo stream from `audiodownload` only when `audiodownload_allowed` is true. |
| `bandcamp` | Bandcamp Official Collection | Requires `VITE_BANDCAMP_PROXY_URL` | Official fan/label OAuth proxy adapter; refuses unauthenticated scraping (`AUDIO_SOURCE_UNAUTHORIZED`). |
| `qobuz` | Qobuz Studio / Hi-Res | Requires `VITE_QOBUZ_PROXY_URL` | Closed partner API adapter requiring `app_id`, signed secret, and user token via backend proxy. |
| `soundcloud` | SoundCloud Official API | Requires `VITE_SOUNDCLOUD_ACCESS_TOKEN` | OAuth 2.1 adapter enforcing creator `downloadable` + `download_url` flags. |

## Separation of Capabilities
Each resolved `AudioSourceCandidate` models:
- `streamUrl` vs `downloadUrl` (never interchangeable)
- `license.downloadEligible` (`false` forces `Stream Only` badge and rejects enqueue attempts with `DOWNLOAD_NOT_PERMITTED`)
- `availableVersions: QualityVersionOption[]` ranked deterministically by `compareQualityVersions()` without inventing unoffered formats.
