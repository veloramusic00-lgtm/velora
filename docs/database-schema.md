# VELORA — PostgreSQL Database Schema

**Target Project Ref:** `zbeegacjlvuqgrttutol` (Postgres `17.12`)  
**Migrations Directory:** `supabase/migrations/`

## Migrations Applied
1. `202612110001_initial_schema.sql` — Core tables, constraints, UTC triggers (`set_updated_at`, `protect_profile_identity_fields`, `handle_new_user`), and FK/query indexes.
2. `202612110002_rls_and_functions.sql` — RLS policies and atomic PL/pgSQL functions (`add_track_to_playlist`, `remove_track_from_playlist`, `reorder_playlist_tracks`, `update_playlist_sharing`, `get_shared_playlist`).
3. `202612110003_storage_buckets.sql` — Storage buckets (`avatars`, `playlist-artwork`, `user-assets`) and folder-scoped policies.
4. `202612110004_seed_catalog.sql` — Seeded 7 `genres`, 6 `artists`, 11 `albums`, 20 `tracks`, 20 `track_editions`, and 5 system/curated `playlists` (52 `playlist_tracks`).
5. `202612110005_security_and_index_hardening.sql` — Revoked public/anon/authenticated RPC execution on trigger helpers, indexed remaining FKs (`liked_tracks.track_id`, `listening_history.device_id`), and consolidated `playlists` SELECT RLS policies.

## Tables & Relationships
- `profiles` (`id UUID PK -> auth.users.id ON DELETE CASCADE`, `display_name`, `username UNIQUE`, `avatar_url`, `bio`, `country_code`, `favourite_genres`, `onboarding_completed`).
- `genres` (`id UUID PK`, `slug UNIQUE`, `name`, `description`, `accent_tint`, `artwork_url`).
- `artists` (`id UUID PK`, `slug UNIQUE`, `name`, `origin`, `biography`, `image_url`, `country`, `monthly_listeners_label`, `metadata JSONB`).
- `albums` (`id UUID PK`, `artist_id UUID -> artists.id`, `slug UNIQUE`, `title`, `description`, `artwork_url`, `release_date DATE`, `album_type`, `language`, `genre_slugs[]`, `related_album_slugs[]`).
- `album_artists` (`(album_id, artist_id, role) PK`) — supports collaborations & collectives.
- `tracks` (`id UUID PK`, `slug UNIQUE`, `album_id UUID NULLABLE -> albums.id ON DELETE SET NULL`, `title`, `artist_display_name`, `duration_seconds`, `track_number`, `disc_number`, `isrc`, `language`, `explicit`, `artwork_url`, `waveform_peaks JSONB`, `audio_metadata JSONB`, `lyrics JSONB`).
- `track_artists` (`(track_id, artist_id, role) PK`) — many-to-many track credit mapping.
- `track_editions` (`id UUID PK`, `track_id -> tracks.id`, `edition_label`, `codec`, `bit_depth`, `sample_rate_hz`, `bitrate_kbps`, `is_lossless`, `is_demonstration`).
- `playlists` (`id UUID PK`, `slug UNIQUE`, `user_id UUID NULLABLE -> profiles.id ON DELETE CASCADE`, `name`, `description`, `artwork_url`, `category`, `visibility` `'private' | 'unlisted' | 'public'`, `share_token UUID UNIQUE`, `is_system`, `source_local_id`).
- `playlist_tracks` (`id UUID PK`, `playlist_id -> playlists.id ON DELETE CASCADE`, `track_id -> tracks.id ON DELETE CASCADE`, `position INTEGER`, `UNIQUE (playlist_id, track_id)`, deferrable `UNIQUE (playlist_id, position)`).
- `liked_tracks` (`id UUID PK`, `user_id -> profiles.id ON DELETE CASCADE`, `track_id -> tracks.id ON DELETE CASCADE`, `UNIQUE (user_id, track_id)`).
- `user_devices` (`id UUID PK`, `user_id -> profiles.id ON DELETE CASCADE`, `device_fingerprint`, `device_name`, `platform`, `last_active_at`).
- `listening_history` (`id UUID PK`, `user_id -> profiles.id ON DELETE CASCADE`, `track_id -> tracks.id ON DELETE CASCADE`, `played_at TIMESTAMPTZ`, `progress_seconds`, `completed`, `device_id -> user_devices.id ON DELETE SET NULL`).
- `user_settings` (`user_id PK -> profiles.id ON DELETE CASCADE`, `theme`, `audio_preferences`, `playback_preferences`, `interface_preferences`, `notification_preferences` with JSONB object check constraints).
