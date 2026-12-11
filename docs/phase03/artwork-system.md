# VELORA Phase 03 — Album Artwork System

## Cover Art Archive Integration (`src/music/artwork/`)
- **`CoverArtArchiveProvider.ts`:** Queries `https://coverartarchive.org/release/{mbid}` first, falling back to `/release-group/{mbid}` when release-level images are unavailable.
- **Image Roles & Sizes:** Parses `front`, `back`, and `booklet` roles and preserves native `250`, `500`, `1200`, and original aspect-ratio HTTPS URLs returned by Cover Art Archive without local recompression or cropping distortion.
- **`ArtworkCache.ts`:** Bounded TTL cache (`24h` default) storing `releaseMbid`, `releaseGroupMbid`, `recordingMbid`, thumbnail URLs, attribution (`Cover Art Archive (MusicBrainz & Internet Archive)`), retrieval timestamp, and expiry timestamp.
- **Provenance & Terms:** Third-party Cover Art Archive binaries are linked/cached cleanly in browser memory/session rather than re-uploaded into Supabase Storage buckets.
- **Fallback (`ArtworkResolver.ts`):** When Cover Art Archive returns HTTP `404` or is unreachable, VELORA falls back safely to curated local artwork (`isFallback: true`).
