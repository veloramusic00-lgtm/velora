# VELORA — Authentication & Session Management

## Client Configuration
Configured in [src/lib/supabase/client.ts](file:///C:/Users/avik/.gemini/antigravity/scratch/velora/src/lib/supabase/client.ts) using PKCE (`flowType: 'pkce'`), automatic token refresh (`autoRefreshToken: true`), and URL callback detection (`detectSessionInUrl: true`).

## Flows Implemented
1. **Email Registration (`/auth` Sign Up):**
   - Validates email format, display name (>= 2 chars), password length (>= 8 chars), and password confirmation match.
   - Detects both explicit duplicate errors and obfuscated empty-identities responses.
   - Database trigger `handle_new_user()` initializes `profiles` and `user_settings` automatically.
2. **Email Login (`/auth` Sign In):**
   - Preserves intended destination via `location.state.from` and redirects after session creation.
3. **Password Recovery (`/auth` Recovery & `/reset-password`):**
   - Sends recovery email pointing to `${window.location.origin}/reset-password`.
   - Detects `PASSWORD_RECOVERY` auth event and handles expired/missing recovery links cleanly.
4. **Google OAuth (`/auth`, `/onboarding`, & `/auth/callback`):**
   - Invokes `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: '${origin}/auth/callback?next=...' } })`.
   - `/auth/callback` exchanges PKCE authorization codes, surfaces user cancellation or provider errors clearly, and completes session restoration.
5. **Account Switching & Logout:**
   - `AppStateContext` and `PlayerContext` immediately purge previous user state whenever `auth.uid()` changes and re-hydrate cleanly from Supabase (or restore guest defaults on sign-out).
6. **Account Deletion (`delete-account` Edge Function):**
   - Profile deletion invokes `supabase.functions.invoke('delete-account')` (`POST` with caller Bearer JWT), verifies the caller JWT via `auth.getUser()`, removes user files across `avatars`, `playlist-artwork`, and `user-assets`, and calls `auth.admin.deleteUser(user.id)` server-side (cascading PostgreSQL cleanup).

## Required Manual Google OAuth Provider Setup
To activate live Google sign-in in production/local testing:
1. Create an **OAuth 2.0 Client ID (Web application)** in Google Cloud Console.
2. Add Authorized Redirect URI:
   `https://zbeegacjlvuqgrttutol.supabase.co/auth/v1/callback`
3. Add your app origins (e.g. `http://localhost:5173`) to Authorized JavaScript Origins and Supabase Auth **Redirect URLs** (`http://localhost:5173/auth/callback`, `http://localhost:5173/reset-password`).
4. Paste the Google **Client ID** and **Client Secret** under **Supabase Dashboard -> Authentication -> Providers -> Google**.
