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

DROP POLICY IF EXISTS nexus_provider_accounts_owner_all ON public.nexus_provider_accounts;
CREATE POLICY nexus_provider_accounts_owner_all ON public.nexus_provider_accounts
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS nexus_discovery_jobs_owner_all ON public.nexus_discovery_jobs;
CREATE POLICY nexus_discovery_jobs_owner_all ON public.nexus_discovery_jobs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS nexus_acquisition_jobs_owner_all ON public.nexus_acquisition_jobs;
CREATE POLICY nexus_acquisition_jobs_owner_all ON public.nexus_acquisition_jobs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS nexus_upload_jobs_owner_all ON public.nexus_upload_jobs;
CREATE POLICY nexus_upload_jobs_owner_all ON public.nexus_upload_jobs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS nexus_conversion_jobs_owner_all ON public.nexus_conversion_jobs;
CREATE POLICY nexus_conversion_jobs_owner_all ON public.nexus_conversion_jobs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS nexus_storage_objects_owner_all ON public.nexus_storage_objects;
CREATE POLICY nexus_storage_objects_owner_all ON public.nexus_storage_objects
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS nexus_audit_events_owner_all ON public.nexus_audit_events;
DROP POLICY IF EXISTS nexus_audit_events_owner_read ON public.nexus_audit_events;
CREATE POLICY nexus_audit_events_owner_read ON public.nexus_audit_events
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
REVOKE ALL ON public.nexus_audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.nexus_audit_events TO authenticated;

CREATE INDEX IF NOT EXISTS idx_nexus_acquisition_jobs_owner_priority
  ON public.nexus_acquisition_jobs(user_id, priority DESC, created_at);
CREATE INDEX IF NOT EXISTS idx_nexus_discovery_jobs_next_run
  ON public.nexus_discovery_jobs(next_run_at);
CREATE INDEX IF NOT EXISTS idx_nexus_storage_objects_owner
  ON public.nexus_storage_objects(user_id, storage_provider);

-- General durable job ledger. User jobs are created only through
-- nexus_enqueue_job(), which derives ownership from auth.uid().
CREATE TABLE IF NOT EXISTS public.nexus_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('user', 'background')),
  job_type TEXT NOT NULL CHECK (
    job_type IN ('discovery', 'acquisition', 'upload', 'conversion', 'metadata_enrichment')
  ),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (
    state IN (
      'pending', 'scheduled', 'running', 'paused', 'completed', 'failed',
      'cancelled', 'interrupted', 'dead_letter'
    )
  ),
  priority SMALLINT NOT NULL DEFAULT 50 CHECK (priority BETWEEN 0 AND 100),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  checkpoint JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(checkpoint) = 'object'),
  result JSONB CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
  idempotency_key TEXT,
  attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts SMALLINT NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lease_owner UUID,
  lease_expires_at TIMESTAMPTZ,
  progress_pct SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  CHECK (
    (scope = 'user' AND user_id IS NOT NULL) OR
    (scope = 'background' AND user_id IS NULL)
  ),
  CHECK ((lease_owner IS NULL) = (lease_expires_at IS NULL)),
  CHECK ((state = 'running') = (lease_owner IS NOT NULL)),
  CHECK (attempts <= max_attempts)
);

ALTER TABLE public.nexus_jobs DROP CONSTRAINT IF EXISTS nexus_jobs_state_check;
ALTER TABLE public.nexus_jobs ADD CONSTRAINT nexus_jobs_state_check
  CHECK (state IN (
    'pending', 'scheduled', 'running', 'paused', 'completed', 'failed',
    'cancelled', 'interrupted', 'dead_letter'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS idx_nexus_jobs_user_idempotency
  ON public.nexus_jobs(user_id, job_type, idempotency_key)
  WHERE user_id IS NOT NULL AND idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_nexus_jobs_background_idempotency
  ON public.nexus_jobs(job_type, idempotency_key)
  WHERE user_id IS NULL AND idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_nexus_jobs_claim
  ON public.nexus_jobs(priority DESC, available_at, created_at)
  WHERE state IN ('pending', 'scheduled', 'interrupted');
CREATE INDEX IF NOT EXISTS idx_nexus_jobs_owner_recent
  ON public.nexus_jobs(user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.nexus_discovery_items (
  provider_key TEXT NOT NULL,
  provider_track_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  artwork_url TEXT,
  genre TEXT,
  release_date TEXT,
  source_url TEXT,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  PRIMARY KEY (provider_key, provider_track_id)
);

ALTER TABLE public.nexus_discovery_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nexus_discovery_items_public_read ON public.nexus_discovery_items;
CREATE POLICY nexus_discovery_items_public_read ON public.nexus_discovery_items
  FOR SELECT TO anon, authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.nexus_discovery_items FROM anon, authenticated;
GRANT SELECT ON public.nexus_discovery_items TO anon, authenticated;
GRANT ALL ON public.nexus_discovery_items TO service_role;

CREATE OR REPLACE FUNCTION public.nexus_validate_job_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.state NOT IN ('pending', 'scheduled') THEN
    RAISE EXCEPTION 'Nexus jobs must be created pending or scheduled'
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.state IS DISTINCT FROM OLD.state AND NOT (
    (OLD.state = 'pending' AND NEW.state IN ('scheduled', 'running', 'paused', 'cancelled', 'failed')) OR
    (OLD.state = 'scheduled' AND NEW.state IN ('pending', 'running', 'paused', 'cancelled', 'failed')) OR
    (OLD.state = 'running' AND NEW.state IN ('pending', 'scheduled', 'paused', 'completed', 'failed', 'cancelled', 'interrupted')) OR
    (OLD.state = 'paused' AND NEW.state IN ('pending', 'scheduled', 'cancelled', 'failed')) OR
    (OLD.state = 'interrupted' AND NEW.state IN ('pending', 'scheduled', 'running', 'cancelled', 'failed')) OR
    (OLD.state = 'running' AND NEW.state = 'dead_letter') OR
    (OLD.state = 'failed' AND NEW.state IN ('pending', 'scheduled')) OR
    (OLD.state = 'completed' AND NEW.state = 'pending') OR
    (OLD.state = 'cancelled' AND NEW.state = 'pending')
  ) THEN
    RAISE EXCEPTION 'Invalid Nexus job transition: % -> %', OLD.state, NEW.state
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.state = 'running' AND (NEW.lease_owner IS NULL OR NEW.lease_expires_at IS NULL) THEN
    RAISE EXCEPTION 'Running Nexus jobs require an active worker lease'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.state <> 'running' AND (NEW.lease_owner IS NOT NULL OR NEW.lease_expires_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Only running Nexus jobs may retain a worker lease'
      USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_nexus_jobs_validate_transition ON public.nexus_jobs;
CREATE TRIGGER trg_nexus_jobs_validate_transition
  BEFORE INSERT OR UPDATE ON public.nexus_jobs
  FOR EACH ROW EXECUTE FUNCTION public.nexus_validate_job_transition();

ALTER TABLE public.nexus_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nexus_jobs_owner_read ON public.nexus_jobs;
CREATE POLICY nexus_jobs_owner_read ON public.nexus_jobs
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
REVOKE ALL ON public.nexus_jobs FROM anon, authenticated;
GRANT SELECT ON public.nexus_jobs TO authenticated;
GRANT ALL ON public.nexus_jobs TO service_role;

CREATE OR REPLACE FUNCTION public.nexus_enqueue_job(
  p_job_type TEXT,
  p_payload JSONB,
  p_idempotency_key TEXT,
  p_priority SMALLINT DEFAULT 50,
  p_available_at TIMESTAMPTZ DEFAULT now(),
  p_max_attempts SMALLINT DEFAULT 5
)
RETURNS public.nexus_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_job public.nexus_jobs;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated user is required' USING ERRCODE = '28000';
  END IF;
  IF p_job_type NOT IN ('discovery', 'acquisition', 'upload', 'conversion', 'metadata_enrichment') THEN
    RAISE EXCEPTION 'Unsupported Nexus job type' USING ERRCODE = '22023';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
     OR octet_length(p_payload::text) > 65536 THEN
    RAISE EXCEPTION 'Job payload must be a JSON object no larger than 64 KiB'
      USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL OR length(p_idempotency_key) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'A bounded idempotency key is required' USING ERRCODE = '22023';
  END IF;
  IF p_priority NOT BETWEEN 0 AND 100 OR p_max_attempts NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Invalid job priority or attempt limit' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.nexus_jobs (
    user_id, scope, job_type, state, priority, payload, idempotency_key,
    max_attempts, available_at
  )
  VALUES (
    v_user_id, 'user', p_job_type,
    CASE WHEN COALESCE(p_available_at, now()) <= now() THEN 'pending' ELSE 'scheduled' END,
    p_priority, p_payload, p_idempotency_key, p_max_attempts, COALESCE(p_available_at, now())
  )
  ON CONFLICT (user_id, job_type, idempotency_key)
    WHERE user_id IS NOT NULL AND idempotency_key IS NOT NULL
  DO NOTHING
  RETURNING * INTO v_job;

  IF v_job.id IS NULL THEN
    SELECT * INTO v_job FROM public.nexus_jobs
    WHERE user_id = v_user_id AND job_type = p_job_type AND idempotency_key = p_idempotency_key;
  END IF;
  RETURN v_job;
END;
$$;

DROP FUNCTION IF EXISTS public.nexus_claim_jobs(UUID, SMALLINT, SMALLINT, TEXT[]);
CREATE OR REPLACE FUNCTION public.nexus_claim_jobs(
  p_worker_id UUID,
  p_batch_size SMALLINT DEFAULT 4,
  p_lease_seconds SMALLINT DEFAULT 90,
  p_job_types TEXT[] DEFAULT ARRAY['discovery']::TEXT[],
  p_scope TEXT DEFAULT 'background'
)
RETURNS SETOF public.nexus_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;
  IF p_worker_id IS NULL OR p_batch_size NOT BETWEEN 1 AND 16
     OR p_lease_seconds NOT BETWEEN 15 AND 300
     OR p_job_types IS NULL OR cardinality(p_job_types) = 0
     OR p_scope IS NULL OR p_scope NOT IN ('user', 'background')
     OR EXISTS (
       SELECT 1 FROM unnest(p_job_types) AS job_type
       WHERE job_type NOT IN ('discovery', 'acquisition', 'upload', 'conversion', 'metadata_enrichment')
     ) THEN
    RAISE EXCEPTION 'Invalid worker lease parameters' USING ERRCODE = '22023';
  END IF;

  UPDATE public.nexus_jobs
  SET state = CASE WHEN attempts >= max_attempts THEN 'dead_letter' ELSE 'interrupted' END,
      lease_owner = NULL, lease_expires_at = NULL,
      completed_at = CASE WHEN attempts >= max_attempts THEN now() ELSE NULL END,
      last_error = COALESCE(last_error, 'Worker lease expired before completion')
  WHERE state = 'running' AND lease_expires_at <= now();

  RETURN QUERY
  WITH candidates AS (
    SELECT id
    FROM public.nexus_jobs
    WHERE state IN ('pending', 'scheduled', 'interrupted')
      AND scope = p_scope
      AND job_type = ANY(p_job_types)
      AND available_at <= now()
      AND attempts < max_attempts
    ORDER BY priority DESC, available_at, created_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_batch_size
  )
  UPDATE public.nexus_jobs AS job
  SET state = 'running',
      attempts = job.attempts + 1,
      lease_owner = p_worker_id,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      last_error = NULL
  FROM candidates
  WHERE job.id = candidates.id
  RETURNING job.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.nexus_enqueue_background_job(
  p_job_type TEXT,
  p_payload JSONB,
  p_idempotency_key TEXT,
  p_priority SMALLINT DEFAULT 50,
  p_available_at TIMESTAMPTZ DEFAULT now(),
  p_max_attempts SMALLINT DEFAULT 5
)
RETURNS public.nexus_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.nexus_jobs;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;
  IF p_job_type NOT IN ('discovery', 'metadata_enrichment')
     OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
     OR octet_length(p_payload::text) > 65536
     OR p_idempotency_key IS NULL OR length(p_idempotency_key) NOT BETWEEN 1 AND 200
     OR p_priority NOT BETWEEN 0 AND 100 OR p_max_attempts NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Invalid background job request' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.nexus_jobs (
    user_id, scope, job_type, state, priority, payload, idempotency_key,
    max_attempts, available_at
  )
  VALUES (
    NULL, 'background', p_job_type,
    CASE WHEN COALESCE(p_available_at, now()) <= now() THEN 'pending' ELSE 'scheduled' END,
    p_priority, p_payload, p_idempotency_key, p_max_attempts, COALESCE(p_available_at, now())
  )
  ON CONFLICT (job_type, idempotency_key)
    WHERE user_id IS NULL AND idempotency_key IS NOT NULL
  DO NOTHING
  RETURNING * INTO v_job;

  IF v_job.id IS NULL THEN
    SELECT * INTO v_job FROM public.nexus_jobs
    WHERE user_id IS NULL AND job_type = p_job_type AND idempotency_key = p_idempotency_key;
  END IF;
  RETURN v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.nexus_heartbeat_job(
  p_job_id UUID,
  p_worker_id UUID,
  p_progress_pct SMALLINT,
  p_checkpoint JSONB,
  p_lease_seconds SMALLINT DEFAULT 90
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;
  IF p_progress_pct NOT BETWEEN 0 AND 100 OR jsonb_typeof(p_checkpoint) <> 'object'
     OR octet_length(p_checkpoint::text) > 65536
     OR p_lease_seconds NOT BETWEEN 15 AND 300 THEN
    RAISE EXCEPTION 'Invalid job checkpoint or lease parameters' USING ERRCODE = '22023';
  END IF;
  UPDATE public.nexus_jobs
  SET progress_pct = p_progress_pct,
      checkpoint = p_checkpoint,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds)
  WHERE id = p_job_id AND state = 'running' AND lease_owner = p_worker_id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.nexus_finish_job(
  p_job_id UUID,
  p_worker_id UUID,
  p_success BOOLEAN,
  p_result JSONB DEFAULT NULL,
  p_error TEXT DEFAULT NULL
)
RETURNS public.nexus_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.nexus_jobs;
  v_next_state TEXT;
  v_delay_seconds INTEGER;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;
  IF p_success AND (p_result IS NULL OR jsonb_typeof(p_result) <> 'object'
                    OR octet_length(p_result::text) > 65536) THEN
    RAISE EXCEPTION 'Successful jobs require a bounded JSON result' USING ERRCODE = '22023';
  END IF;
  IF NOT p_success AND (p_error IS NULL OR length(p_error) = 0) THEN
    RAISE EXCEPTION 'Failed jobs require an error description' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_job FROM public.nexus_jobs
  WHERE id = p_job_id AND state = 'running' AND lease_owner = p_worker_id
  FOR UPDATE;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'Job lease not found or expired' USING ERRCODE = 'P0002';
  END IF;

  IF p_success THEN
    UPDATE public.nexus_jobs
    SET state = 'completed', result = p_result, progress_pct = 100,
        lease_owner = NULL, lease_expires_at = NULL, completed_at = now(), last_error = NULL
    WHERE id = p_job_id RETURNING * INTO v_job;
  ELSE
    v_next_state := CASE WHEN v_job.attempts < v_job.max_attempts THEN 'scheduled' ELSE 'dead_letter' END;
    v_delay_seconds := LEAST(3600, 5 * (2 ^ GREATEST(0, v_job.attempts - 1))::INTEGER);
    UPDATE public.nexus_jobs
    SET state = v_next_state,
        available_at = CASE WHEN v_next_state = 'scheduled'
          THEN now() + make_interval(secs => v_delay_seconds) ELSE available_at END,
        lease_owner = NULL, lease_expires_at = NULL, last_error = left(p_error, 2000),
        completed_at = CASE WHEN v_next_state = 'dead_letter' THEN now() ELSE NULL END
    WHERE id = p_job_id RETURNING * INTO v_job;
  END IF;
  RETURN v_job;
END;
$$;

CREATE OR REPLACE FUNCTION public.nexus_cancel_job(p_job_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'An authenticated user is required' USING ERRCODE = '28000';
  END IF;
  UPDATE public.nexus_jobs
  SET state = 'cancelled', lease_owner = NULL, lease_expires_at = NULL,
      completed_at = now(), last_error = NULL
  WHERE id = p_job_id AND user_id = auth.uid()
    AND state IN ('pending', 'scheduled', 'running', 'paused', 'interrupted', 'failed');
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.nexus_enqueue_job(TEXT, JSONB, TEXT, SMALLINT, TIMESTAMPTZ, SMALLINT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nexus_enqueue_job(TEXT, JSONB, TEXT, SMALLINT, TIMESTAMPTZ, SMALLINT)
  TO authenticated;
REVOKE ALL ON FUNCTION public.nexus_claim_jobs(UUID, SMALLINT, SMALLINT, TEXT[], TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nexus_claim_jobs(UUID, SMALLINT, SMALLINT, TEXT[], TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.nexus_enqueue_background_job(TEXT, JSONB, TEXT, SMALLINT, TIMESTAMPTZ, SMALLINT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nexus_enqueue_background_job(TEXT, JSONB, TEXT, SMALLINT, TIMESTAMPTZ, SMALLINT)
  TO service_role;
REVOKE ALL ON FUNCTION public.nexus_heartbeat_job(UUID, UUID, SMALLINT, JSONB, SMALLINT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nexus_heartbeat_job(UUID, UUID, SMALLINT, JSONB, SMALLINT)
  TO service_role;
REVOKE ALL ON FUNCTION public.nexus_finish_job(UUID, UUID, BOOLEAN, JSONB, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nexus_finish_job(UUID, UUID, BOOLEAN, JSONB, TEXT)
  TO service_role;
REVOKE ALL ON FUNCTION public.nexus_cancel_job(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nexus_cancel_job(UUID) TO authenticated;

-- Server-maintained OAuth metadata is visible to the owning user. Token material
-- and short-lived OAuth state are isolated in service-role-only tables.
ALTER TABLE public.nexus_provider_accounts
  DROP CONSTRAINT IF EXISTS nexus_provider_accounts_status_check;
ALTER TABLE public.nexus_provider_accounts
  ADD CONSTRAINT nexus_provider_accounts_status_check
  CHECK (status IN ('pending', 'connected', 'expired', 'revoked', 'error'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_nexus_provider_accounts_owner_key_id
  ON public.nexus_provider_accounts(user_id, provider_key, id);

DROP POLICY IF EXISTS nexus_provider_accounts_owner_all ON public.nexus_provider_accounts;
DROP POLICY IF EXISTS nexus_provider_accounts_owner_read ON public.nexus_provider_accounts;
CREATE POLICY nexus_provider_accounts_owner_read ON public.nexus_provider_accounts
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
REVOKE INSERT, UPDATE, DELETE ON public.nexus_provider_accounts FROM anon, authenticated;
GRANT SELECT ON public.nexus_provider_accounts TO authenticated;

CREATE TABLE IF NOT EXISTS public.nexus_provider_credentials (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  account_id UUID NOT NULL REFERENCES public.nexus_provider_accounts(id) ON DELETE CASCADE,
  access_token_ciphertext TEXT NOT NULL,
  refresh_token_ciphertext TEXT,
  encryption_key_version TEXT NOT NULL,
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider_key, account_id),
  FOREIGN KEY (user_id, provider_key, account_id)
    REFERENCES public.nexus_provider_accounts(user_id, provider_key, id) ON DELETE CASCADE
);

ALTER TABLE public.nexus_provider_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nexus_provider_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.nexus_provider_credentials TO service_role;

CREATE TABLE IF NOT EXISTS public.nexus_oauth_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  state_hash TEXT NOT NULL UNIQUE,
  pkce_verifier_ciphertext TEXT,
  redirect_uri TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_nexus_oauth_transactions_expiry
  ON public.nexus_oauth_transactions(expires_at)
  WHERE consumed_at IS NULL;
ALTER TABLE public.nexus_oauth_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nexus_oauth_transactions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.nexus_oauth_transactions TO service_role;
