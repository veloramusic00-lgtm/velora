-- VELORA Phase 10 - Security Hardening, Private Track Ownership, Clean Signup Defaults

-- 1. Support owner-scoped private tracks (local imports / user vault) separately from public catalog
ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tracks_owner_user_id ON public.tracks(owner_user_id)
  WHERE owner_user_id IS NOT NULL;

DROP POLICY IF EXISTS catalogue_tracks_select ON public.tracks;
CREATE POLICY catalogue_tracks_select
  ON public.tracks
  FOR SELECT
  TO anon, authenticated
  USING (owner_user_id IS NULL OR owner_user_id = (SELECT auth.uid()));

-- 2. Harden handle_new_user() trigger defaults (no legacy 'velora-crimson' or '(Demo)' flags)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_raw_name TEXT;
  v_display_name TEXT;
  v_base_username TEXT;
  v_candidate TEXT;
  v_suffix TEXT;
  v_avatar TEXT;
BEGIN
  v_raw_name := COALESCE(
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.raw_user_meta_data ->> 'name',
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'Listener'
  );
  v_display_name := LEFT(COALESCE(NULLIF(trim(v_raw_name), ''), 'Listener'), 80);

  v_base_username := regexp_replace(lower(COALESCE(split_part(COALESCE(NEW.email, ''), '@', 1), 'listener')), '[^a-z0-9_.]+', '', 'g');
  IF char_length(v_base_username) < 3 THEN
    v_base_username := 'listener';
  END IF;
  v_suffix := substr(replace(NEW.id::text, '-', ''), 1, 6);
  v_candidate := LEFT(v_base_username, 24) || '_' || v_suffix;

  v_avatar := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture', '')), '');

  INSERT INTO public.profiles (id, display_name, username, avatar_url)
  VALUES (NEW.id, v_display_name, v_candidate, v_avatar)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_settings (
    user_id,
    theme,
    audio_preferences,
    playback_preferences,
    interface_preferences,
    notification_preferences
  )
  VALUES (
    NEW.id,
    'spotify-android',
    '{"preferLosslessBadges": true, "showCodecInPlayerBar": true, "preferredFormat": "FLAC (Lossless)", "eq": {"enabled": true, "activePresetId": "flat", "gains": [0,0,0,0,0,0,0,0,0,0], "customPresets": []}}'::jsonb,
    '{"autoplay": true, "crossfadeSec": 0, "gaplessPlayback": true, "volumeNormalisation": false, "defaultQualityPreference": "High Quality", "demoAudioSynthEnabled": false}'::jsonb,
    '{"language": "English", "startScreen": "Home", "compactDensity": false, "reducedMotionOverride": false, "defaultViewMode": "grid", "saveListeningHistory": true, "saveRecentSearches": true, "followSystemPreference": false}'::jsonb,
    '{"showActionToasts": true, "newReleaseAlerts": true}'::jsonb
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 3. Harden upsert_open_track_record():
--    - Prevent overwriting curated public catalog rows or other users' private tracks
--    - Keep local-* / user-owned tracks strictly scoped by owner_user_id = auth.uid()
--    - Respect actual downloadEligible flag instead of hardcoding true
--    - Restrict open-provider asset URLs to verified open-license hosts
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
  v_raw_slug TEXT := LEFT(trim(COALESCE(p_slug, '')), 140);
  v_is_local BOOLEAN := (
    v_raw_slug LIKE 'local-%'
    OR COALESCE(p_audio_metadata->>'ownershipClass', '') = 'user-owned'
    OR COALESCE(p_provider, '') = 'supabase-storage'
  );
  v_slug TEXT;
  v_title TEXT := LEFT(trim(COALESCE(p_title, '')), 240);
  v_artist TEXT := LEFT(trim(COALESCE(p_artist_display_name, 'Independent Artist')), 180);
  v_dur INTEGER := GREATEST(1, COALESCE(p_duration_seconds, 1));
  v_track_id UUID;
  v_existing_owner UUID;
  v_download_eligible BOOLEAN := COALESCE((p_audio_metadata->>'downloadEligible')::boolean, false);
  v_trusted_open_url BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register library tracks' USING ERRCODE = '42501';
  END IF;

  IF v_raw_slug = '' OR v_title = '' THEN
    RAISE EXCEPTION 'Track slug and title are required' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_audio_metadata->>'isDemonstration', 'false') = 'true' THEN
    RAISE EXCEPTION 'Demonstration tracks cannot be registered as verified user library records' USING ERRCODE = '22023';
  END IF;

  IF v_is_local THEN
    v_slug := LEFT('user-' || substr(replace(v_uid::text, '-', ''), 1, 8) || '-' || v_raw_slug, 160);
  ELSE
    v_slug := LEFT(v_raw_slug, 160);
  END IF;

  SELECT id, owner_user_id
  INTO v_track_id, v_existing_owner
  FROM public.tracks
  WHERE slug = v_slug
  LIMIT 1;

  IF v_track_id IS NULL THEN
    INSERT INTO public.tracks (
      slug,
      owner_user_id,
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
      CASE WHEN v_is_local THEN v_uid ELSE NULL END,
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
    ON CONFLICT (slug) DO NOTHING
    RETURNING id INTO v_track_id;

    IF v_track_id IS NULL THEN
      SELECT id, owner_user_id INTO v_track_id, v_existing_owner
      FROM public.tracks
      WHERE slug = v_slug
      LIMIT 1;
    END IF;
  ELSIF v_existing_owner = v_uid THEN
    UPDATE public.tracks
    SET
      title = v_title,
      artist_display_name = v_artist,
      duration_seconds = v_dur,
      artwork_url = COALESCE(NULLIF(trim(COALESCE(p_artwork_url, '')), ''), artwork_url),
      isrc = COALESCE(NULLIF(trim(COALESCE(p_isrc, '')), ''), isrc),
      updated_at = timezone('utc', now())
    WHERE id = v_track_id;
  END IF;

  IF NOT v_is_local
     AND p_provider IN ('audius', 'internet-archive', 'jamendo')
     AND p_audio_url IS NOT NULL
  THEN
    v_trusted_open_url := (
      p_audio_url ~* '^https://([a-z0-9-]+\.)?audius\.co/'
      OR p_audio_url ~* '^https://([a-z0-9-]+\.)?archive\.org/'
      OR p_audio_url ~* '^https://([a-z0-9-]+\.)?jamendo\.com/'
    );

    IF v_trusted_open_url AND NOT EXISTS (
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
        CASE WHEN v_download_eligible THEN 'open-license' ELSE 'licensed-stream' END,
        v_download_eligible,
        p_provider
      );
    END IF;
  END IF;

  RETURN v_track_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_open_track_record(TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT[], JSONB, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_open_track_record(TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT[], JSONB, TEXT, TEXT, TEXT) TO authenticated;
