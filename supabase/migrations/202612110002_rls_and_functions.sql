-- VELORA Phase 01 - Row Level Security Policies & Atomic RPC Functions
-- Uses `(select auth.uid())` and explicit `TO authenticated` / `TO anon` clauses.

-- Enable RLS on all public schema tables
ALTER TABLE public.genres ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlist_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liked_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listening_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;

-- Catalogue Read Policies (publicly readable catalogue metadata; zero client mutation access)
CREATE POLICY "catalogue_genres_select" ON public.genres
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "catalogue_artists_select" ON public.artists
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "catalogue_albums_select" ON public.albums
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "catalogue_album_artists_select" ON public.album_artists
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "catalogue_tracks_select" ON public.tracks
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "catalogue_track_artists_select" ON public.track_artists
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "catalogue_track_editions_select" ON public.track_editions
  FOR SELECT TO anon, authenticated USING (true);

-- Profiles: strictly self-access only
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (select auth.uid()));

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = (select auth.uid()));

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (select auth.uid()))
  WITH CHECK (id = (select auth.uid()));

CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE TO authenticated
  USING (id = (select auth.uid()));

-- Playlists:
-- 1) Public/system playlists readable by everyone (private/unlisted stay hidden from general scans)
-- 2) Owners can read/insert/update/delete ONLY their non-system playlists
CREATE POLICY "playlists_select_public_or_system" ON public.playlists
  FOR SELECT TO anon, authenticated
  USING (visibility = 'public' OR is_system = true);

CREATE POLICY "playlists_select_own" ON public.playlists
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE POLICY "playlists_insert_own" ON public.playlists
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND is_system = false);

CREATE POLICY "playlists_update_own" ON public.playlists
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()) AND is_system = false)
  WITH CHECK (user_id = (select auth.uid()) AND is_system = false);

CREATE POLICY "playlists_delete_own" ON public.playlists
  FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()) AND is_system = false);

-- Playlist Tracks:
-- Prevents indirect writes into another user's playlist UUID
CREATE POLICY "playlist_tracks_select_accessible" ON public.playlist_tracks
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.playlists p
      WHERE p.id = playlist_tracks.playlist_id
        AND (p.visibility = 'public' OR p.is_system = true OR p.user_id = (select auth.uid()))
    )
  );

CREATE POLICY "playlist_tracks_insert_own" ON public.playlist_tracks
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.playlists p
      WHERE p.id = playlist_tracks.playlist_id
        AND p.user_id = (select auth.uid())
        AND p.is_system = false
    )
  );

CREATE POLICY "playlist_tracks_update_own" ON public.playlist_tracks
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.playlists p
      WHERE p.id = playlist_tracks.playlist_id
        AND p.user_id = (select auth.uid())
        AND p.is_system = false
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.playlists p
      WHERE p.id = playlist_tracks.playlist_id
        AND p.user_id = (select auth.uid())
        AND p.is_system = false
    )
  );

CREATE POLICY "playlist_tracks_delete_own" ON public.playlist_tracks
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.playlists p
      WHERE p.id = playlist_tracks.playlist_id
        AND p.user_id = (select auth.uid())
        AND p.is_system = false
    )
  );

-- Liked Tracks: strictly self-access
CREATE POLICY "liked_tracks_select_own" ON public.liked_tracks
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE POLICY "liked_tracks_insert_own" ON public.liked_tracks
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "liked_tracks_delete_own" ON public.liked_tracks
  FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

-- Listening History: strictly self-access
CREATE POLICY "listening_history_select_own" ON public.listening_history
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE POLICY "listening_history_insert_own" ON public.listening_history
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "listening_history_update_own" ON public.listening_history
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "listening_history_delete_own" ON public.listening_history
  FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

-- User Settings: strictly self-access
CREATE POLICY "user_settings_select_own" ON public.user_settings
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE POLICY "user_settings_insert_own" ON public.user_settings
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "user_settings_update_own" ON public.user_settings
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- User Devices: strictly self-access
CREATE POLICY "user_devices_select_own" ON public.user_devices
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE POLICY "user_devices_insert_own" ON public.user_devices
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "user_devices_update_own" ON public.user_devices
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "user_devices_delete_own" ON public.user_devices
  FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

-- Atomic Playlist Track Operations
CREATE OR REPLACE FUNCTION public.add_track_to_playlist(
  p_playlist_id UUID,
  p_track_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_next_pos INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.playlists p
    WHERE p.id = p_playlist_id AND p.user_id = v_uid AND p.is_system = false
  ) THEN
    RAISE EXCEPTION 'Not authorized to modify this playlist' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.playlist_tracks pt
    WHERE pt.playlist_id = p_playlist_id AND pt.track_id = p_track_id
  ) THEN
    RETURN;
  END IF;

  SELECT COALESCE(MAX(position), -1) + 1 INTO v_next_pos
  FROM public.playlist_tracks
  WHERE playlist_id = p_playlist_id;

  INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
  VALUES (p_playlist_id, p_track_id, v_next_pos);
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_track_from_playlist(
  p_playlist_id UUID,
  p_track_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.playlists p
    WHERE p.id = p_playlist_id AND p.user_id = v_uid AND p.is_system = false
  ) THEN
    RAISE EXCEPTION 'Not authorized to modify this playlist' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.playlist_tracks
  WHERE playlist_id = p_playlist_id AND track_id = p_track_id;

  WITH ordered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY position ASC, added_at ASC) - 1 AS new_pos
    FROM public.playlist_tracks
    WHERE playlist_id = p_playlist_id
  )
  UPDATE public.playlist_tracks pt
  SET position = ordered.new_pos
  FROM ordered
  WHERE pt.id = ordered.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reorder_playlist_tracks(
  p_playlist_id UUID,
  p_track_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_existing_count INTEGER;
  v_matching_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.playlists p
    WHERE p.id = p_playlist_id AND p.user_id = v_uid AND p.is_system = false
  ) THEN
    RAISE EXCEPTION 'Not authorized to modify this playlist' USING ERRCODE = '42501';
  END IF;

  SELECT COUNT(*) INTO v_existing_count
  FROM public.playlist_tracks
  WHERE playlist_id = p_playlist_id;

  SELECT COUNT(DISTINCT x.tid) INTO v_matching_count
  FROM unnest(p_track_ids) AS x(tid)
  JOIN public.playlist_tracks pt
    ON pt.playlist_id = p_playlist_id AND pt.track_id = x.tid;

  IF v_existing_count <> COALESCE(array_length(p_track_ids, 1), 0)
     OR v_existing_count <> v_matching_count THEN
    RAISE EXCEPTION 'Track list does not match current playlist tracks' USING ERRCODE = '22023';
  END IF;

  WITH input_order AS (
    SELECT tid, ord - 1 AS new_pos
    FROM unnest(p_track_ids) WITH ORDINALITY AS t(tid, ord)
  )
  UPDATE public.playlist_tracks pt
  SET position = input_order.new_pos
  FROM input_order
  WHERE pt.playlist_id = p_playlist_id AND pt.track_id = input_order.tid;
END;
$$;

-- Regenerate or revoke playlist share token safely
CREATE OR REPLACE FUNCTION public.update_playlist_sharing(
  p_playlist_id UUID,
  p_visibility TEXT,
  p_regenerate_token BOOLEAN DEFAULT false
)
RETURNS TABLE(id UUID, visibility TEXT, share_token UUID)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (select auth.uid());
  v_current_token UUID;
  v_next_token UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_visibility NOT IN ('private', 'unlisted', 'public') THEN
    RAISE EXCEPTION 'Invalid visibility value' USING ERRCODE = '22023';
  END IF;

  SELECT p.share_token INTO v_current_token
  FROM public.playlists p
  WHERE p.id = p_playlist_id AND p.user_id = v_uid AND p.is_system = false;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not authorized to modify sharing on this playlist' USING ERRCODE = '42501';
  END IF;

  IF p_visibility = 'private' THEN
    v_next_token := NULL;
  ELSIF p_regenerate_token OR v_current_token IS NULL THEN
    v_next_token := gen_random_uuid();
  ELSE
    v_next_token := v_current_token;
  END IF;

  RETURN QUERY
  UPDATE public.playlists p
  SET visibility = p_visibility,
      share_token = v_next_token
  WHERE p.id = p_playlist_id AND p.user_id = v_uid
  RETURNING p.id, p.visibility, p.share_token;
END;
$$;

-- Controlled Share Lookup (NEVER exposes private playlists or owner email/user_id PII)
CREATE OR REPLACE FUNCTION public.get_shared_playlist(
  p_playlist_id UUID DEFAULT NULL,
  p_slug TEXT DEFAULT NULL,
  p_share_token UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pl RECORD;
  v_tracks JSONB;
  v_creator TEXT;
BEGIN
  SELECT p.*
  INTO v_pl
  FROM public.playlists p
  WHERE (p_playlist_id IS NOT NULL AND p.id = p_playlist_id)
     OR (p_slug IS NOT NULL AND p.slug = p_slug)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Enforce strict access rules:
  -- 1) Public/system playlist: readable
  -- 2) Unlisted playlist: readable only with valid matching share_token or by owner
  -- 3) Private playlist: readable ONLY by authenticated owner (never via share_token)
  IF NOT (
    v_pl.is_system = true
    OR v_pl.visibility = 'public'
    OR (v_uid IS NOT NULL AND v_pl.user_id = v_uid)
    OR (
      v_pl.visibility = 'unlisted'
      AND p_share_token IS NOT NULL
      AND v_pl.share_token IS NOT NULL
      AND v_pl.share_token = p_share_token
    )
  ) THEN
    RETURN NULL;
  END IF;

  IF v_pl.user_id IS NOT NULL THEN
    SELECT display_name INTO v_creator FROM public.profiles WHERE id = v_pl.user_id;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'trackId', t.id,
        'trackSlug', t.slug,
        'position', pt.position
      )
      ORDER BY pt.position ASC
    ),
    '[]'::jsonb
  )
  INTO v_tracks
  FROM public.playlist_tracks pt
  JOIN public.tracks t ON t.id = pt.track_id
  WHERE pt.playlist_id = v_pl.id;

  RETURN jsonb_build_object(
    'id', v_pl.id,
    'slug', v_pl.slug,
    'name', v_pl.name,
    'description', v_pl.description,
    'artworkUrl', v_pl.artwork_url,
    'category', v_pl.category,
    'visibility', v_pl.visibility,
    'isSystem', v_pl.is_system,
    'isOwner', (v_uid IS NOT NULL AND v_pl.user_id = v_uid),
    'creatorName', COALESCE(v_creator, v_pl.creator_name, 'VELORA Listener'),
    'tracks', v_tracks
  );
END;
$$;
