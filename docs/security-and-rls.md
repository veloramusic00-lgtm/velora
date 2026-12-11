# VELORA — Security & Row Level Security (RLS)

## Threat Model & Enforcement
- Every table in `public` has Row Level Security enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).
- Policies strictly specify roles (`TO authenticated` / `TO anon`, avoiding deprecated `auth.role()`) and wrap ownership checks in `(select auth.uid())` for per-statement query planning.
- Zero `service_role` keys or database passwords exist in frontend bundles or `VITE_*` variables.

## Policy Summary
| Table | `anon` | `authenticated` |
| :--- | :--- | :--- |
| `genres`, `artists`, `albums`, `album_artists`, `tracks`, `track_artists`, `track_editions` | `SELECT` only | `SELECT` only |
| `profiles` | None | `SELECT / INSERT / UPDATE / DELETE` where `id = (select auth.uid())`; `id` & `created_at` protected via `BEFORE UPDATE` trigger |
| `playlists` | `SELECT` only when `visibility = 'public' OR is_system = true` | `SELECT` where `visibility = 'public' OR is_system = true OR user_id = (select auth.uid())`; `INSERT/UPDATE/DELETE` strictly `user_id = (select auth.uid()) AND is_system = false` |
| `playlist_tracks` | `SELECT` only for public/system playlists | `SELECT` accessible; `INSERT/UPDATE/DELETE` verified via `EXISTS` on owned non-system playlist |
| `liked_tracks`, `listening_history`, `user_settings`, `user_devices` | None | `SELECT / INSERT / UPDATE / DELETE` strictly where `user_id = (select auth.uid())` (both `USING` and `WITH CHECK`) |

## Secure Playlist Sharing Architecture
- Private playlists (`visibility = 'private'`, default) return `NULL` from `get_shared_playlist()` to everyone except the authenticated owner.
- Unlisted playlists (`visibility = 'unlisted'`) require presenting the exact generated `share_token UUID`.
- `get_shared_playlist()` returns only safe display fields (`id`, `name`, `description`, `artworkUrl`, `creatorName`, `tracks`) and never exposes `user_id`, email, username, country code, or private profile columns.
- Direct trigger helper functions (`handle_new_user`, `protect_profile_identity_fields`, `set_updated_at`) have `EXECUTE` revoked from `PUBLIC`, `anon`, and `authenticated`.
