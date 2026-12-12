import { getSupabaseClient, logBackendError } from '../lib/supabase';
import type { Database } from '../lib/supabase/database.types';
import type { Playlist, PlaylistVisibility } from '../types/velora';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchPlaylistsForUser(
  userId: string,
  trackSlugByUuid: Map<string, string>
): Promise<Playlist[]> {
  const supabase = getSupabaseClient();
  const { data: rows, error } = await supabase
    .from('playlists')
    .select('*')
    .or(`is_system.eq.true,user_id.eq.${userId}`)
    .order('is_system', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    throw logBackendError('playlists.fetchForUser', error);
  }

  const playlistIds = (rows ?? []).map((r) => r.id);
  const tracksByPlaylist = new Map<string, string[]>();

  if (playlistIds.length > 0) {
    const { data: ptRows, error: ptErr } = await supabase
      .from('playlist_tracks')
      .select('playlist_id, track_id, position')
      .in('playlist_id', playlistIds)
      .order('position', { ascending: true });

    if (ptErr) {
      throw logBackendError('playlists.fetchTracks', ptErr);
    }

    for (const pt of ptRows ?? []) {
      const slug = trackSlugByUuid.get(pt.track_id) ?? pt.track_id;
      const arr = tracksByPlaylist.get(pt.playlist_id) ?? [];
      arr.push(slug);
      tracksByPlaylist.set(pt.playlist_id, arr);
    }
  }

  return (rows ?? []).map((row) => ({
    id: row.slug ?? row.id,
    dbId: row.id,
    slug: row.slug,
    sourceLocalId: row.source_local_id,
    userId: row.user_id,
    visibility: (row.visibility as PlaylistVisibility) ?? 'private',
    shareToken: row.share_token,
    isSystem: row.is_system,
    title: row.name,
    description: row.description,
    creatorName: row.creator_name ?? 'VELORA Listener',
    artworkUrl: row.artwork_url ?? '/artwork/grand-piano.jpg',
    category: (row.category as Playlist['category']) ?? 'User',
    trackIds: tracksByPlaylist.get(row.id) ?? [],
    isTrending: row.is_trending,
    isFeatured: row.is_featured,
    tagLabel: row.tag_label ?? undefined,
  }));
}

export async function fetchSharedPlaylistByKey(
  idOrSlug: string,
  shareToken?: string | null
): Promise<Playlist | null> {
  const supabase = getSupabaseClient();
  const isUuid = UUID_REGEX.test(idOrSlug);
  const { data, error } = await supabase.rpc('get_shared_playlist', {
    p_playlist_id: isUuid ? idOrSlug : undefined,
    p_slug: isUuid ? undefined : idOrSlug,
    p_share_token: shareToken && UUID_REGEX.test(shareToken) ? shareToken : undefined,
  });

  if (error) {
    throw logBackendError('playlists.fetchShared', error);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const payload = data as {
    id: string;
    slug?: string | null;
    name: string;
    description?: string;
    artworkUrl?: string | null;
    category?: string;
    visibility?: PlaylistVisibility;
    isSystem?: boolean;
    creatorName?: string;
    tracks?: Array<{ trackSlug?: string; trackId?: string }>;
  };

  return {
    id: payload.slug ?? payload.id,
    dbId: payload.id,
    slug: payload.slug ?? null,
    visibility: payload.visibility ?? 'private',
    isSystem: payload.isSystem ?? false,
    title: payload.name,
    description: payload.description ?? '',
    creatorName: payload.creatorName ?? 'VELORA Listener',
    artworkUrl: payload.artworkUrl || '/artwork/grand-piano.jpg',
    category: (payload.category as Playlist['category']) ?? 'User',
    trackIds: (payload.tracks ?? []).map((t) => t.trackSlug || t.trackId || '').filter(Boolean),
  };
}

export async function createDbPlaylist(params: {
  id?: string;
  userId: string;
  name: string;
  description: string;
  creatorName: string;
  artworkUrl: string;
  initialTrackUuids?: string[];
  visibility?: PlaylistVisibility;
  sourceLocalId?: string | null;
}): Promise<{ id: string; shareToken: string | null }> {
  const supabase = getSupabaseClient();
  const shareToken = params.visibility && params.visibility !== 'private' ? crypto.randomUUID() : null;

  const { data, error } = await supabase
    .from('playlists')
    .insert({
      ...(params.id ? { id: params.id } : {}),
      user_id: params.userId,
      name: params.name.trim() || 'Untitled Playlist',
      description: params.description.trim(),
      creator_name: params.creatorName,
      artwork_url: params.artworkUrl,
      category: 'User',
      visibility: params.visibility ?? 'private',
      share_token: shareToken,
      is_system: false,
      source_local_id: params.sourceLocalId ?? null,
    })
    .select('id, share_token')
    .single();

  if (error) {
    throw logBackendError('playlists.create', error);
  }

  if (params.initialTrackUuids && params.initialTrackUuids.length > 0) {
    const uniqueUuids = Array.from(new Set(params.initialTrackUuids));
    const rows = uniqueUuids.map((trackId, position) => ({
      playlist_id: data.id,
      track_id: trackId,
      position,
    }));
    const { error: ptErr } = await supabase.from('playlist_tracks').insert(rows);
    if (ptErr) {
      await supabase.from('playlists').delete().eq('id', data.id).eq('user_id', params.userId);
      throw logBackendError('playlists.insertInitialTracks', ptErr);
    }
  }

  return { id: data.id, shareToken: data.share_token };
}

export async function updateDbPlaylistMetadata(
  playlistUuid: string,
  userId: string,
  patch: { name?: string; description?: string; artworkUrl?: string }
): Promise<void> {
  const supabase = getSupabaseClient();
  const updatePayload: Database['public']['Tables']['playlists']['Update'] = {};
  if (patch.name !== undefined) updatePayload.name = patch.name.trim();
  if (patch.description !== undefined) updatePayload.description = patch.description.trim();
  if (patch.artworkUrl !== undefined) updatePayload.artwork_url = patch.artworkUrl;

  const { error } = await supabase
    .from('playlists')
    .update(updatePayload)
    .eq('id', playlistUuid)
    .eq('user_id', userId)
    .eq('is_system', false);

  if (error) {
    throw logBackendError('playlists.updateMetadata', error);
  }
}

export async function deleteDbPlaylist(playlistUuid: string, userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('playlists')
    .delete()
    .eq('id', playlistUuid)
    .eq('user_id', userId)
    .eq('is_system', false);

  if (error) {
    throw logBackendError('playlists.delete', error);
  }
}

export async function addTrackToDbPlaylist(playlistUuid: string, trackUuid: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('add_track_to_playlist', {
    p_playlist_id: playlistUuid,
    p_track_id: trackUuid,
  });
  if (error) {
    throw logBackendError('playlists.addTrack', error);
  }
}

export async function removeTrackFromDbPlaylist(playlistUuid: string, trackUuid: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('remove_track_from_playlist', {
    p_playlist_id: playlistUuid,
    p_track_id: trackUuid,
  });
  if (error) {
    throw logBackendError('playlists.removeTrack', error);
  }
}

export async function reorderDbPlaylistTracks(playlistUuid: string, trackUuids: string[]): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('reorder_playlist_tracks', {
    p_playlist_id: playlistUuid,
    p_track_ids: trackUuids,
  });
  if (error) {
    throw logBackendError('playlists.reorderTracks', error);
  }
}

export async function updateDbPlaylistSharing(
  playlistUuid: string,
  visibility: PlaylistVisibility,
  regenerateToken = false
): Promise<{ visibility: PlaylistVisibility; shareToken: string | null }> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('update_playlist_sharing', {
    p_playlist_id: playlistUuid,
    p_visibility: visibility,
    p_regenerate_token: regenerateToken,
  });

  if (error) {
    throw logBackendError('playlists.updateSharing', error);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    visibility: (row?.visibility as PlaylistVisibility) ?? visibility,
    shareToken: row?.share_token ?? null,
  };
}
