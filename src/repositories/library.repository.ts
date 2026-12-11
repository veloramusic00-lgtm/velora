import { getSupabaseClient, logBackendError } from '../lib/supabase';

export async function fetchLikedTrackSlugs(
  userId: string,
  trackSlugByUuid: Map<string, string>
): Promise<string[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('liked_tracks')
    .select('track_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw logBackendError('library.fetchLikes', error);
  }

  return (data ?? [])
    .map((row) => trackSlugByUuid.get(row.track_id) ?? row.track_id)
    .filter(Boolean);
}

export async function likeTrackInDb(userId: string, trackUuid: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('liked_tracks')
    .upsert({ user_id: userId, track_id: trackUuid }, { onConflict: 'user_id,track_id', ignoreDuplicates: true });

  if (error) {
    throw logBackendError('library.likeTrack', error);
  }
}

export async function unlikeTrackInDb(userId: string, trackUuid: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('liked_tracks')
    .delete()
    .eq('user_id', userId)
    .eq('track_id', trackUuid);

  if (error) {
    throw logBackendError('library.unlikeTrack', error);
  }
}
