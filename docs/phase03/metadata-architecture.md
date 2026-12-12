# VELORA Phase 03 — Metadata Architecture

## Provider Abstraction (`src/music/metadata/`)
Metadata resolution is strictly separated from audio acquisition:
- **`RateLimitedScheduler.ts`:** FIFO async queue spacing MusicBrainz requests (`>= 1050 ms`) with HTTP `429` / `503` backoff, `Retry-After` support, `AbortSignal` cancellation, and timeout guards.
- **`MusicBrainzProvider.ts`:** Official `ws/2` JSON endpoints (`/recording`, `/release`, `/release-group`, `/artist`, `/isrc`) paired with normalization & lucene query escaping.
- **`TheAudioDBProvider.ts`:** Server-routed TheAudioDB V1 adapter; its server-side key comes only from the `THEAUDIODB_API_KEY` Supabase secret (including development key `123` only when explicitly configured), with artist/album/track search and lookup, MusicBrainz-ID lookups, normalized provenance, TTL caching, in-flight deduplication, timeout and rate limiting.
- **`AcoustIDProvider.ts`:** Consent-gated acoustic fingerprint adapter (`api.acoustid.org/v2/lookup`) requiring explicit `userConsentGranted: true` plus configured client credentials.
- **`MetadataCache.ts`:** LRU bounded TTL cache with in-flight request deduplication (`getOrFetch`).
- **`metadataNormalizer.ts` & `metadataValidator.ts`:** Unicode `NFKC` normalization, punctuation standardization, Devanagari-Latin transliteration mapping, edition detection (`Remastered`, `Live`, `Acoustic`, `Radio Edit`, `Unplugged`, `Deluxe`), ISO 3901 ISRC validation, and MBID UUID checks.
- **`MetadataMerger.ts` & `MetadataResolver.ts`:** Multi-factor weighted confidence scoring (`verified`, `high_confidence`, `probable`, `needs_review`, `unmatched`) preserving user-supplied fields (`userSuppliedFields`) and per-field provenance (`MetadataFieldProvenance`).
