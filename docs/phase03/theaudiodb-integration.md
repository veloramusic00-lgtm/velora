# TheAudioDB Integration

VELORA integrates TheAudioDB API v1 through the `metadata-proxy` Supabase Edge Function. The browser never receives or constructs an upstream TheAudioDB URL. The function reads `THEAUDIODB_API_KEY` from its server-side Supabase secrets; it has no built-in fallback. The public development key `123` is usable only if it is explicitly configured as that secret.

## Credentials and deployment

- Configure `THEAUDIODB_API_KEY` as a Supabase Edge Function secret. For development, the value may be `123`; use a properly licensed key for production. A missing or blank secret returns a clear `501` response.
- Never add this key to frontend environment variables, `VITE_*` settings, or browser code.
- `supabase/config.toml` sets `verify_jwt = true` for `metadata-proxy`. Deployments must retain JWT verification and must not use `--no-verify-jwt`. The Supabase client sends an authenticated user's access token when available; unauthenticated calls need a JWT-compatible anon key in the configured bearer authorization. A publishable key alone is not an end-user JWT.
- This repository change does not deploy the function or alter the live project's settings. The existing deployment must be updated separately before its behavior matches this configuration.
- JWT verification validates the caller token, not whether the caller is a signed-in user when a public anon JWT is used; it is not a substitute for application-level authorization or quota controls.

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

- 12-hour in-memory response cache, capped at 250 entries per Edge Function isolate
- In-flight request deduplication
- Conservative 1 request/sec server-side queue
- 9-second upstream timeout
- At most two retries for HTTP `429`, `503`, and transient network/timeout failures, with exponential backoff and capped `Retry-After` support
- Existing MusicBrainz, AcoustID and Jamendo providers remain unchanged

## Licensing

The public development key `123` is intended for development and testing, and TheAudioDB's free tier is not suitable for commercial production use. Commercial applications must obtain the appropriate TheAudioDB licence/API key and must review current attribution, caching, redistribution and artwork terms before deployment.

VELORA stores metadata provenance and provider IDs only; it does not grant redistribution, download or streaming rights for TheAudioDB artwork or metadata. Any production use requires a manual legal/licensing review.
