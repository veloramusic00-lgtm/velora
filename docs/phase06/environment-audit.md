# Environment & Configuration Audit (`Stage 14`)

## Audited Environment Files
- **`.gitignore`**: Explicitly ignores `.env`, `.env.*`, and `*.local` while preserving `!.env.example`.
- **`.env.example`**: Documents public client-safe values and server-side provider configuration:
  - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - `VITE_AUDIUS_APP_NAME` (default `VELORA`)
  - `VITE_BANDCAMP_PROXY_URL`, `VITE_QOBUZ_PROXY_URL` (optional backend proxy endpoints)
  - `VITE_AUDIO_NATIVE_BRIDGE`
  - SoundCloud access tokens must be supplied by an approved runtime OAuth flow and must not be built into `VITE_*` variables.
- **Edge Function Server Secrets (Supabase Secrets Only)**: Keep private provider credentials in Supabase Edge Function secrets. Never place secrets in `VITE_*` variables, source files, generated assets, or commits.
