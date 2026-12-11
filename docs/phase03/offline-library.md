# VELORA Phase 03 — Offline Library & IndexedDB Storage

## Eligibility Policy (`OfflineEligibility.ts`)
Persistent offline caching inside VELORA is strictly restricted to:
1. User-owned files (`ownershipClass === 'user-owned'`, e.g., authenticated user audio stored in the `user-audio` private Supabase bucket).
2. Explicitly permissive open-licensed recordings (`ownershipClass === 'public-domain' | 'open-license'` with `downloadEligible: true` and valid non-expired HTTPS URLs).

Restricted or licensed-stream sources (`ownershipClass === 'licensed-stream'`), metadata-only tracks, and expired signed URLs return `DOWNLOAD_NOT_PERMITTED` or `AUDIO_SOURCE_EXPIRED`.

## Storage & Integrity (`OfflineDatabase.ts` & `OfflineManager.ts`)
- **Storage Backend:** IndexedDB database `velora_offline_v1` (`audio_blobs` store keyed by `trackId`) with `navigator.storage.estimate()` quota telemetry.
- **Streaming Progress & Cancellation:** Uses `ReadableStream.getReader()` chunk reading with live byte progress and `AbortController` task cancellation.
- **Integrity Verification:** Computes `SHA-256` (`crypto.subtle.digest`) checksums upon download and exposes interactive **Verify** re-hashing on `/downloads` (`verifyIntegrity()`).
- **Browser Constraints:** IndexedDB operates inside per-origin browser sandbox quotas; browsers do not expose arbitrary host OS filesystem paths.
