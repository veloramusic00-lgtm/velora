# TheAudioDB Integration

VELORA integrates TheAudioDB API v1 through the `metadata-proxy` Supabase Edge Function. The browser never receives or constructs an upstream TheAudioDB URL, and the provider uses development key `123`.

## Supported endpoints

The proxy accepts only these endpoint names:

- `search_artist`: artist search
- `artist_lookup`: artist lookup by TheAudioDB ID
- `artist_mbid_lookup`: artist lookup by MusicBrainz artist MBID
- `search_album`: album search
- `album_lookup`: album lookup by TheAudioDB ID
- `album_mbid_lookup`: album lookup by MusicBrainz release/release-group MBID
- `search_track`: track search
- `track_lookup`: track lookup by TheAudioDB track ID
- `tracks_by_album_lookup`: track list lookup by TheAudioDB album ID
- `track_mbid_lookup`: track lookup by MusicBrainz recording MBID

IDs and MBIDs are validated before use. Search text is length-limited and control characters are rejected. The upstream host and URL paths are fixed; callers cannot supply arbitrary URLs.

## Reliability and caching

- 12-hour in-memory response cache
- In-flight request deduplication
- Conservative 1 request/sec server-side queue
- 9-second upstream timeout
- Backoff for HTTP `429`, `503`, and timeout responses
- Existing MusicBrainz, AcoustID and Jamendo providers remain unchanged

## Licensing

The public development key `123` is intended for development and testing, and TheAudioDB's free tier is not suitable for commercial production use. Commercial applications must obtain the appropriate TheAudioDB licence/API key and must review current attribution, caching, redistribution and artwork terms before deployment.

VELORA stores metadata provenance and provider IDs only; it does not grant redistribution, download or streaming rights for TheAudioDB artwork or metadata. Any production use requires a manual legal/licensing review.
