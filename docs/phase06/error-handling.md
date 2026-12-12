# Error Handling & Observability Strategy (`Stage 11`)

## Structured Error Taxonomy
1. **Backend / Supabase (`src/lib/supabase/errors.ts`)**: `normalizeBackendError()` maps PostgREST/Auth/Storage failures across 10 typed categories (`network`, `auth`, `permission`, `conflict`, `validation`, `not_found`, `rate_limit`, `storage`, `config`, `unknown`) returning non-technical user recovery copy without raw stack traces.
2. **Music, Metadata & Download Engine (`src/music/errors/musicErrors.ts`)**: 15 typed domain error codes (`METADATA_NOT_FOUND`, `METADATA_RATE_LIMITED`, `AUDIO_SOURCE_UNAUTHORIZED`, `AUDIO_SOURCE_EXPIRED`, `DOWNLOAD_NOT_PERMITTED`, `AUDIO_ASSET_CORRUPTED`, etc.).
3. **Audio Playback Engine (`src/audio/utils/audioErrors.ts`)**: Typed `AudioErrorCode` mapping media decode, network, codec, URL safety, and autoplay blocks (`AUTOPLAY_BLOCKED`, `UNAVAILABLE_SOURCE`, etc.).

## Credential & PII Hygiene
- `sanitizeDiagnosticDetail()` strips query parameters matching `token`, `sig`, `signature`, `key`, `secret`, `client_id`, and `authorization` (`[REDACTED]`), verified automatically in `phase06Integration.test.tsx`.
- `logBackendError()` prints compact diagnostic metadata only in `import.meta.env.DEV` (`category`, `code`, `status`, `message`) and never logs auth tokens, session secrets, or raw SQL payloads.
