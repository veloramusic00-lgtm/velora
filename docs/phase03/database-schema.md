# VELORA Phase 03 — Extended PostgreSQL Schema & Storage

## Applied Migrations (`zbeegacjlvuqgrttutol`)
1. `202612120001_phase03_music_intelligence.sql`
   - Extended `artists` (`musicbrainz_artist_id`, `sort_name`, `external_identifiers`), `albums` (`musicbrainz_release_group_id`, `musicbrainz_release_id`, `artwork_provenance`), and `tracks` (`musicbrainz_recording_id`, `edition_tag`, `metadata_confidence`, `metadata_status`, `metadata_provenance`).
   - Added normalized `releases` & `release_tracks` tables supporting multiple pressings per album and Cover Art Archive provenance.
   - Added `audio_assets` separating recordings cleanly from playable audio locations (`local-session`, `supabase-storage`, `internet-archive`, `audius`, `jamendo`, `authorized-https`), SHA-256 deduplication indexes, codec specs, licence metadata, and availability status.
   - Added `user_library_items` (per-user metadata overrides and asset associations) and `metadata_review_queue` (pending identification matches awaiting user confirmation).
2. `202612120002_phase03_audio_storage.sql`
   - Provisioned private bucket `user-audio` (`public = false`, `50 MB` limit, lossless/compressed audio MIME allowlist) with owner-only `(storage.foldername(name))[1] = (select auth.uid())::text` policies.
3. `202612120003_phase03_index_hardening.sql`
   - Added covering FK index `idx_metadata_review_track_id`.
4. `src/lib/supabase/database.types.ts` regenerated (`1206` lines) via `generate_typescript_types`.
