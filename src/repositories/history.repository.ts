import { getSupabaseClient, logBackendError } from '../lib/supabase';
import type { ListeningHistoryEntry } from '../types/velora';

export interface HistoryPageResult {
  entries: ListeningHistoryEntry[];
  hasMore: boolean;
}

export async function fetchHistoryPage(
  userId: string,
  trackSlugByUuid: Map<string, string>,
  offset = 0,
  limit = 25
): Promise<HistoryPageResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('listening_history')
    .select('id, track_id, played_at, progress_seconds, completed')
    .eq('user_id', userId)
    .order('played_at', { ascending: false })
    .range(offset, offset + limit);

  if (error) {
    throw logBackendError('history.fetchPage', error);
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;

  const entries: ListeningHistoryEntry[] = sliced.map((row) => ({
    id: row.id,
    trackId: trackSlugByUuid.get(row.track_id) ?? row.track_id,
    playedAtIso: row.played_at,
    durationListenedSec: row.progress_seconds,
    completed: row.completed,
  }));

  return { entries, hasMore };
}

export async function recordPlaybackHistoryEntry(params: {
  userId: string;
  trackUuid: string;
  progressSeconds: number;
  completed: boolean;
  deviceId?: string | null;
  playedAtIso?: string;
}): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('listening_history')
    .insert({
      user_id: params.userId,
      track_id: params.trackUuid,
      progress_seconds: Math.max(0, Math.round(params.progressSeconds)),
      completed: params.completed,
      device_id: params.deviceId ?? null,
      ...(params.playedAtIso ? { played_at: params.playedAtIso } : {}),
    })
    .select('id')
    .single();

  if (error) {
    throw logBackendError('history.insert', error);
  }

  return data.id;
}

export async function clearUserHistoryInDb(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('listening_history')
    .delete()
    .eq('user_id', userId);

  if (error) {
    throw logBackendError('history.clear', error);
  }
}
