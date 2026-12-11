# VELORA Phase 03 — Multi-Script Ranked Search Architecture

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
