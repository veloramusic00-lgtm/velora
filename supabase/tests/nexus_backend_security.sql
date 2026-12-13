-- Run against an already-migrated staging database with:
-- psql "$DATABASE_URL" -v user_a="<auth.users UUID>" -v user_b="<auth.users UUID>" -f supabase/tests/nexus_backend_security.sql
-- The transaction rolls back all fixtures. Use two existing, distinct test users.
\set ON_ERROR_STOP on
BEGIN;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', :'user_a', true);
SELECT set_config('nexus.test.user_b', :'user_b', true);

SELECT (public.nexus_enqueue_job(
  'acquisition', '{"recording_id":"nexus-rls-test"}'::jsonb,
  'rls-test-user-a', 50::smallint, now(), 1::smallint
)).id AS user_a_job_id \gset
SELECT set_config('nexus.test.user_a_job_id', :'user_a_job_id', true);

SELECT set_config('request.jwt.claim.sub', :'user_b', true);
SELECT (public.nexus_enqueue_job(
  'acquisition', '{"recording_id":"nexus-rls-test"}'::jsonb,
  'rls-test-user-b', 50::smallint, now(), 1::smallint
)).id AS user_b_job_id \gset
SELECT set_config('nexus.test.user_b_job_id', :'user_b_job_id', true);

SELECT set_config('request.jwt.claim.sub', :'user_a', true);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.nexus_jobs
    WHERE id = current_setting('nexus.test.user_b_job_id')::uuid
  ) THEN
    RAISE EXCEPTION 'User A can read User B job';
  END IF;
  IF public.nexus_cancel_job(current_setting('nexus.test.user_b_job_id')::uuid) THEN
    RAISE EXCEPTION 'User A can modify User B job';
  END IF;
  IF NOT public.nexus_cancel_job(current_setting('nexus.test.user_a_job_id')::uuid) THEN
    RAISE EXCEPTION 'User A cannot modify their own job';
  END IF;
END;
$$;
SELECT (public.nexus_enqueue_job(
  'discovery', '{"provider":"audius","feed":"user-requested"}'::jsonb,
  'rls-test-user-discovery', 50::smallint, now(), 1::smallint
)).id AS user_discovery_job_id \gset
SELECT set_config('nexus.test.user_discovery_job_id', :'user_discovery_job_id', true);

SELECT has_table_privilege('authenticated', 'public.nexus_audit_events', 'UPDATE') = false
       AND has_table_privilege('authenticated', 'public.nexus_audit_events', 'DELETE') = false
       AS authenticated_audit_is_read_only;
DO $$
BEGIN
  BEGIN
    UPDATE public.nexus_audit_events SET event_type = 'tampered' WHERE false;
    RAISE EXCEPTION 'Authenticated audit modification was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    DELETE FROM public.nexus_audit_events WHERE false;
    RAISE EXCEPTION 'Authenticated audit deletion was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('nexus.test.worker_id', gen_random_uuid()::text, true);
INSERT INTO public.nexus_provider_accounts (
  user_id, provider_key, account_label, status
) VALUES
  (:'user_a'::uuid, 'nexus-rls-test', 'user-a', 'pending'),
  (:'user_b'::uuid, 'nexus-rls-test', 'user-b', 'pending');
INSERT INTO public.nexus_jobs (
  scope, job_type, state, payload, idempotency_key, max_attempts
) VALUES (
  'background', 'discovery', 'pending', '{"provider":"audius"}'::jsonb,
  'rls-test-background', 1
) RETURNING id AS background_job_id \gset
SELECT set_config('nexus.test.background_job_id', :'background_job_id', true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', :'user_a', true);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.nexus_jobs
    WHERE id = current_setting('nexus.test.background_job_id')::uuid
  ) THEN
    RAISE EXCEPTION 'Authenticated user can read a NULL-owned background job';
  END IF;
  IF public.nexus_cancel_job(current_setting('nexus.test.background_job_id')::uuid) THEN
    RAISE EXCEPTION 'Authenticated user can modify a NULL-owned background job';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.nexus_provider_accounts
    WHERE user_id = auth.uid() AND provider_key = 'nexus-rls-test'
  ) THEN
    RAISE EXCEPTION 'User A cannot read their own provider account metadata';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.nexus_provider_accounts
    WHERE user_id = current_setting('nexus.test.user_b')::uuid
      AND provider_key = 'nexus-rls-test'
  ) THEN
    RAISE EXCEPTION 'User A can read User B provider account metadata';
  END IF;
  BEGIN
    UPDATE public.nexus_provider_accounts
    SET account_label = 'tampered'
    WHERE user_id = current_setting('nexus.test.user_b')::uuid
      AND provider_key = 'nexus-rls-test';
    RAISE EXCEPTION 'Authenticated user modified provider account metadata';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);
CREATE TEMP TABLE nexus_test_claimed_jobs ON COMMIT DROP AS
SELECT * FROM public.nexus_claim_jobs(
  current_setting('nexus.test.worker_id')::uuid,
  4::smallint,
  90::smallint,
  ARRAY['discovery']::text[],
  'background'
);
UPDATE public.nexus_jobs SET priority = 25
WHERE id = current_setting('nexus.test.background_job_id')::uuid;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.nexus_jobs
    WHERE id = current_setting('nexus.test.background_job_id')::uuid
      AND state = 'running' AND user_id IS NULL AND priority = 25
  ) THEN
    RAISE EXCEPTION 'Service role could not insert and update service-owned job';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM nexus_test_claimed_jobs
    WHERE id = current_setting('nexus.test.background_job_id')::uuid
      AND state = 'running' AND user_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Service worker did not claim the background job';
  END IF;
  IF EXISTS (
    SELECT 1 FROM nexus_test_claimed_jobs
    WHERE id = current_setting('nexus.test.user_discovery_job_id')::uuid
  ) THEN
    RAISE EXCEPTION 'Background worker claimed user-requested work';
  END IF;
  IF (SELECT count(*) FROM nexus_test_claimed_jobs) <> 1 THEN
    RAISE EXCEPTION 'Background worker claimed an unexpected job';
  END IF;
END;
$$;

UPDATE public.nexus_jobs
SET state = 'completed', lease_owner = NULL, lease_expires_at = NULL,
    progress_pct = 100, completed_at = now()
WHERE id = current_setting('nexus.test.background_job_id')::uuid;

DO $$
BEGIN
  BEGIN
    UPDATE public.nexus_jobs
    SET state = 'running', lease_owner = gen_random_uuid(),
        lease_expires_at = now() + interval '1 minute'
    WHERE id = current_setting('nexus.test.background_job_id')::uuid;
    RAISE EXCEPTION 'Invalid job transition was accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END;
$$;

ROLLBACK;
