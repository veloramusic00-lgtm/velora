# Provider Reliability Matrix (`Stage 6`)

| Provider | Classification | Search | Stream | Download | Key Requirements / Limitations |
|---|---|---|---|---|---|
| `LocalAudioProvider` | Fully functional | Local memory | Blob URL | Source on disk | Session File/Folder handles; non-persistent across full reloads unless stored in IndexedDB/Supabase. |
| `SupabaseAudioProvider` | Fully functional (with sign-in) | Owner DB query | Short-lived Signed URL | Owner-only HTTPS signed URL | Strict 50 MB single-file upload limit, private `user-audio` bucket, automatic 1800s token renewal. |
| `AudiusAudioProvider` | Fully functional (open REST) | `api.audius.co/v1` | MP3 320 kbps | Only when `is_downloadable = true` | Third-party community CDN nodes can return 502/timeouts on individual cover artwork URLs. |
| `InternetArchiveAudioProvider` | Fully functional (open archive) | `archive.org` CC/PD query | HTTPS direct | FLAC / WAV / OGG / MP3 options | Explicitly filters for Creative Commons / Public Domain `licenseurl` records only. |
| `JamendoAudioProvider` | Functional with credentials | Needs `VITE_JAMENDO_CLIENT_ID` | MP3 | Only when `audiodownload_allowed = true` | Returns `AUDIO_SOURCE_UNAUTHORIZED` cleanly until configured. |
| `SoundCloudProvider` | Functional with credentials | Needs `VITE_SOUNDCLOUD_ACCESS_TOKEN` | OAuth stream | Only when creator `downloadable = true` | Requires OAuth 2.1 token; strictly honors creator download locks. |
| `BandcampProvider` | Adapter foundation (credential-gated) | Requires `VITE_BANDCAMP_PROXY_URL` | Partner OAuth | Partner OAuth only | No open consumer public search API; scraping intentionally rejected. |
| `QobuzProvider` | Adapter foundation (credential-gated) | Requires `VITE_QOBUZ_PROXY_URL` | Licensed partner | Licensed partner only | Closed commercial partner API requiring `app_id`, signed secret, & user auth token via server proxy. |
