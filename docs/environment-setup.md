# VELORA — Environment & Local Development Setup

## Environment Variables
Create `.env.local` from `.env.example` (already ignored by `.gitignore`):

```env
VITE_SUPABASE_URL=https://zbeegacjlvuqgrttutol.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-publishable-or-anon-key>
```

Never place `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or SMTP secrets inside `.env.local` or any `VITE_*` variable.

## Development & Verification Commands
```bash
npm install
npm run dev
npx tsc -b
npm run lint
npx vitest run
npm run build
```

## Supabase Project & Redirect Configuration
- **Project Ref:** `zbeegacjlvuqgrttutol` (`ap-southeast-1`)
- **Edge Function:** `delete-account` deployed with `verify_jwt: true`.
- **Auth Redirect Allowlist Required for Browser OAuth / Reset Password:**
  - `http://localhost:5173/auth/callback`
  - `http://localhost:5173/reset-password`
