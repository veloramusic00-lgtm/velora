# Phase 04: Supabase PostgreSQL Schema & Migrations

Applied migration: `supabase/migrations/202612120004_phase04_acquisition_engine.sql` on Supabase project `zbeegacjlvuqgrttutol`, followed by regenerated `src/lib/supabase/database.types.ts`.

## Tables Added
1. `acquisition_sources`: Catalog of 8 music acquisition providers (`local-device`, `supabase-storage`, `internet-archive`, `audius`, `jamendo`, `bandcamp`, `qobuz`, `soundcloud`), capabilities, and public read RLS.
2. `acquisition_items`: Normalized external acquisition offerings (`provider_id`, `external_id`, `available_versions`, `license_name`, `download_eligible`).
3. `download_tasks`: Persistent user download tasks synced non-blockingly via `acquisition.repository.ts`.
4. `download_history`: Immutable user event log (`completed`, `failed`, `cancelled`, byte totals, error diagnostics).
5. `download_assets`: Verified offline file fingerprints (`file_sha256`, `storage_location`, unique `(user_id, file_sha256)`).
6. `quality_reports`: Recorded container, codec, sample rate, bit depth, bitrate mode, signature verification, and upsampling inspection results.
7. `storage_usage`: Per-user storage telemetry across IndexedDB offline files, temporary range chunks, and Supabase `user-audio`.

## Security & Indexing
- Row Level Security enabled on all 7 tables using `(select auth.uid())` owner predicates.
- All foreign-key columns have dedicated indexes; zero Supabase security/performance advisor errors on Phase 04 tables.
