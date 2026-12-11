-- VELORA Phase 03 - Music Intelligence, Releases, Audio Assets, Library & RLS

-- 1. Extend existing catalogue tables additively (preserving all Phase 01 rows)
ALTER TABLE public.artists
  ADD COLUMN IF NOT EXISTS musicbrainz_artist_id UUID,
  ADD COLUMN IF NOT EXISTS sort_name TEXT,
  ADD COLUMN IF NOT EXISTS external_identifiers JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_artists_mbid_unique
  ON public.artists(musicbrainz_artist_id) WHERE musicbrainz_artist_id IS NOT NULL;

ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS musicbrainz_release_group_id UUID,
  ADD COLUMN IF NOT EXISTS musicbrainz_release_id UUID,
  ADD COLUMN IF NOT EXISTS artwork_provenance JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_albums_mb_rg_unique
  ON public.albums(musicbrainz_release_group_id) WHERE musicbrainz_release_group_id IS NOT NULL;

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS musicbrainz_recording_id UUID,
  ADD COLUMN IF NOT EXISTS edition_tag TEXT,
  ADD COLUMN IF NOT EXISTS metadata_confidence REAL
    CHECK (metadata_confidence IS NULL OR (metadata_confidence >= 0 AND metadata_confidence <= 1)),
  ADD COLUMN IF NOT EXISTS metadata_status TEXT NOT NULL DEFAULT 'unmatched'
    CHECK (metadata_status IN ('verified', 'high_confidence', 'probable', 'needs_review', 'unmatched')),
  ADD COLUMN IF NOT EXISTS metadata_provenance JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracks_mb_rec_unique
  ON public.tracks(musicbrainz_recording_id) WHERE musicbrainz_recording_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tracks_isrc
  ON public.tracks(isrc) WHERE isrc IS NOT NULL;

-- 2. Releases (distinct pressings/editions linked to albums and Cover Art Archive)
CREATE TABLE IF NOT EXISTS public.releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  album_id UUID REFERENCES public.albums(id) ON DELETE SET NULL,
  musicbrainz_release_id UUID,
  musicbrainz_release_group_id UUID,
  title TEXT NOT NULL,
  artist_display_name TEXT NOT NULL,
  release_date DATE,
  country TEXT,
  label TEXT,
  barcode TEXT,
  edition_tag TEXT,
  artwork_url TEXT,
  artwork_provenance JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(artwork_provenance) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_releases_mbid_unique
  ON public.releases(musicbrainz_release_id) WHERE musicbrainz_release_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_releases_album_id ON public.releases(album_id);

CREATE TRIGGER trg_releases_updated_at
  BEFORE UPDATE ON public.releases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Release Tracks
CREATE TABLE IF NOT EXISTS public.release_tracks (
  release_id UUID NOT NULL REFERENCES public.releases(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  disc_number INTEGER NOT NULL DEFAULT 1 CHECK (disc_number > 0),
  track_number INTEGER NOT NULL CHECK (track_number > 0),
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (release_id, track_id, disc_number, track_number)
);

CREATE INDEX IF NOT EXISTS idx_release_tracks_track_id ON public.release_tracks(track_id);

-- 4. Playable Audio Assets (cleanly separated from metadata recordings)
CREATE TABLE IF NOT EXISTS public.audio_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id UUID REFERENCES public.tracks(id) ON DELETE SET NULL,
  owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_provider TEXT NOT NULL
    CHECK (storage_provider IN ('local-session', 'supabase-storage', 'internet-archive', 'audius', 'jamendo', 'authorized-https')),
  source_key TEXT NOT NULL,
  storage_bucket TEXT,
  storage_path TEXT,
  external_url TEXT,
  container_format TEXT NOT NULL DEFAULT 'Unknown',
  codec TEXT NOT NULL DEFAULT 'Unknown',
  sample_rate_hz INTEGER CHECK (sample_rate_hz IS NULL OR sample_rate_hz > 0),
  bit_depth SMALLINT CHECK (bit_depth IS NULL OR bit_depth IN (8, 16, 24, 32)),
  channels SMALLINT CHECK (channels IS NULL OR channels > 0),
  bitrate_kbps INTEGER CHECK (bitrate_kbps IS NULL OR bitrate_kbps > 0),
  duration_seconds REAL CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  file_sha256 TEXT,
  is_lossless BOOLEAN NOT NULL DEFAULT false,
  verified_by_signature BOOLEAN NOT NULL DEFAULT false,
  availability_status TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'unavailable', 'expired', 'restricted')),
  ownership_class TEXT NOT NULL DEFAULT 'user-owned'
    CHECK (ownership_class IN ('user-owned', 'open-license', 'public-domain', 'licensed-stream')),
  license_name TEXT,
  license_url TEXT,
  attribution TEXT,
  download_eligible BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_audio_assets_owner_sha_unique
  ON public.audio_assets(owner_user_id, file_sha256)
  WHERE owner_user_id IS NOT NULL AND file_sha256 IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_audio_assets_owner_provider_key_unique
  ON public.audio_assets(owner_user_id, storage_provider, source_key)
  WHERE owner_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_audio_assets_public_provider_key_unique
  ON public.audio_assets(storage_provider, source_key)
  WHERE owner_user_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_audio_assets_track_id ON public.audio_assets(track_id);
CREATE INDEX IF NOT EXISTS idx_audio_assets_owner_user_id ON public.audio_assets(owner_user_id);

CREATE TRIGGER trg_audio_assets_updated_at
  BEFORE UPDATE ON public.audio_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Structured User Library Items (user overrides, asset association, play counters)
CREATE TABLE IF NOT EXISTS public.user_library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_id UUID REFERENCES public.tracks(id) ON DELETE CASCADE,
  audio_asset_id UUID REFERENCES public.audio_assets(id) ON DELETE SET NULL,
  title_override TEXT,
  artist_override TEXT,
  album_override TEXT,
  user_metadata_overrides JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(user_metadata_overrides) = 'object'),
  play_count INTEGER NOT NULL DEFAULT 0 CHECK (play_count >= 0),
  last_played_at TIMESTAMPTZ,
  date_added TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_user_library_user_id ON public.user_library_items(user_id);
CREATE INDEX IF NOT EXISTS idx_user_library_track_id ON public.user_library_items(track_id);
CREATE INDEX IF NOT EXISTS idx_user_library_audio_asset_id ON public.user_library_items(audio_asset_id);

CREATE TRIGGER trg_user_library_updated_at
  BEFORE UPDATE ON public.user_library_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Metadata Review Queue (uncertain local/external identifications awaiting user approval)
CREATE TABLE IF NOT EXISTS public.metadata_review_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_id UUID REFERENCES public.tracks(id) ON DELETE SET NULL,
  audio_asset_id UUID REFERENCES public.audio_assets(id) ON DELETE CASCADE,
  local_file_name TEXT NOT NULL,
  candidate_payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(candidate_payload) = 'object'),
  confidence REAL NOT NULL DEFAULT 0 CHECK (confidence >= 0 AND confidence <= 1),
  review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_metadata_review_user_id ON public.metadata_review_queue(user_id);
CREATE INDEX IF NOT EXISTS idx_metadata_review_asset_id ON public.metadata_review_queue(audio_asset_id);

CREATE TRIGGER trg_metadata_review_updated_at
  BEFORE UPDATE ON public.metadata_review_queue
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Row Level Security Policies
ALTER TABLE public.releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.release_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audio_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metadata_review_queue ENABLE ROW LEVEL SECURITY;

-- Public catalogue reads for releases & release_tracks
CREATE POLICY "releases_public_select" ON public.releases
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "release_tracks_public_select" ON public.release_tracks
  FOR SELECT TO anon, authenticated USING (true);

-- Audio assets: users read open-licensed public assets OR their own private assets; mutations owner-only
CREATE POLICY "audio_assets_select_public_or_own" ON public.audio_assets
  FOR SELECT TO anon, authenticated
  USING (
    ownership_class IN ('open-license', 'public-domain', 'licensed-stream')
    OR owner_user_id = (select auth.uid())
  );

CREATE POLICY "audio_assets_owner_insert" ON public.audio_assets
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (select auth.uid()));

CREATE POLICY "audio_assets_owner_update" ON public.audio_assets
  FOR UPDATE TO authenticated
  USING (owner_user_id = (select auth.uid()))
  WITH CHECK (owner_user_id = (select auth.uid()));

CREATE POLICY "audio_assets_owner_delete" ON public.audio_assets
  FOR DELETE TO authenticated
  USING (owner_user_id = (select auth.uid()));

-- User library items: strictly owner-only
CREATE POLICY "user_library_items_owner_all" ON public.user_library_items
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- Metadata review queue: strictly owner-only
CREATE POLICY "metadata_review_queue_owner_all" ON public.metadata_review_queue
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
