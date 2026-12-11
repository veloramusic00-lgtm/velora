-- VELORA Phase 01 - Security & Index Hardening Migration
-- 1) Revokes direct RPC execution of trigger functions from anon/authenticated/PUBLIC.
-- 2) Adds missing covering FK indexes on liked_tracks(track_id) and listening_history(device_id).
-- 3) Consolidates playlists SELECT policies to eliminate multiple permissive policy overhead.

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_profile_identity_fields() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_liked_tracks_track_id ON public.liked_tracks(track_id);
CREATE INDEX IF NOT EXISTS idx_listening_history_device_id ON public.listening_history(device_id);

DROP POLICY IF EXISTS "playlists_select_public_or_system" ON public.playlists;
DROP POLICY IF EXISTS "playlists_select_own" ON public.playlists;

CREATE POLICY "playlists_select_anon" ON public.playlists
  FOR SELECT TO anon
  USING (visibility = 'public' OR is_system = true);

CREATE POLICY "playlists_select_authenticated" ON public.playlists
  FOR SELECT TO authenticated
  USING (
    visibility = 'public'
    OR is_system = true
    OR user_id = (select auth.uid())
  );
