-- VELORA Nexus remaining infrastructure
-- OAuth secrets remain server-side; this table stores authorization metadata only.

CREATE TABLE IF NOT EXISTS public.nexus_provider_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  account_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connected'
    CHECK (status IN ('connected', 'expired', 'revoked')),
  entitlement TEXT NOT NULL DEFAULT 'unknown'
    CHECK (entitlement IN ('unknown', 'free', 'subscription')),
  region_code TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, provider_key, account_label)
);

CREATE TABLE IF NOT EXISTS public.nexus_discovery_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  cursor TEXT,
  checkpoint JSONB NOT NULL DEFAULT '{}'::jsonb,
  next_run_at TIMESTAMPTZ,
  retry_count SMALLINT NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.nexus_acquisition_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  priority SMALLINT NOT NULL DEFAULT 50 CHECK (priority >= 0 AND priority <= 100),
  provider_key TEXT NOT NULL,
  recording_id TEXT,
  track_id TEXT,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'running', 'paused', 'completed', 'failed', 'cancelled', 'dead_letter')),
  progress_pct SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  idempotency_key TEXT NOT NULL,
  retry_count SMALLINT NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.nexus_upload_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('supabase', 'terabox')),
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'uploading', 'completed', 'failed', 'cancelled')),
  object_path TEXT,
  checksum_sha256 TEXT,
  bytes_total BIGINT,
  bytes_sent BIGINT NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.nexus_conversion_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  input_file_name TEXT NOT NULL,
  output_format TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'running', 'paused', 'completed', 'failed', 'cancelled')),
  converted_lossy BOOLEAN NOT NULL DEFAULT false,
  progress_pct SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  output_size_bytes BIGINT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.nexus_storage_objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('supabase', 'terabox')),
  object_id TEXT NOT NULL,
  object_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  size_bytes BIGINT,
  checksum_sha256 TEXT,
  codec TEXT,
  bit_depth SMALLINT,
  sample_rate_hz INTEGER,
  channels SMALLINT,
  quality_class TEXT,
  source_provenance JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, storage_provider, object_id)
);

CREATE TABLE IF NOT EXISTS public.nexus_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  provider_key TEXT,
  resource_id TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.nexus_provider_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_discovery_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_acquisition_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_upload_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_conversion_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_storage_objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY nexus_provider_accounts_owner_all ON public.nexus_provider_accounts
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY nexus_discovery_jobs_owner_all ON public.nexus_discovery_jobs
  FOR ALL TO authenticated
  USING (user_id IS NULL OR user_id = (select auth.uid()))
  WITH CHECK (user_id IS NULL OR user_id = (select auth.uid()));

CREATE POLICY nexus_acquisition_jobs_owner_all ON public.nexus_acquisition_jobs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY nexus_upload_jobs_owner_all ON public.nexus_upload_jobs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY nexus_conversion_jobs_owner_all ON public.nexus_conversion_jobs
  FOR ALL TO authenticated
  USING (user_id IS NULL OR user_id = (select auth.uid()))
  WITH CHECK (user_id IS NULL OR user_id = (select auth.uid()));

CREATE POLICY nexus_storage_objects_owner_all ON public.nexus_storage_objects
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY nexus_audit_events_owner_all ON public.nexus_audit_events
  FOR ALL TO authenticated
  USING (user_id IS NULL OR user_id = (select auth.uid()))
  WITH CHECK (user_id IS NULL OR user_id = (select auth.uid()));

CREATE INDEX IF NOT EXISTS idx_nexus_acquisition_jobs_owner_priority
  ON public.nexus_acquisition_jobs(user_id, priority DESC, created_at);
CREATE INDEX IF NOT EXISTS idx_nexus_discovery_jobs_next_run
  ON public.nexus_discovery_jobs(next_run_at);
CREATE INDEX IF NOT EXISTS idx_nexus_storage_objects_owner
  ON public.nexus_storage_objects(user_id, storage_provider);
