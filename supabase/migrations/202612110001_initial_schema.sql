-- VELORA Phase 01 - Initial Normalized PostgreSQL Schema
-- Covers: profiles, genres, artists, albums, album_artists, tracks, track_artists,
-- track_editions, playlists, playlist_tracks, liked_tracks, user_devices,
-- listening_history, and user_settings.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared UTC updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- 1. Genres lookup
CREATE TABLE IF NOT EXISTS public.genres (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  accent_tint TEXT,
  artwork_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_genres_updated_at
  BEFORE UPDATE ON public.genres
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. User Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  username TEXT UNIQUE CHECK (username IS NULL OR username ~ '^[a-z0-9_.]{3,32}$'),
  avatar_url TEXT,
  bio TEXT NOT NULL DEFAULT '' CHECK (char_length(bio) <= 500),
  country_code TEXT CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  favourite_genres TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Prevent modification of protected identity columns on profile updates
CREATE OR REPLACE FUNCTION public.protect_profile_identity_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.id := OLD.id;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_protect_identity
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_identity_fields();

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Artists
CREATE TABLE IF NOT EXISTS public.artists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'International',
  biography TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  country TEXT,
  monthly_listeners_label TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_artists_updated_at
  BEFORE UPDATE ON public.artists
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Albums
CREATE TABLE IF NOT EXISTS public.albums (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  artist_id UUID NOT NULL REFERENCES public.artists(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  artwork_url TEXT,
  release_date DATE,
  album_type TEXT NOT NULL DEFAULT 'Album'
    CHECK (album_type IN ('Album', 'EP', 'Single', 'Live', 'Compilation')),
  language TEXT NOT NULL DEFAULT 'English',
  genre_slugs TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  related_album_slugs TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_trending BOOLEAN NOT NULL DEFAULT false,
  is_new_release BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_albums_artist_id ON public.albums(artist_id);

CREATE TRIGGER trg_albums_updated_at
  BEFORE UPDATE ON public.albums
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.album_artists (
  album_id UUID NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  artist_id UUID NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'primary' CHECK (role IN ('primary', 'featured', 'collective')),
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (album_id, artist_id, role)
);

CREATE INDEX IF NOT EXISTS idx_album_artists_artist_id ON public.album_artists(artist_id);

-- 5. Tracks (album_id nullable to support standalone singles and compilations)
CREATE TABLE IF NOT EXISTS public.tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  album_id UUID REFERENCES public.albums(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  artist_display_name TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  track_number INTEGER CHECK (track_number IS NULL OR track_number > 0),
  disc_number INTEGER NOT NULL DEFAULT 1 CHECK (disc_number > 0),
  isrc TEXT,
  language TEXT NOT NULL DEFAULT 'English',
  explicit BOOLEAN NOT NULL DEFAULT false,
  artwork_url TEXT,
  genre_slugs TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  waveform_peaks JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(waveform_peaks) = 'array'),
  synth_chord_hz JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(synth_chord_hz) = 'array'),
  audio_metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(audio_metadata) = 'object'),
  lyrics JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(lyrics) = 'array'),
  has_verified_sync BOOLEAN NOT NULL DEFAULT false,
  is_trending BOOLEAN NOT NULL DEFAULT false,
  is_popular BOOLEAN NOT NULL DEFAULT false,
  is_new_release BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_tracks_album_id ON public.tracks(album_id);
CREATE INDEX IF NOT EXISTS idx_tracks_trending ON public.tracks(is_trending) WHERE is_trending = true;

CREATE TRIGGER trg_tracks_updated_at
  BEFORE UPDATE ON public.tracks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.track_artists (
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  artist_id UUID NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'primary' CHECK (role IN ('primary', 'featured', 'composer', 'producer')),
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, artist_id, role)
);

CREATE INDEX IF NOT EXISTS idx_track_artists_artist_id ON public.track_artists(artist_id);

-- Future-ready audio editions/variants without storing binaries or external stream URLs
CREATE TABLE IF NOT EXISTS public.track_editions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  edition_label TEXT NOT NULL DEFAULT 'Demonstration Profile',
  codec TEXT NOT NULL,
  bit_depth SMALLINT CHECK (bit_depth IS NULL OR bit_depth IN (16, 24, 32)),
  sample_rate_hz INTEGER CHECK (sample_rate_hz IS NULL OR sample_rate_hz > 0),
  bitrate_kbps INTEGER CHECK (bitrate_kbps IS NULL OR bitrate_kbps > 0),
  is_lossless BOOLEAN NOT NULL DEFAULT false,
  is_demonstration BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_track_editions_track_id ON public.track_editions(track_id);

-- 6. Playlists (private by default for user playlists; editorial/system curated allowed)
CREATE TABLE IF NOT EXISTS public.playlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  artwork_url TEXT,
  category TEXT NOT NULL DEFAULT 'User' CHECK (category IN ('User', 'Recommended', 'Curated', 'System')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'unlisted', 'public')),
  share_token UUID UNIQUE,
  is_system BOOLEAN NOT NULL DEFAULT false,
  is_trending BOOLEAN NOT NULL DEFAULT false,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  tag_label TEXT,
  creator_name TEXT,
  source_local_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_playlist_owner_vs_system CHECK (
    (is_system = true AND user_id IS NULL) OR (is_system = false AND user_id IS NOT NULL)
  ),
  CONSTRAINT uq_playlists_user_source_local UNIQUE (user_id, source_local_id)
);

CREATE INDEX IF NOT EXISTS idx_playlists_user_id ON public.playlists(user_id);
CREATE INDEX IF NOT EXISTS idx_playlists_visibility ON public.playlists(visibility);
CREATE INDEX IF NOT EXISTS idx_playlists_share_token ON public.playlists(share_token) WHERE share_token IS NOT NULL;

CREATE TRIGGER trg_playlists_updated_at
  BEFORE UPDATE ON public.playlists
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Playlist Tracks
CREATE TABLE IF NOT EXISTS public.playlist_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  playlist_id UUID NOT NULL REFERENCES public.playlists(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  added_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_playlist_tracks_playlist_track UNIQUE (playlist_id, track_id),
  CONSTRAINT uq_playlist_tracks_playlist_pos UNIQUE (playlist_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS idx_playlist_tracks_playlist_pos ON public.playlist_tracks(playlist_id, position);
CREATE INDEX IF NOT EXISTS idx_playlist_tracks_track_id ON public.playlist_tracks(track_id);

-- 8. Liked Tracks
CREATE TABLE IF NOT EXISTS public.liked_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_liked_tracks_user_track UNIQUE (user_id, track_id)
);

CREATE INDEX IF NOT EXISTS idx_liked_tracks_user_created ON public.liked_tracks(user_id, created_at DESC);

-- 9. Registered User Devices (non-sensitive metadata only; zero secrets/tokens)
CREATE TABLE IF NOT EXISTS public.user_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_fingerprint TEXT NOT NULL,
  device_name TEXT NOT NULL CHECK (char_length(trim(device_name)) BETWEEN 1 AND 120),
  platform TEXT NOT NULL CHECK (char_length(trim(platform)) BETWEEN 1 AND 60),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_user_devices_fingerprint UNIQUE (user_id, device_fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_user_id ON public.user_devices(user_id, last_active_at DESC);

-- 10. Listening History
CREATE TABLE IF NOT EXISTS public.listening_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  progress_seconds INTEGER NOT NULL DEFAULT 0 CHECK (progress_seconds >= 0),
  completed BOOLEAN NOT NULL DEFAULT false,
  device_id UUID REFERENCES public.user_devices(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_listening_history_user_played ON public.listening_history(user_id, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_listening_history_track_id ON public.listening_history(track_id);

-- 11. User Settings (1:1 with profiles)
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'velora-crimson' CHECK (theme IN ('velora-crimson', 'ember-glass')),
  audio_preferences JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(audio_preferences) = 'object'),
  playback_preferences JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(playback_preferences) = 'object'),
  interface_preferences JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(interface_preferences) = 'object'),
  notification_preferences JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(notification_preferences) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile and user_settings on auth.users signup (handles Google OAuth & Email safely)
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
    'velora-crimson',
    '{"preferLosslessBadges": true, "showCodecInPlayerBar": true, "eq": {"enabled": true, "activePresetId": "flat", "gains": [0,0,0,0,0,0,0,0,0,0], "customPresets": []}}'::jsonb,
    '{"autoplay": true, "crossfadeSec": 3, "gaplessPlayback": true, "volumeNormalisation": false, "defaultQualityPreference": "High Resolution (Demo)", "demoAudioSynthEnabled": true}'::jsonb,
    '{"language": "English", "startScreen": "Home", "compactDensity": false, "reducedMotionOverride": false, "defaultViewMode": "grid", "saveListeningHistory": true, "saveRecentSearches": true}'::jsonb,
    '{"showActionToasts": true, "newReleaseAlerts": true}'::jsonb
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
