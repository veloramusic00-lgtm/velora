-- VELORA Phase 09 - Theme CHECK Fix, Verified Demo Catalog Cleanup & Open Track Persistence RPC

-- 1. Support Spotify Android dark default theme alongside Velora Crimson and Ember Glass
ALTER TABLE public.user_settings DROP CONSTRAINT IF EXISTS user_settings_theme_check;
ALTER TABLE public.user_settings
  ADD CONSTRAINT user_settings_theme_check
  CHECK (theme IN ('spotify-android', 'velora-crimson', 'ember-glass'));
ALTER TABLE public.user_settings ALTER COLUMN theme SET DEFAULT 'spotify-android';

-- 2. Safely remove ONLY unreferenced seeded demonstration playlists, tracks, albums & artists
DELETE FROM public.playlist_tracks pt
USING public.playlists p
WHERE pt.playlist_id = p.id
  AND p.is_system = true
  AND p.slug IN (
    'pl-fock-fest-2025',
    'pl-midnight-confessions',
    'pl-starlit-reverie',
    'pl-hindi-night-room',
    'pl-audiophile-reference'
  );

DELETE FROM public.playlists p
WHERE p.is_system = true
  AND p.slug IN (
    'pl-fock-fest-2025',
    'pl-midnight-confessions',
    'pl-starlit-reverie',
    'pl-hindi-night-room',
    'pl-audiophile-reference'
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.playlist_tracks pt WHERE pt.playlist_id = p.id
  );

DELETE FROM public.track_editions te
USING public.tracks t
WHERE te.track_id = t.id
  AND COALESCE(t.audio_metadata->>'isDemonstration', 'false') = 'true'
  AND NOT EXISTS (SELECT 1 FROM public.liked_tracks lt WHERE lt.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.listening_history lh WHERE lh.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.playlist_tracks pt WHERE pt.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.audio_assets aa WHERE aa.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.user_library_items uli WHERE uli.track_id = t.id);

DELETE FROM public.track_artists ta
USING public.tracks t
WHERE ta.track_id = t.id
  AND COALESCE(t.audio_metadata->>'isDemonstration', 'false') = 'true'
  AND NOT EXISTS (SELECT 1 FROM public.liked_tracks lt WHERE lt.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.listening_history lh WHERE lh.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.playlist_tracks pt WHERE pt.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.audio_assets aa WHERE aa.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.user_library_items uli WHERE uli.track_id = t.id);

DELETE FROM public.tracks t
WHERE COALESCE(t.audio_metadata->>'isDemonstration', 'false') = 'true'
  AND NOT EXISTS (SELECT 1 FROM public.liked_tracks lt WHERE lt.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.listening_history lh WHERE lh.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.playlist_tracks pt WHERE pt.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.audio_assets aa WHERE aa.track_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.user_library_items uli WHERE uli.track_id = t.id);

DELETE FROM public.album_artists aa
USING public.albums a
WHERE aa.album_id = a.id
  AND a.slug IN (
    'alb-midnight-confessions',
    'alb-fock-fest-2025',
    'alb-starlit-reverie',
    'alb-late-quartet',
    'alb-raat-ke-musafir',
    'alb-saanjh-sessions',
    'alb-raga-darbar',
    'alb-velvet-nocturnes',
    'alb-analog-voltage',
    'alb-cedar-sessions',
    'alb-quiet-harbour'
  )
  AND NOT EXISTS (SELECT 1 FROM public.tracks t WHERE t.album_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.releases r WHERE r.album_id = a.id);

DELETE FROM public.albums a
WHERE a.slug IN (
    'alb-midnight-confessions',
    'alb-fock-fest-2025',
    'alb-starlit-reverie',
    'alb-late-quartet',
    'alb-raat-ke-musafir',
    'alb-saanjh-sessions',
    'alb-raga-darbar',
    'alb-velvet-nocturnes',
    'alb-analog-voltage',
    'alb-cedar-sessions',
    'alb-quiet-harbour'
  )
  AND NOT EXISTS (SELECT 1 FROM public.tracks t WHERE t.album_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.releases r WHERE r.album_id = a.id);

DELETE FROM public.artists ar
WHERE ar.slug IN (
    'art-alexiao',
    'art-budiarti',
    'art-meera-sen',
    'art-aarav-kapoor',
    'art-julian-hale',
    'art-kabir-mehta'
  )
  AND NOT EXISTS (SELECT 1 FROM public.albums al WHERE al.artist_id = ar.id)
  AND NOT EXISTS (SELECT 1 FROM public.track_artists ta WHERE ta.artist_id = ar.id)
  AND NOT EXISTS (SELECT 1 FROM public.album_artists aa WHERE aa.artist_id = ar.id);

-- 3. Authenticated helper RPC to register genuine open-license / user-imported tracks for FK persistence
CREATE OR REPLACE FUNCTION public.upsert_open_track_record(
  p_slug TEXT,
  p_title TEXT,
  p_artist_display_name TEXT,
  p_duration_seconds INTEGER,
  p_artwork_url TEXT DEFAULT NULL,
  p_language TEXT DEFAULT 'English',
  p_genre_slugs TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_audio_metadata JSONB DEFAULT '{}'::jsonb,
  p_isrc TEXT DEFAULT NULL,
  p_provider TEXT DEFAULT NULL,
  p_audio_url TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_slug TEXT := LEFT(trim(COALESCE(p_slug, '')), 160);
  v_title TEXT := LEFT(trim(COALESCE(p_title, '')), 240);
  v_artist TEXT := LEFT(trim(COALESCE(p_artist_display_name, 'Independent Artist')), 180);
  v_dur INTEGER := GREATEST(1, COALESCE(p_duration_seconds, 1));
  v_track_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register library tracks' USING ERRCODE = '42501';
  END IF;

  IF v_slug = '' OR v_title = '' THEN
    RAISE EXCEPTION 'Track slug and title are required' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_audio_metadata->>'isDemonstration', 'false') = 'true' THEN
    RAISE EXCEPTION 'Demonstration tracks cannot be registered as verified user library records' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.tracks (
    slug,
    album_id,
    title,
    artist_display_name,
    duration_seconds,
    isrc,
    language,
    artwork_url,
    genre_slugs,
    audio_metadata,
    metadata_status
  )
  VALUES (
    v_slug,
    NULL,
    v_title,
    v_artist,
    v_dur,
    NULLIF(trim(COALESCE(p_isrc, '')), ''),
    COALESCE(NULLIF(trim(p_language), ''), 'English'),
    NULLIF(trim(COALESCE(p_artwork_url, '')), ''),
    COALESCE(p_genre_slugs, ARRAY[]::TEXT[]),
    COALESCE(p_audio_metadata, '{}'::jsonb) || '{"isDemonstration": false}'::jsonb,
    'probable'
  )
  ON CONFLICT (slug) DO UPDATE
  SET
    title = EXCLUDED.title,
    artist_display_name = EXCLUDED.artist_display_name,
    duration_seconds = EXCLUDED.duration_seconds,
    artwork_url = COALESCE(EXCLUDED.artwork_url, public.tracks.artwork_url),
    isrc = COALESCE(EXCLUDED.isrc, public.tracks.isrc),
    updated_at = timezone('utc', now())
  RETURNING id INTO v_track_id;

  IF p_provider IN ('audius', 'internet-archive', 'jamendo', 'authorized-https')
     AND p_audio_url IS NOT NULL
     AND p_audio_url ~* '^https://'
  THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.audio_assets
      WHERE track_id = v_track_id
        AND storage_provider = p_provider
        AND source_key = v_slug
    ) THEN
      INSERT INTO public.audio_assets (
        track_id,
        owner_user_id,
        storage_provider,
        source_key,
        external_url,
        codec,
        container_format,
        availability_status,
        ownership_class,
        download_eligible,
        attribution
      )
      VALUES (
        v_track_id,
        NULL,
        p_provider,
        v_slug,
        p_audio_url,
        COALESCE(NULLIF(p_audio_metadata->>'codec', ''), 'MP3'),
        COALESCE(NULLIF(p_audio_metadata->>'container', ''), 'Stream'),
        'available',
        'open-license',
        true,
        p_provider
      );
    END IF;
  END IF;

  RETURN v_track_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_open_track_record(TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT[], JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_open_track_record(TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT[], JSONB, TEXT, TEXT, TEXT) TO authenticated;
