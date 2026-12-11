# VELORA — Testing & Verification Guide

## Test Suites

1. **Frontend Unit & Regression Tests (`npx vitest run`)**
   - File: [src/velora.test.tsx](file:///C:/Users/avik/.gemini/antigravity/scratch/velora/src/velora.test.tsx)
   - Covers onboarding theme defaults, Home discovery filtering, theme switching (`velora-crimson` / `ember-glass`), audio metadata codec honesty, search no-results handling, 10-band EQ preset switching, Share Playlist modal copy flows, ColorOS 7 touch glow coordinates, auth route validation, and storage file validation.

2. **Live Supabase Integration & Cross-Account Security Suite (`node supabase/tests/verify-live-backend.mjs`)**
   - Targets live project `zbeegacjlvuqgrttutol` using credentials from `.env.local`.
   - Verifies public read / write-blocked catalogue RLS, real email registration + wrong-password handling + duplicate registration protection, automatic profile/settings creation, playlist CRUD + atomic reordering + unlisted token sharing/revocation, likes/history/settings sync, storage uploads, server-side `delete-account` Edge Function, and 2-account cross-tenant attack blocking across PostgreSQL & Storage.

3. **Static Quality Checks**
   - `npx tsc -b` (TypeScript strict build check)
   - `npm run lint` (`oxlint`)
   - `npm run build` (`vite build`)
