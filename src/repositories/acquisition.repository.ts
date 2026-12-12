import { getOptionalSupabaseClient, logBackendError } from '../lib/supabase';
import type { DownloadHistoryEntry, DownloadTaskRecord } from '../music/downloads/Download.types';
import type { AudioQualityReport } from '../music/quality/Quality.types';

export async function syncDownloadTaskToCloud(
  userId: string,
  task: DownloadTaskRecord
): Promise<void> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('download_tasks').upsert(
    {
      id: task.id,
      user_id: userId,
      provider_key: task.providerId,
      source_key: task.trackId,
      title: task.title,
      artist_name: task.artistName,
      selected_format: task.selectedFormat,
      status: task.state,
      bytes_received: task.bytesReceived,
      total_bytes: task.totalBytes ?? null,
      progress_pct: task.progressPct,
      retry_count: task.retryCount,
      error_code: task.error?.code ?? null,
      error_message: task.error?.message ?? null,
    },
    { onConflict: 'id' }
  );

  if (error) {
    logBackendError('acquisition.syncTask', error);
  }
}

export async function syncDownloadHistoryToCloud(
  userId: string,
  entry: DownloadHistoryEntry
): Promise<void> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('download_history').insert({
    user_id: userId,
    download_task_id: entry.taskId,
    track_title: entry.title,
    artist_name: entry.artistName,
    provider_key: entry.providerLabel,
    format_label: entry.formatLabel,
    final_status: entry.finalStatus,
    file_size_bytes: entry.fileSizeBytes ?? null,
    error_detail: entry.errorMessage ?? null,
  });

  if (error) {
    logBackendError('acquisition.syncHistory', error);
  }
}

export async function fetchDownloadHistoryFromCloud(userId: string): Promise<DownloadHistoryEntry[]> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('download_history')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    logBackendError('acquisition.fetchHistory', error);
    return [];
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    taskId: row.download_task_id ?? row.id,
    trackId: row.download_task_id ?? row.id,
    title: row.track_title,
    artistName: row.artist_name,
    providerLabel: row.provider_key,
    formatLabel: row.format_label,
    finalStatus: row.final_status === 'completed' || row.final_status === 'cancelled' ? row.final_status : 'failed',
    fileSizeBytes: row.file_size_bytes ?? null,
    recordedAtIso: row.recorded_at,
    errorMessage: row.error_detail ?? undefined,
  }));
}

export async function syncQualityReportToCloud(params: {
  userId: string;
  trackExternalId: string;
  sha256?: string | null;
  report: AudioQualityReport;
}): Promise<void> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return;

  const diagnosticParts = [
    `source=${params.trackExternalId}`,
    params.sha256 ? `sha256=${params.sha256}` : null,
    `mode=${params.report.bitrateMode}`,
    params.report.encoder ? `encoder=${params.report.encoder}` : null,
    ...params.report.suspiciousReasons,
  ].filter(Boolean);
  const notes = diagnosticParts.join(' | ');

  if (params.sha256) {
    const { data: existing } = await supabase
      .from('quality_reports')
      .select('id')
      .eq('user_id', params.userId)
      .ilike('diagnostic_notes', `%sha256=${params.sha256}%`)
      .limit(1);
    if (existing && existing.length > 0) return;
  }

  const { error } = await supabase.from('quality_reports').insert({
    user_id: params.userId,
    container: params.report.reportedProperties.container,
    codec: params.report.reportedProperties.codec,
    sample_rate_hz: params.report.reportedProperties.sampleRateHz,
    bit_depth: params.report.reportedProperties.bitDepth,
    channels: params.report.reportedProperties.channels,
    bitrate_kbps: params.report.reportedProperties.bitrateKbps,
    compression_type: params.report.compressionType,
    quality_tier: params.report.qualityTier,
    verified_by_signature: params.report.verifiedBySignature,
    suspicious_upsample: params.report.suspiciousUpsample,
    diagnostic_notes: notes,
  });

  if (error) {
    logBackendError('acquisition.syncQualityReport', error);
  }
}

export async function syncStorageUsageSnapshot(params: {
  userId: string;
  offlineAssetBytes: number;
  offlineAssetCount: number;
  tempCacheBytes: number;
  supabaseStorageBytes: number;
  supabaseAssetCount: number;
  browserQuotaBytes: number | null;
}): Promise<void> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('storage_usage').upsert(
    {
      user_id: params.userId,
      supabase_bytes: params.supabaseStorageBytes,
      offline_bytes: params.offlineAssetBytes,
      temp_download_bytes: params.tempCacheBytes,
      asset_count: params.offlineAssetCount + params.supabaseAssetCount,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    logBackendError('acquisition.syncStorageUsage', error);
  }
}
