# Phase 04: Resumable Concurrent Download Manager

## Architecture (`src/music/downloads/`)
- `Download.types.ts`: Validates finite-state machine transitions across `queued`, `resolving`, `downloading`, `paused`, `retrying`, `verifying`, `completed`, `failed`, `cancelled`.
- `DownloadQueue.ts` & `DownloadScheduler.ts`: Maintains ordered queue execution with configurable concurrency (`1..6`, default `2`) and deduplicates active/paused transfers per `(trackId, selectedFormat)`.
- `DownloadPersistence.ts`: Persists task metadata (`tasks`), streamed byte buffers (`chunks` in ~128 KB blocks), and completion records (`history`) inside IndexedDB `velora_downloads_v2` (with in-memory Map fallback).
- `DownloadWorker.ts`:
  - Validates safe URL schemes (`https:`, `http://localhost`, `http://127.0.0.1`, `blob:`).
  - Automatically invokes `refreshSignedUrl` hook before download start when `expiresAtMs` is expired or within 10s of expiry.
  - Emits `Range: bytes=<offset>-` and `If-Range: <ETag|Last-Modified>` on resume; verifies HTTP `206 Content-Range` offset & matching ETag before keeping partial chunks, cleanly resetting to offset 0 if HTTP `200`/`416` or changed ETag is returned.
- `DownloadSpeedEstimator` (`DownloadProgress.ts`): Exponential moving average speed & ETA computation.
- `DownloadRetryPolicy.ts`: Exponential backoff + jitter for transient HTTP `429`/`5xx`/network errors, zero retries on `400`/`404`/`410`/`416`/`451`/`DOWNLOAD_NOT_PERMITTED`/`AUDIO_ASSET_CORRUPTED`.
- `DownloadRecovery.ts`: On startup, converts interrupted `downloading`/`resolving`/`retrying` tasks to `paused` and interrupted `verifying` tasks to `failed` rather than reporting unverified completion.
