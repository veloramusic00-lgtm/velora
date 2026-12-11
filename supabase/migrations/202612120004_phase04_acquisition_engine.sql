-- VELORA Phase 04 - Acquisition Infrastructure, Download Queue, Quality Reports & Storage Usage

-- 1. Registered Acquisition Sources (Catalogue & Health Metadata)
CREATE TABLE IF NOT EXISTS public.acquisition_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  priority_tier SMALLINT NOT NULL DEFAULT 1 CHECK (priority_tier IN (0, 1, 2)),
  supports_streaming BOOLEAN NOT NULL DEFAULT false,
  supports_downloads BOOLEAN NOT NULL DEFAULT false,
  requires_auth BOOLEAN NOT NULL DEFAULT false,
  default_ownership_class TEXT NOT NULL DEFAULT 'open-license'
    CHECK (default_ownership_class IN ('user-owned', 'public-domain', 'open-license', 'licensed-stream')),
  documentation_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'credential_gated', 'restricted', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_acquisition_sources_updated_at
  BEFORE UPDATE ON public.acquisition_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.acquisition_sources (
  provider_key, display_name, priority_tier, supports_streaming, supports_downloads, requires_auth, default_ownership_class, documentation_url, status
) VALUES
  ('local-device', 'Local Device Storage', 0, true, false, false, 'user-owned', 'https://developer.mozilla.org/en-US/docs/Web/API/File_API', 'active'),
  ('supabase-storage', 'VELORA Private Vault', 0, true, true, true, 'user-owned', 'https://supabase.com/docs/guides/storage', 'active'),
  ('internet-archive', 'Internet Archive Open Audio', 1, true, true, false, 'public-domain', 'https://archive.org/services/docs/api/', 'active'),
  ('audius', 'Audius Open Music Protocol', 2, true, true, false, 'open-license', 'https://docs.audius.org/developers/api', 'active'),
  ('jamendo', 'Jamendo Creative Commons', 1, true, true, true, 'open-license', 'https://developer.jamendo.com/v3.0', 'credential_gated'),
  ('bandcamp', 'Bandcamp Partner API', 0, false, false, true, 'licensed-stream', 'https://bandcamp.com/developer', 'credential_gated'),
  ('qobuz', 'Qobuz Hi-Res Partner API', 2, true, false, true, 'licensed-stream', 'https://www.qobuz.com/', 'credential_gated'),
  ('soundcloud', 'SoundCloud OAuth API', 2, true, true, true, 'licensed-stream', 'https://developers.soundcloud.com/docs/api/guide', 'credential_gated')
ON CONFLICT (provider_key) DO NOTHING;

-- 2. Acquisition Items (Normalized external/user discovered tracks with version & license info)
CREATE TABLE IF NOT EXISTS public.acquisition_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  source_id UUID REFERENCES public.acquisition_sources(id) ON DELETE SET NULL,
  track_id UUID REFERENCES public.tracks(id) ON DELETE SET NULL,
  external_item_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  album_title TEXT,
  isrc TEXT,
  musicbrainz_recording_id UUID,
  edition_tag TEXT,
  artwork_url TEXT,
  ownership_class TEXT NOT NULL DEFAULT 'open-license'
    CHECK (ownership_class IN ('user-owned', 'public-domain', 'open-license', 'licensed-stream')),
  license_name TEXT NOT NULL DEFAULT 'Unknown License',
  license_url TEXT,
  attribution TEXT,
  streaming_permitted BOOLEAN NOT NULL DEFAULT false,
  preview_only BOOLEAN NOT NULL DEFAULT false,
  download_permitted BOOLEAN NOT NULL DEFAULT false,
  offline_permitted BOOLEAN NOT NULL DEFAULT false,
  available_versions JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(available_versions) = 'array'),
  metadata_confidence REAL CHECK (metadata_confidence IS NULL OR (metadata_confidence >= 0 AND metadata_confidence <= 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_acquisition_items_user_id ON public.acquisition_items(user_id);
CREATE INDEX IF NOT EXISTS idx_acquisition_items_source_id ON public.acquisition_items(source_id);
CREATE INDEX IF NOT EXISTS idx_acquisition_items_track_id ON public.acquisition_items(track_id);

CREATE TRIGGER trg_acquisition_items_updated_at
  BEFORE UPDATE ON public.acquisition_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Persistent User Download Tasks
CREATE TABLE IF NOT EXISTS public.download_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  acquisition_item_id UUID REFERENCES public.acquisition_items(id) ON DELETE SET NULL,
  track_id UUID REFERENCES public.tracks(id) ON DELETE SET NULL,
  provider_key TEXT NOT NULL,
  source_key TEXT NOT NULL,
  title TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  selected_format TEXT NOT NULL DEFAULT 'Unknown',
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'resolving', 'downloading', 'paused', 'retrying', 'verifying', 'completed', 'failed', 'cancelled')),
  bytes_received BIGINT NOT NULL DEFAULT 0 CHECK (bytes_received >= 0),
  total_bytes BIGINT CHECK (total_bytes IS NULL OR total_bytes >= 0),
  progress_pct SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  retry_count SMALLINT NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_download_tasks_user_id ON public.download_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_download_tasks_acquisition_item_id ON public.download_tasks(acquisition_item_id);
CREATE INDEX IF NOT EXISTS idx_download_tasks_track_id ON public.download_tasks(track_id);

CREATE TRIGGER trg_download_tasks_updated_at
  BEFORE UPDATE ON public.download_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Download History Events
CREATE TABLE IF NOT EXISTS public.download_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  download_task_id UUID REFERENCES public.download_tasks(id) ON DELETE SET NULL,
  track_title TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  provider_key TEXT NOT NULL,
  format_label TEXT NOT NULL,
  final_status TEXT NOT NULL CHECK (final_status IN ('completed', 'failed', 'cancelled')),
  file_size_bytes BIGINT,
  error_detail TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_download_history_user_id ON public.download_history(user_id);
CREATE INDEX IF NOT EXISTS idx_download_history_task_id ON public.download_history(download_task_id);

-- 5. Verified Downloaded Assets
CREATE TABLE IF NOT EXISTS public.download_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  audio_asset_id UUID REFERENCES public.audio_assets(id) ON DELETE SET NULL,
  download_task_id UUID REFERENCES public.download_tasks(id) ON DELETE SET NULL,
  storage_location TEXT NOT NULL DEFAULT 'indexeddb' CHECK (storage_location IN ('indexeddb', 'supabase-storage', 'local-session')),
  file_sha256 TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  verified_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_download_assets_user_sha_unique
  ON public.download_assets(user_id, file_sha256);
CREATE INDEX IF NOT EXISTS idx_download_assets_audio_asset_id ON public.download_assets(audio_asset_id);
CREATE INDEX IF NOT EXISTS idx_download_assets_download_task_id ON public.download_assets(download_task_id);

-- 6. Audio Quality Reports
CREATE TABLE IF NOT EXISTS public.quality_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  track_id UUID REFERENCES public.tracks(id) ON DELETE SET NULL,
  audio_asset_id UUID REFERENCES public.audio_assets(id) ON DELETE CASCADE,
  container TEXT NOT NULL,
  codec TEXT NOT NULL,
  sample_rate_hz INTEGER,
  bit_depth SMALLINT,
  channels SMALLINT,
  bitrate_kbps INTEGER,
  compression_type TEXT NOT NULL CHECK (compression_type IN ('lossless', 'lossy', 'unknown')),
  quality_tier TEXT NOT NULL CHECK (quality_tier IN ('hi-res', 'cd-quality', 'lossless', 'lossy', 'unknown')),
  verified_by_signature BOOLEAN NOT NULL DEFAULT false,
  suspicious_upsample BOOLEAN NOT NULL DEFAULT false,
  diagnostic_notes TEXT,
  analyzed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_quality_reports_user_id ON public.quality_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_quality_reports_track_id ON public.quality_reports(track_id);
CREATE INDEX IF NOT EXISTS idx_quality_reports_audio_asset_id ON public.quality_reports(audio_asset_id);

-- 7. User Storage Usage Snapshot
CREATE TABLE IF NOT EXISTS public.storage_usage (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  supabase_bytes BIGINT NOT NULL DEFAULT 0 CHECK (supabase_bytes >= 0),
  offline_bytes BIGINT NOT NULL DEFAULT 0 CHECK (offline_bytes >= 0),
  temp_download_bytes BIGINT NOT NULL DEFAULT 0 CHECK (temp_download_bytes >= 0),
  asset_count INTEGER NOT NULL DEFAULT 0 CHECK (asset_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_storage_usage_updated_at
  BEFORE UPDATE ON public.storage_usage
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Row Level Security Policies
ALTER TABLE public.acquisition_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acquisition_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quality_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "acquisition_sources_public_select" ON public.acquisition_sources
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "acquisition_items_select_public_or_own" ON public.acquisition_items
  FOR SELECT TO anon, authenticated
  USING (user_id IS NULL OR user_id = (select auth.uid()));

CREATE POLICY "acquisition_items_owner_insert" ON public.acquisition_items
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "acquisition_items_owner_update" ON public.acquisition_items
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "acquisition_items_owner_delete" ON public.acquisition_items
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE POLICY "download_tasks_owner_all" ON public.download_tasks
  FOR ALL TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "download_history_owner_all" ON public.download_history
  FOR ALL TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "download_assets_owner_all" ON public.download_assets
  FOR ALL TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "quality_reports_select_public_or_own" ON public.quality_reports
  FOR SELECT TO anon, authenticated USING (user_id IS NULL OR user_id = (select auth.uid()));

CREATE POLICY "quality_reports_owner_insert" ON public.quality_reports
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "quality_reports_owner_delete" ON public.quality_reports
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE POLICY "storage_usage_owner_all" ON public.storage_usage
  FOR ALL TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
