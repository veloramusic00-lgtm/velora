-- VELORA Phase 03 - Index Hardening on metadata_review_queue(track_id)
CREATE INDEX IF NOT EXISTS idx_metadata_review_track_id
  ON public.metadata_review_queue(track_id);
