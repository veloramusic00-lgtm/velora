# Phase 03: Genuine Lossless Acquisition Audit

## Status

This is the current implementation and evidence status for the lossless-acquisition work. Provider adapters and code-level license filters are not proof of approved production access or authorized playback. No provider playback was verified live during this audit.

The official provider documentation sites could not be retrieved in this environment because DNS resolution failed. Provider terms, regional availability, commercial permissions, subscriptions, and production approval therefore remain unverified. No undocumented endpoint, DRM bypass, or credential workaround was added.

## Acquisition and quality behavior

- Provider search remains concurrent, incrementally publishes candidates, deduplicates likely recording variants, and records first-candidate and total search elapsed time.
- Best Available, strict Lossless Priority, and strict Hi-Res Priority modes are available. Strict modes require file-signature verification; provider-advertised quality is not sufficient and can result in no candidates.
- A candidate becomes a playable track without defaulting missing audio properties to MP3, 44.1 kHz, or invented year/bitrate values. Reported provider metadata is labeled separately from signature-verified data.
- Search elapsed time is not time-to-first-decoded-audio. Decoder startup, live provider success, fallback success, and provider timeout rates have not been measured in production.

## Local audio

Browser file and folder selection, tag/artwork extraction where supported, duplicate checks, and header inspection are implemented. The inspected signatures can establish properties for supported structured headers, including FLAC, PCM WAV, AIFF, MP3/AAC frames, and Ogg Vorbis/Opus identification headers. An MP4/M4A marker alone does not establish ALAC codec properties. A WebM signature alone does not establish its audio codec.

Signature inspection confirms the bytes' container/codec header, not that a file originated from a genuine lossless master or has not been upsampled. Unknown codec, sample rate, bit depth, duration, and year remain unknown rather than being filled with guesses. Some compressed-format duration/bitrate values are estimates and are not exposed as verified measurements.

Imported files are session-scoped. Persistent local indexing, rescan, missing-file detection, Android Storage Access Framework selection, and persisted Android file permissions are not implemented. Browser `blob:` playback has not been verified through native Media3.

## Private Supabase audio

The existing private `user-audio` Storage bucket, owner-scoped RLS, `audio_assets`, and `user_library_items` schema are reused without applying or changing migrations. Authenticated uploads are associated with the user's library, private assets are reloaded through owner-scoped queries and short-lived signed URLs, and playback resolution can refresh expired signed URLs. Private local uploads do not create public catalogue rows. The Local Music page now exposes owner-only cloud tracks and a confirmed deletion action.

The existing 50 MiB per-object cap is enforced; no aggregate per-user storage quota is implemented. No service-role credential is used by the client. Secure deletion removes the owner's storage object and database association; a failure is reported rather than presented as success.

## Provider access status

| Provider | Code status | Verified authorized playback |
|---|---|---|
| Audius | Public REST search/stream adapter; remote audio quality remains unverified. | No |
| Internet Archive | Search and item metadata adapter filters by a provider-supplied license URL; this is not a legal determination or binary verification. | No |
| Jamendo | API adapter requires a client ID and describes MP3 streams; per-track license metadata is retained. | No |
| SoundCloud | Adapter requires an access token injected at runtime; no approved OAuth flow or token is configured in this client. | No |
| Qobuz | Proxy adapter only; partner authorization and proxy are not configured. | No |
| Bandcamp | Proxy adapter only; approved partner access is not configured. | No |
| TIDAL | No adapter is implemented. | No |

Consequently, no provider is described as a verified lossless streaming integration. A provider adapter being present is not evidence that the account, region, license, or playback entitlement permits production use.

## Android and hardware

The Android implementation accepts remote HTTPS sources through Media3 in principle, but the Phase Android build did not reach compilation: Google Maven name resolution failed (`No address associated with hostname`), Maven Central failed TLS certificate validation (`certificate_unknown`, PKIX path building failed), and the Android SDK was absent. No APK, device, USB DAC, signed-URL refresh, or native remote-source playback test was completed.

## Test evidence and remaining work

Automated browser tests cover candidate ranking/filtering, acquisition metadata honesty, conservative file-header parsing, local unknown-value handling, and related existing acquisition/audio behavior. They do not establish live provider authorization, production latency, persistent local indexing, Android SAF access, or hardware output quality. Database migrations were not applied and the application was not deployed.
