# Download & Offline Reliability Report (`Stage 7`)

## Verified Download & Recovery Scenarios
1. **Queue Persistence & Crash Recovery**: `DownloadPersistence` (`velora_downloads_v2` IndexedDB) stores tasks, streamed ~128 KB partial buffers, and completion history. `recoverInterruptedTasks()` cleanly transitions stale `downloading`/`resolving`/`retrying` rows on reload into `paused` (keeping valid partial chunk counts) and interrupted `verifying` rows into `failed`.
2. **HTTP Range & ETag Integrity (`DownloadWorker`)**:
   - Sends `Range: bytes=<offset>-` and `If-Range: <ETag|Last-Modified>` on pause/resume.
   - Verified via `phase06Integration.test.tsx`: HTTP `206 Content-Range` appends remaining bytes (`bytes 100-..`) cleanly; changed `ETag` returning HTTP `200` wipes corrupt partial buffer and restarts cleanly from offset `0` to match target SHA-256.
3. **Signed URL Expiry Renewal**: `expiresAtMs` within 10 seconds triggers `refreshSignedUrl` (`createSignedAudioUrl(..., 1800)`) automatically before download opening.
4. **Corruption & HTML Mirror Protection (`DownloadValidator`)**: Rejects `0`-byte responses, mismatched `Content-Length`, HTML `<!doctype html>`/`<html>` error responses, wrong SHA-256 digests, and invalid audio magic bytes before writing into `OfflineDatabase` (`velora_offline_v1`).
5. **Original File Isolation**: `clearTempData()` purges only unfinished partial chunk records (`chunks` store for non-active tasks); removing an offline download removes only the IndexedDB cached copy and never alters local files on the user's disk.

## Browser Limitations
- Full OS process termination suspends browser JavaScript fetch transfers; transfers resume via `DownloadRecovery` when the user reopens VELORA.
