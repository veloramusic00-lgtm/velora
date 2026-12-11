# Phase 04: Multi-Key Duplicate Detection (`DuplicateDetector.ts`)

## Classification Outcomes
`src/music/duplicates/DuplicateDetector.ts` separates true binary duplicates from distinct quality encodings and releases:
1. `identical_file`: Identical `sha256` hash (`allowRetainMultipleVersions: false`).
2. `different_edition`: Same ISRC or MBID, or matching title+artist, when normalized `editionTag` values differ (e.g., Studio vs Live vs Remaster) (`allowRetainMultipleVersions: true`).
3. `different_encoding`: Matching ISRC or MusicBrainz Recording ID with different codec, sample rate, or bit depth (retains lossless + lossy masters safely) (`allowRetainMultipleVersions: true`).
4. `different_master`: Matching ISRC/MBID across different audio encodings/masters with differing durations (`allowRetainMultipleVersions: true`).
5. `probable_duplicate`: Fuzzy title + artist string similarity (`>= 0.90`) with compatible duration (`<= 3s` delta) (`allowRetainMultipleVersions: true`).
6. `unique`: Distinct recording with no overlap in existing pool.
