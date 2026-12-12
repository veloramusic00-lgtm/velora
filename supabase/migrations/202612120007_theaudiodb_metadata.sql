-- VELORA TheAudioDB metadata-provider integration
-- Additive only: external provider IDs are stored beside existing metadata.

ALTER TABLE public.artists
  ADD COLUMN IF NOT EXISTS external_identifiers JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS external_identifiers JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS metadata_provenance JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS external_identifiers JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_artists_external_identifiers_gin
  ON public.artists USING GIN (external_identifiers);
CREATE INDEX IF NOT EXISTS idx_albums_external_identifiers_gin
  ON public.albums USING GIN (external_identifiers);
CREATE INDEX IF NOT EXISTS idx_tracks_external_identifiers_gin
  ON public.tracks USING GIN (external_identifiers);
