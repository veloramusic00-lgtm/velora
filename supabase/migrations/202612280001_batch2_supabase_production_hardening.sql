-- VELORA Batch 2 Phase 1 - Supabase Production Readiness & Index Hardening
-- Non-destructive additive migration. Do not apply automatically without review.

-- 1. Covering indexes for frequent music/user/provider lookups
CREATE INDEX IF NOT EXISTS idx_audio_assets_owner_status
  ON public.audio_assets(owner_user_id, availability_status)
  WHERE owner_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audio_assets_track_id
  ON public.audio_assets(track_id)
  WHERE track_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tracks_isrc_lookup
  ON public.tracks(isrc)
  WHERE isrc IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tracks_mb_recording_id
  ON public.tracks(musicbrainz_recording_id)
  WHERE musicbrainz_recording_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_nexus_provider_accounts_owner_status
  ON public.nexus_provider_accounts(user_id, provider_key, status);

CREATE INDEX IF NOT EXISTS idx_nexus_audit_events_owner_recent
  ON public.nexus_audit_events(user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_download_tasks_owner_status
  ON public.download_tasks(user_id, status);

-- 2. Revoke direct execution of trigger function from client roles
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'nexus_validate_job_transition'
  ) THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.nexus_validate_job_transition() FROM PUBLIC, anon, authenticated';
  END IF;
END;
$$;

-- 3. Guard against path traversal in private Supabase audio asset paths (NOT VALID preserves existing data)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_audio_assets_safe_storage_path'
  ) THEN
    ALTER TABLE public.audio_assets
      ADD CONSTRAINT chk_audio_assets_safe_storage_path
      CHECK (
        storage_provider <> 'supabase-storage'
        OR storage_path IS NULL
        OR (
          storage_path !~ '^\s*/'
          AND position('..' in storage_path) = 0
          AND position('\' in storage_path) = 0
          AND owner_user_id IS NOT NULL
          AND storage_path LIKE (owner_user_id::text || '/%')
        )
      ) NOT VALID;
  END IF;
END;
$$;

-- 4. Ensure service-role-only credential table remains locked down
REVOKE ALL ON public.nexus_provider_credentials FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.nexus_oauth_transactions FROM PUBLIC, anon, authenticated;
