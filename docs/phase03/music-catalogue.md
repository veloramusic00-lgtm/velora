# VELORA Phase 03 — Music Catalogue & Repository Architecture

## Entity Separation
VELORA separates **logical catalogue recordings & releases** from **playable audio assets**:
1. **Artists (`artists`):** Metadata, `musicbrainz_artist_id`, `sort_name`, origin, country, genres.
2. **Albums & Releases (`albums`, `releases`, `release_tracks`):** Distinguishes conceptual albums (`release_group`) from pressings/editions (`release` + label, country, barcode, disc/track order, edition tags).
3. **Recordings (`tracks`):** Canonical song entries storing `musicbrainz_recording_id`, `isrc`, `edition_tag`, `metadata_confidence`, `metadata_status`, and JSONB field provenance.
4. **Audio Assets (`audio_assets`):** Links playable files/streams (`local-session`, `supabase-storage`, `internet-archive`, `jamendo`, `authorized-https`) with verified container specs (`codec`, `sample_rate_hz`, `bit_depth`, `channels`, `file_sha256`, `ownership_class`, `license_url`, `download_eligible`).
5. **User Library (`user_library_items` & `metadata_review_queue`):** Tracks per-user metadata overrides, association to personal assets, and pending identification review items.
