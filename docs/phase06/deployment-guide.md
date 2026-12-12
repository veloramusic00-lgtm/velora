# Production Deployment Guide (`Stage 15`)

## 1. Hosting & SPA Routing (`vercel.json`)
- **Build Command**: `npm run build` (`tsc -b && vite build`)
- **Output Directory**: `dist`
- **SPA Fallback**: Configured in `vercel.json` (`/(.*) -> /index.html`) so deep links (`/audio`, `/acquire`, `/downloads`, `/playlist/:id`, `/auth/callback`) resolve cleanly without 404 errors.
- **Caching Policy**: `/assets/*` served with `public, max-age=31536000, immutable`; `/artwork/*` served with `public, max-age=86400, stale-while-revalidate=604800`.
- **Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

## 2. Supabase Production Checklist
1. Verify all 9 ordered migrations in `supabase/migrations/` (`202612110001` .. `202612120004`) are applied to production project `zbeegacjlvuqgrttutol` (already verified applied).
2. Enable **Leaked Password Protection** (`HaveIBeenPwned`) in Supabase Auth Dashboard (`Security > Password Protection`) once organization `wprlybdqfpbsbyvtgjru` is upgraded from the `free` plan to **Pro Plan or above**.
3. Configure exact Site URL & Redirect URL (`https://<production-domain>/auth/callback`) in Supabase Auth URL settings & Google Cloud OAuth Consent Screen.
4. Supabase Edge Functions `delete-account` (`version: 2`, `ACTIVE`) and `metadata-proxy` (`version: 1`, `ACTIVE`) are already deployed to `zbeegacjlvuqgrttutol`.
5. Set optional Edge secrets via CLI (`supabase secrets set ACOUSTID_CLIENT_KEY=... JAMENDO_CLIENT_ID=...`).
6. Vercel project `velora` (`prj_dfgXniaNocYJRDnBg8NeZIGmP3tT` in team `team_qNw8lh2xNERhUuSGo0bSqnwC`) is pre-configured with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; complete deployment via `npx vercel login`, `npx vercel link --project velora --yes`, `npx vercel deploy --prod --yes` (or push to a connected GitHub repo).

## 3. Rollback Strategy
- Frontend deployments on Vercel/Cloudflare support atomic instant rollback to the previous immutable build artifact.
- Database migrations are strictly additive across Phases 01–06 (`CREATE TABLE IF NOT EXISTS`, additive columns/policies) and never drop user tables.
