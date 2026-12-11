# Phase 04: Security, Licensing & Provider Restrictions

## Security Controls
1. **Zero Secret Exposure**: No Supabase service role key, Bandcamp `client_secret`, or Qobuz `app_secret` is embedded in browser code.
2. **URL & Scheme Validation**: `DownloadWorker` permits only `https:`, `blob:`, and local loopback test hosts (`localhost` / `127.0.0.1`), rejecting `javascript:`, `file:`, and arbitrary `http:` destinations.
3. **Diagnostic Redaction**: `sanitizeDiagnosticDetail()` strips `token`, `sig`, `signature`, `key`, `secret`, `client_id`, and `authorization` query parameters before UI display or persistence.
4. **Private Bucket Enforcement**: `user-audio` remains strictly private with owner-scoped RLS.
5. **No Unverified Downloads**: Payloads must match byte sizes, reject HTML/error responses, pass SHA-256 verification (when supplied), and pass binary audio magic-byte validation.

## Licensing Separation
- Every candidate distinguishes `streamUrl`, `downloadUrl`, and `license.downloadEligible`.
- Tracks marked `Stream Only` cannot be enqueued for download (`DOWNLOAD_NOT_PERMITTED`).
- Commercial partner providers (`Bandcamp`, `Qobuz`, `SoundCloud`) remain explicitly blocked without authorized tokens or backend OAuth proxies — VELORA never scrapes endpoints or bypasses DRM.
