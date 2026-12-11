# VELORA Phase 03 — Security & Privacy Controls

## Database & Storage Enforcement
- **Row Level Security:** Enabled on `releases`, `release_tracks`, `audio_assets`, `user_library_items`, and `metadata_review_queue`. Users can only `INSERT`, `UPDATE`, `DELETE`, and `SELECT` their own private `audio_assets`, library items, and review queue rows (`owner_user_id = (select auth.uid())` / `user_id = (select auth.uid())`).
- **Private Cloud Audio Bucket (`user-audio`):** `public = false` with signed temporary URLs (`createSignedAudioUrl` `1800s` TTL) and owner-scoped Storage policies.
- **No Exposed Credentials:** `SUPABASE_SERVICE_ROLE_KEY`, `ACOUSTID_CLIENT_KEY`, and `JAMENDO_CLIENT_ID` are kept out of client code; optional `metadata-proxy` reads secrets server-side via `Deno.env.get`.

## Privacy & Client Guards
- **Opt-In Cloud Upload & Identification:** Local device files are never uploaded automatically to Supabase Storage or AcoustID/MusicBrainz without an explicit user button click (`Identify Metadata` / `Save to Vault`).
- **URL & Error Sanitization:** `isSafeAudioUrl` blocks non-HTTPS schemes (`javascript:`, `data:`, external `http:`), and `sanitizeDiagnosticDetail` redacts query secrets (`token`, `sig`, `key`, `client_id`) from logs and UI alerts.
