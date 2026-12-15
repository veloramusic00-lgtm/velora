# VELORA Phase 08 — Cloudflare Workers Deployment Guide

**Deployment Target:** Cloudflare Workers with Static Assets  
**Cloudflare Account ID:** `40a0ae4a5d5efacc237a2fa1f6f8bee8`  
**Account `workers.dev` Subdomain:** `indians` (`velora.indians.workers.dev`)  
**Rollback Fallback:** Existing Vercel deployment (`velora`) preserved untouched

---

## 1. Repository Configuration Added

### `wrangler.jsonc`
- `"name": "velora"`
- `"compatibility_date": "2026-12-12"`
- `"observability": { "enabled": true, "traces": { "enabled": true } }`
- `"assets": { "directory": "./dist", "not_found_handling": "single-page-application" }`

Why **Workers with Static Assets** (`assets.directory: "./dist"` with `"not_found_handling": "single-page-application"`):
- VELORA is a client-rendered React + Vite SPA whose backend, Auth, Storage, and Edge Functions run on Supabase (`zbeegacjlvuqgrttutol`).
- No custom Worker entrypoint script is needed right now, avoiding unnecessary serverless runtime overhead while delivering immutable hashed static bundles globally at Cloudflare edge locations.
- Any unknown client-side route (`/home`, `/playlist/:id`, `/auth/callback`, `/acquire`, etc.) falls back cleanly to `/index.html` with HTTP 200 for `BrowserRouter` resolution.

### `public/_headers`
Vite copies `public/_headers` verbatim into `dist/_headers` for Cloudflare Static Assets header enforcement:
- **Global Security Headers (`/*`)**:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()`
  - `X-DNS-Prefetch-Control: off`
- **No-Store Private / Auth / HTML Entry Rules**:
  - `/index.html` -> `Cache-Control: no-cache, no-store, must-revalidate` (ensures users receive updated JS bundle hashes immediately)
  - `/auth/*` -> `Cache-Control: private, no-store` (prevents any edge/proxy caching of OAuth/password reset callback routes)
  - `/manifest.webmanifest` -> `Cache-Control: public, max-age=3600` + `application/manifest+json; charset=utf-8`
- **Immutable Hashed Bundles & Media**:
  - `/assets/*` -> `Cache-Control: public, max-age=31536000, immutable`
  - `/artwork/*` -> `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`

---

## 2. Environment Variable Separation

Vite injects `VITE_*` variables **at build time** into the static client bundle (`dist/`).  
Therefore:
1. Only public client-safe variables belong in Cloudflare Workers Builds **Build environment variables**:
   - `VITE_SUPABASE_URL` -> `https://zbeegacjlvuqgrttutol.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` -> Supabase public anon/publishable key
   - Optional: `VITE_APP_URL` -> `https://velora.indians.workers.dev`
   - Provider API secrets belong in Supabase Edge Function secrets, not Cloudflare build variables or `VITE_*` variables.
2. **Never configure `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or Cloudflare API tokens with a `VITE_` prefix.** Service role secrets remain exclusively on Supabase Edge Functions (`delete-account`, `metadata-proxy`).
3. Local `.env`, `.env.*`, `.wrangler`, and `.dev.vars*` remain excluded via `.gitignore`.

---

## 3. Staged Deployment Workflow (Cloudflare Dashboard — Workers Builds)

1. Push verified `master` commit (`veloramusic00-lgtm/velora`).
2. Open **Cloudflare Dashboard** -> **Workers & Pages** -> **Create** -> **Workers** -> **Import a repository**.
3. Select GitHub repository **`veloramusic00-lgtm/velora`**, branch **`master`**.
4. Build settings (automatically aligned with `wrangler.jsonc`):
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - **Root directory:** `/` (default)
   - FFmpeg's ~32 MB WebAssembly module is split by the Vite build into 8 MB static parts, each below Cloudflare's per-asset upload limit. The browser reassembles the parts before starting local conversion; no conversion feature is removed.
5. Add **Build Environment Variables** under **Settings -> Build -> Variables and secrets**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_APP_URL` = `https://velora.indians.workers.dev`
6. Trigger initial deployment and verify live URL:
   - `https://velora.indians.workers.dev`

---

## 4. Required Supabase Auth Redirect Allow-List Update

Before testing Email Verification, Password Reset, or Google OAuth on Cloudflare, add the deployed origin routes to **Supabase Dashboard -> Authentication -> URL Configuration**:
- **Site URL** (or Additional Redirect URLs if keeping Vercel live simultaneously):
  - `https://velora.indians.workers.dev`
  - `https://velora.indians.workers.dev/auth/callback`
  - `https://velora.indians.workers.dev/reset-password`
- Keep existing Vercel & `http://localhost:5173/auth/callback` entries during staged verification so rollback stays instant.
