# Environment & Configuration Audit (`Stage 14`)

## Audited Environment Files
- **`.gitignore`**: Explicitly ignores `.env`, `.env.*`, and `*.local` while preserving `!.env.example`.
- **`.env.local`**: Confirmed locally configured ONLY with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (zero secrets exposed in git or printed in logs).
- **`.env.example`**: Updated cleanly to document all public/optional Vite keys:
  - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - `VITE_AUDIUS_APP_NAME` (default `VELORA`)
  - `VITE_JAMENDO_CLIENT_ID` (optional client ID)
  - `VITE_BANDCAMP_PROXY_URL`, `VITE_QOBUZ_PROXY_URL` (optional backend proxy endpoints)
  - `VITE_AUDIO_NATIVE_BRIDGE`
  - SoundCloud access tokens must be supplied by an approved runtime OAuth flow and must not be built into `VITE_*` variables.
- **Edge Function Server Secrets (Supabase Secrets Only)**: `SUPABASE_SERVICE_ROLE_KEY` (used only in `delete-account`), optional `ACOUSTID_CLIENT_KEY` and `JAMENDO_CLIENT_ID` (used only in `metadata-proxy`). Zero server secrets appear anywhere in `src/` or `dist/`.
