# VELORA — Multi-Script Ranked Search Architecture

## Search Engine (`src/music/search/MusicSearchEngine.ts`)
`executeCatalogueSearch` unifies search across songs, local imported audio files, artists, albums, playlists, genres, and synced listening history:

- **Unicode & Multi-Script Support:** `NFKC` normalization handles Latin, accented, punctuation, and Hindi Devanagari characters (`तुम ही हो`, `रात की गलियाँ`).
- **Transliteration Bridging:** `expandTransliterationVariants` connects Romanized phrases (`tum hi ho`, `raat ki galiyan`, `raga yaman`) with Devanagari character mappings.
- **Combined Terms & Typo Tolerance:** Tokenizes multi-word queries (`tum hi ho arijit`) across title + artist + album + language + codec fields using Damerau-Levenshtein edit distance + bigram Dice similarity.
- **Ranking Order:**
  1. Exact ISRC match (`120` base points)
  2. Exact title (`100`), prefix match (`78`), substring (`64`)
  3. Exact artist (`88`) and exact album (`80`)
  4. Multi-word token coverage (`+40` + exact token bonus)
  5. Real listening history frequency boost (never fabricated popularity numbers)
- **Performance & Control:** Debounced UI input (`180 ms`), paginated results (`Load More Songs`), deduplicated track IDs, and `AbortSignal` cancellation for external MusicBrainz / Open Audio queries.

## Automatic Provider Discovery
The search page starts external discovery automatically after the debounced query changes; there is no provider-selection step or separate provider-search action. `AudioSourceResolver` delegates eligible configured source adapters to `ProviderSearchCoordinator`, which:

- Runs at most three provider requests concurrently, with per-provider timeouts and a global deadline.
- Publishes safe, playable candidates as providers finish instead of waiting for the slowest provider.
- Cancels obsolete searches, deduplicates identical in-flight queries, and briefly caches public-provider results.
- Tracks provider failures and temporarily skips adapters that repeatedly fail.
- Deduplicates likely identical recordings while keeping identified live, remix, acoustic, and alternate versions separate; ranks exact ISRC identity and text relevance before availability, verified quality, and provider response time.

Currently searchable adapters include Audius and Internet Archive without credentials; Jamendo requires its configured client ID. Qobuz, SoundCloud, and Bandcamp remain conditional on their official authorized proxy/token configuration. Search results are not auto-played without a user action, and provider-advertised quality is not treated as verified lossless playback.
