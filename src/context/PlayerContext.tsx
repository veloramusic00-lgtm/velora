import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { INITIAL_PLAYLISTS, TRACKS } from '../data/catalog';
import { DEMONSTRATION_OUTPUT_DEVICES, EQUALIZER_PRESETS } from '../data/devices';
import { logBackendError } from '../lib/supabase';
import {
  clearUserHistoryInDb,
  fetchHistoryPage,
  recordPlaybackHistoryEntry,
} from '../repositories/history.repository';
import {
  fetchLikedTrackSlugs,
  likeTrackInDb,
  unlikeTrackInDb,
} from '../repositories/library.repository';
import {
  addTrackToDbPlaylist,
  createDbPlaylist,
  deleteDbPlaylist,
  fetchPlaylistsForUser,
  fetchSharedPlaylistByKey,
  removeTrackFromDbPlaylist,
  reorderDbPlaylistTracks,
  updateDbPlaylistMetadata,
  updateDbPlaylistSharing,
} from '../repositories/playlist.repository';
import { uploadUserImageAsset } from '../repositories/storage.repository';
import { getMigrationRecord, runLocalToSupabaseMigration } from '../services/migration.service';
import type {
  DownloadItem,
  EqualizerPreset,
  EqualizerState,
  ListeningHistoryEntry,
  OutputDevice,
  Playlist,
  PlaylistVisibility,
  RepeatMode,
  Track,
} from '../types/velora';
import { audioEngine } from '../utils/audioEngine';
import { inferAudioCodecFromFile, readStorage, writeStorage } from '../utils/format';
import { useAppState } from './AppStateContext';
import { useAuthContext } from './AuthContext';

interface PlayerContextValue {
  allTracks: Track[];
  getTrackById: (id: string) => Track | undefined;
  currentTrack: Track | null;
  hasActiveSession: boolean;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  upNextIds: string[];
  history: ListeningHistoryEntry[];
  historyHasMore: boolean;
  isLoadingLibrary: boolean;
  likedTrackIds: string[];
  playlists: Playlist[];
  eqState: EqualizerState;
  outputDevices: OutputDevice[];
  activeOutputDevice: OutputDevice;
  localTracks: Track[];
  downloads: DownloadItem[];
  audioEnergy: number;

  /* Global overlays */
  isNowPlayingOpen: boolean;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  isLyricsOpen: boolean;
  setLyricsOpen: (open: boolean) => void;
  isAudioInfoOpen: boolean;
  setAudioInfoOpen: (open: boolean) => void;

  /* Transport actions */
  playTrack: (trackId: string, queueTrackIds?: string[]) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  skipBy: (deltaSeconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;

  /* Queue actions */
  addToQueue: (trackId: string) => void;
  playNext: (trackId: string) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  saveQueueAsPlaylist: (title: string) => Playlist | null;

  /* Likes & Playlists */
  isLiked: (trackId: string) => boolean;
  toggleLike: (trackId: string) => void;
  createPlaylist: (title: string, description?: string, initialTrackIds?: string[]) => Playlist;
  renamePlaylist: (playlistId: string, newTitle: string) => void;
  updatePlaylistDescription: (playlistId: string, description: string) => void;
  deletePlaylist: (playlistId: string) => void;
  changePlaylistArtwork: (playlistId: string, artworkUrl: string) => void;
  uploadPlaylistArtwork: (playlistId: string, file: File) => Promise<boolean>;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => void;
  sortPlaylistTracks: (playlistId: string, by: 'title' | 'artist' | 'duration') => void;
  updatePlaylistSharing: (
    playlistId: string,
    visibility: PlaylistVisibility,
    regenerateToken?: boolean
  ) => Promise<{ visibility: PlaylistVisibility; shareToken: string | null } | null>;
  fetchSharedPlaylist: (idOrSlug: string, shareToken?: string | null) => Promise<Playlist | null>;

  /* EQ & Devices */
  setEqEnabled: (enabled: boolean) => void;
  setEqBandGain: (index: number, gainDb: number) => void;
  applyEqPreset: (presetId: string) => void;
  resetEq: () => void;
  saveCustomEqPreset: (name: string) => void;
  selectOutputDevice: (deviceId: string) => void;

  /* Local files, Downloads & History */
  importLocalFiles: (files: FileList | File[]) => Promise<number>;
  removeLocalTrack: (trackId: string) => void;
  startDemoDownload: (trackId: string) => void;
  retryDemoDownload: (downloadId: string) => void;
  removeDemoDownload: (downloadId: string) => void;
  clearListeningHistory: () => void;
  loadMoreHistory: () => Promise<void>;
}

const DEFAULT_EQ: EqualizerState = {
  enabled: true,
  activePresetId: 'flat',
  gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  customPresets: [],
};

const HISTORY_PAGE_SIZE = 25;

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, catalogBundle } = useAuthContext();
  const {
    notify,
    settings,
    profile,
    currentDeviceId,
    remoteEqState,
    persistCloudPreferences,
  } = useAppState();

  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(() =>
    readStorage<string | null>('velora_current_track_v1', 'trk-midnight-confessions')
  );
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSec, setPositionSec] = useState<number>(() =>
    readStorage<number>('velora_position_v1', 145)
  );
  const [volume, setVolumeState] = useState<number>(() => readStorage<number>('velora_volume_v1', 0.78));
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [upNextIds, setUpNextIds] = useState<string[]>(() =>
    readStorage<string[]>('velora_queue_v1', [
      'trk-starlit-reverie',
      'trk-raat-ki-galiyan',
      'trk-modular-pulse',
      'trk-cedar-strings',
    ])
  );
  const [history, setHistory] = useState<ListeningHistoryEntry[]>(() =>
    readStorage<ListeningHistoryEntry[]>('velora_history_v1', [
      { id: 'hist-1', trackId: 'trk-starlit-reverie', playedAtIso: '2026-12-11T12:15:00Z', durationListenedSec: 226 },
      { id: 'hist-2', trackId: 'trk-raat-ki-galiyan', playedAtIso: '2026-12-11T11:40:00Z', durationListenedSec: 245 },
      { id: 'hist-3', trackId: 'trk-raga-yaman', playedAtIso: '2026-12-10T22:10:00Z', durationListenedSec: 342 },
    ])
  );
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [likedTrackIds, setLikedTrackIds] = useState<string[]>(() =>
    readStorage<string[]>('velora_liked_v1', [
      'trk-midnight-confessions',
      'trk-raat-ki-galiyan',
      'trk-starlit-reverie',
      'trk-raga-yaman',
    ])
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readStorage<Playlist[]>('velora_playlists_v1', INITIAL_PLAYLISTS)
  );
  const [eqState, setEqState] = useState<EqualizerState>(() =>
    readStorage<EqualizerState>('velora_eq_v1', DEFAULT_EQ)
  );
  const [activeOutputDeviceId, setActiveOutputDeviceId] = useState<string>(() =>
    readStorage<string>('velora_output_device_v1', 'dev-speakers')
  );
  const [downloads, setDownloads] = useState<DownloadItem[]>(() =>
    readStorage<DownloadItem[]>('velora_downloads_v1', [])
  );
  const [audioEnergy, setAudioEnergy] = useState(0);

  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [isLyricsOpen, setLyricsOpen] = useState(false);
  const [isAudioInfoOpen, setAudioInfoOpen] = useState(false);

  const syncedUidRef = useRef<string | null>(null);
  const lastHistoryWriteRef = useRef<{ trackId: string; ts: number }>({ trackId: '', ts: 0 });
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const likedRef = useRef(likedTrackIds);
  likedRef.current = likedTrackIds;
  const historyRef = useRef(history);
  historyRef.current = history;

  const catalogTracks = useMemo(
    () => (catalogBundle && catalogBundle.tracks.length > 0 ? catalogBundle.tracks : TRACKS),
    [catalogBundle]
  );

  const allTracks = useMemo(() => [...catalogTracks, ...localTracks], [catalogTracks, localTracks]);

  const trackUuidBySlug = useMemo(() => {
    const map = new Map<string, string>();
    if (catalogBundle) {
      catalogBundle.trackUuidBySlug.forEach((uuid, slug) => map.set(slug, uuid));
    }
    return map;
  }, [catalogBundle]);

  const getTrackById = useCallback(
    (id: string) => allTracks.find((t) => t.id === id || t.dbId === id),
    [allTracks]
  );

  const currentTrack = useMemo(
    () => (currentTrackId ? getTrackById(currentTrackId) ?? catalogTracks[0] : null),
    [currentTrackId, getTrackById, catalogTracks]
  );

  const durationSec = currentTrack?.durationSec ?? 0;

  const activeOutputDevice = useMemo(
    () => DEMONSTRATION_OUTPUT_DEVICES.find((d) => d.id === activeOutputDeviceId) ?? DEMONSTRATION_OUTPUT_DEVICES[0],
    [activeOutputDeviceId]
  );

  // Sync local playback & guest-only library caches
  useEffect(() => writeStorage('velora_current_track_v1', currentTrackId), [currentTrackId]);
  useEffect(() => writeStorage('velora_position_v1', Math.floor(positionSec)), [positionSec]);
  useEffect(() => writeStorage('velora_volume_v1', volume), [volume]);
  useEffect(() => writeStorage('velora_queue_v1', upNextIds), [upNextIds]);
  useEffect(() => writeStorage('velora_output_device_v1', activeOutputDeviceId), [activeOutputDeviceId]);
  useEffect(() => writeStorage('velora_downloads_v1', downloads), [downloads]);

  useEffect(() => {
    if (!isAuthenticated) {
      writeStorage('velora_history_v1', history);
    }
  }, [history, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      writeStorage('velora_liked_v1', likedTrackIds);
    }
  }, [likedTrackIds, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      writeStorage('velora_playlists_v1', playlists);
    }
  }, [playlists, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      writeStorage('velora_eq_v1', eqState);
    }
  }, [eqState, isAuthenticated]);

  // Apply remote cloud EQ preferences when hydrated for an authenticated user
  useEffect(() => {
    if (isAuthenticated && remoteEqState) {
      setEqState((prev) => ({
        enabled: remoteEqState.enabled ?? prev.enabled,
        activePresetId: remoteEqState.activePresetId ?? prev.activePresetId,
        gains: Array.isArray(remoteEqState.gains) && remoteEqState.gains.length === 10
          ? remoteEqState.gains
          : prev.gains,
        customPresets: Array.isArray(remoteEqState.customPresets)
          ? remoteEqState.customPresets
          : prev.customPresets,
      }));
    }
  }, [isAuthenticated, remoteEqState]);

  // Hydrate or purge account-specific playlists, likes, and history on session/account switch
  useEffect(() => {
    const uid = user?.id ?? null;

    if (!uid || !isAuthenticated) {
      if (syncedUidRef.current !== null) {
        syncedUidRef.current = null;
        setHistory(
          readStorage<ListeningHistoryEntry[]>('velora_history_v1', [
            { id: 'hist-1', trackId: 'trk-starlit-reverie', playedAtIso: '2026-12-11T12:15:00Z', durationListenedSec: 226 },
            { id: 'hist-2', trackId: 'trk-raat-ki-galiyan', playedAtIso: '2026-12-11T11:40:00Z', durationListenedSec: 245 },
            { id: 'hist-3', trackId: 'trk-raga-yaman', playedAtIso: '2026-12-10T22:10:00Z', durationListenedSec: 342 },
          ])
        );
        setLikedTrackIds(
          readStorage<string[]>('velora_liked_v1', [
            'trk-midnight-confessions',
            'trk-raat-ki-galiyan',
            'trk-starlit-reverie',
            'trk-raga-yaman',
          ])
        );
        setPlaylists(readStorage<Playlist[]>('velora_playlists_v1', INITIAL_PLAYLISTS));
        setHistoryHasMore(false);
      }
      return;
    }

    if (!catalogBundle) return;
    if (syncedUidRef.current === uid) return;
    syncedUidRef.current = uid;

    let cancelled = false;
    setIsLoadingLibrary(true);
    // Immediately clear prior account data to prevent cross-account visibility
    setPlaylists(catalogBundle.systemPlaylists);
    setLikedTrackIds([]);
    setHistory([]);
    setHistoryHasMore(false);

    const hydrateAccountData = async () => {
      try {
        const existingPlaylists = await fetchPlaylistsForUser(uid, catalogBundle.trackSlugByUuid);
        const existingSourceIds = new Set<string>();
        const migrationBefore = getMigrationRecord(uid);

        if (!migrationBefore || migrationBefore.status !== 'completed') {
          // Run safe one-time migration from legacy browser storage
          const migrationResult = await runLocalToSupabaseMigration({
            userId: uid,
            email: user?.email ?? '',
            trackUuidBySlug: catalogBundle.trackUuidBySlug,
            existingDbSourceLocalIds: existingSourceIds,
          });
          if (!cancelled && migrationResult.status === 'completed') {
            const importedTotal = migrationResult.playlistsImported + migrationResult.likesImported;
            if (importedTotal > 0) {
              notify(
                `Synced ${migrationResult.playlistsImported} playlists and ${migrationResult.likesImported} liked songs to your account`,
                'success'
              );
            }
          }
        }

        const [plRes, likesRes, histRes] = await Promise.all([
          existingPlaylists.length > 0 && migrationBefore?.status === 'completed'
            ? Promise.resolve(existingPlaylists)
            : fetchPlaylistsForUser(uid, catalogBundle.trackSlugByUuid),
          fetchLikedTrackSlugs(uid, catalogBundle.trackSlugByUuid),
          fetchHistoryPage(uid, catalogBundle.trackSlugByUuid, 0, HISTORY_PAGE_SIZE),
        ]);

        if (cancelled) return;
        setPlaylists(plRes);
        setLikedTrackIds(likesRes);
        setHistory(histRes.entries);
        setHistoryHasMore(histRes.hasMore);
      } catch (err) {
        if (cancelled) return;
        const normalized = logBackendError('playerContext.hydrateAccount', err);
        notify(normalized.message, 'error');
      } finally {
        if (!cancelled) setIsLoadingLibrary(false);
      }
    };

    void hydrateAccountData();

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.email, isAuthenticated, catalogBundle, notify]);

  // Sync audio volume and EQ
  useEffect(() => {
    audioEngine.setVolume(volume, muted);
  }, [volume, muted]);

  useEffect(() => {
    audioEngine.applyEqualizer(eqState.enabled, eqState.gains);
  }, [eqState.enabled, eqState.gains]);

  const recordHistory = useCallback(
    (track: Track, completed = false) => {
      if (!settings.privacy.saveListeningHistory) return;
      const now = Date.now();
      if (
        !completed &&
        lastHistoryWriteRef.current.trackId === track.id &&
        now - lastHistoryWriteRef.current.ts < 12000
      ) {
        return;
      }
      lastHistoryWriteRef.current = { trackId: track.id, ts: now };

      const entry: ListeningHistoryEntry = {
        id: `hist-${now}`,
        trackId: track.id,
        playedAtIso: new Date(now).toISOString(),
        durationListenedSec: completed ? track.durationSec : 0,
        completed,
      };
      setHistory((prev) => [entry, ...prev.slice(0, 99)]);

      if (isAuthenticated && user?.id) {
        const trackUuid = track.dbId ?? trackUuidBySlug.get(track.id);
        if (trackUuid) {
          void recordPlaybackHistoryEntry({
            userId: user.id,
            trackUuid,
            progressSeconds: entry.durationListenedSec,
            completed,
            deviceId: currentDeviceId,
            playedAtIso: entry.playedAtIso,
          })
            .then((dbEntryId) => {
              setHistory((prev) =>
                prev.map((item) => (item.id === entry.id ? { ...item, id: dbEntryId } : item))
              );
            })
            .catch((err) => {
              logBackendError('history.record', err);
            });
        }
      }
    },
    [settings.privacy.saveListeningHistory, isAuthenticated, user?.id, trackUuidBySlug, currentDeviceId]
  );

  const loadMoreHistory = useCallback(async () => {
    if (!isAuthenticated || !user?.id || !catalogBundle || !historyHasMore) return;
    try {
      const page = await fetchHistoryPage(
        user.id,
        catalogBundle.trackSlugByUuid,
        historyRef.current.length,
        HISTORY_PAGE_SIZE
      );
      setHistory((prev) => [...prev, ...page.entries]);
      setHistoryHasMore(page.hasMore);
    } catch (err) {
      const normalized = logBackendError('history.loadMore', err);
      notify(normalized.message, 'error');
    }
  }, [isAuthenticated, user?.id, catalogBundle, historyHasMore, notify]);

  const startTrackAudio = useCallback(
    (track: Track, startSec = 0) => {
      if (track.sourceKind === 'local-file' && track.localObjectUrl) {
        audioEngine.startLocalAudio(track.localObjectUrl, volume, muted, startSec);
      } else {
        audioEngine.startDemoSynth(
          track.synthChordHz,
          volume,
          muted,
          settings.playback.demoAudioSynthEnabled
        );
      }
      audioEngine.applyEqualizer(eqState.enabled, eqState.gains);
    },
    [volume, muted, settings.playback.demoAudioSynthEnabled, eqState.enabled, eqState.gains]
  );

  const nextTrackRef = useRef<() => void>(() => {});

  const playTrack = useCallback(
    (trackId: string, queueTrackIds?: string[]) => {
      const target = getTrackById(trackId);
      if (!target) return;

      if (queueTrackIds && queueTrackIds.length > 0) {
        const idx = queueTrackIds.indexOf(trackId);
        const remaining =
          idx >= 0 ? queueTrackIds.slice(idx + 1) : queueTrackIds.filter((id) => id !== trackId);
        setUpNextIds(remaining);
      }

      setCurrentTrackId(target.id);
      setPositionSec(0);
      setHasActiveSession(true);
      setIsPlaying(true);
      recordHistory(target, false);
      startTrackAudio(target, 0);
    },
    [getTrackById, recordHistory, startTrackAudio]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentTrack) {
      if (catalogTracks[0]) playTrack(catalogTracks[0].id);
      return;
    }
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      startTrackAudio(currentTrack, positionSec);
      setHasActiveSession(true);
      setIsPlaying(true);
    }
  }, [currentTrack, isPlaying, playTrack, positionSec, startTrackAudio, catalogTracks]);

  const nextTrack = useCallback(() => {
    if (!currentTrack) return;
    if (repeat === 'one') {
      setPositionSec(0);
      startTrackAudio(currentTrack, 0);
      setIsPlaying(true);
      return;
    }

    let nextId: string | undefined;
    const nextQueue = [...upNextIds];

    if (nextQueue.length > 0) {
      if (shuffle) {
        const randIdx = Math.floor(Math.random() * nextQueue.length);
        nextId = nextQueue[randIdx];
        nextQueue.splice(randIdx, 1);
      } else {
        nextId = nextQueue.shift();
      }
      setUpNextIds(nextQueue);
    } else if (repeat === 'all' || settings.playback.autoplay) {
      const currentIdx = allTracks.findIndex((t) => t.id === currentTrack.id);
      const nextIdx = shuffle
        ? Math.floor(Math.random() * allTracks.length)
        : (currentIdx + 1) % allTracks.length;
      nextId = allTracks[nextIdx]?.id;
    }

    if (nextId) {
      const target = getTrackById(nextId);
      if (target) {
        setCurrentTrackId(target.id);
        setPositionSec(0);
        setIsPlaying(true);
        recordHistory(target, false);
        startTrackAudio(target, 0);
        return;
      }
    }

    audioEngine.pause();
    setIsPlaying(false);
  }, [
    allTracks,
    currentTrack,
    getTrackById,
    recordHistory,
    repeat,
    settings.playback.autoplay,
    shuffle,
    startTrackAudio,
    upNextIds,
  ]);

  useEffect(() => {
    nextTrackRef.current = nextTrack;
  }, [nextTrack]);

  const prevTrack = useCallback(() => {
    if (!currentTrack) return;
    if (positionSec > 4) {
      setPositionSec(0);
      audioEngine.seekLocal(0);
      return;
    }
    const idx = allTracks.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx <= 0 ? allTracks.length - 1 : idx - 1;
    const prevTarget = allTracks[prevIdx];
    if (prevTarget) {
      playTrack(prevTarget.id);
    }
  }, [allTracks, currentTrack, playTrack, positionSec]);

  const seekTo = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(durationSec, seconds));
      setPositionSec(clamped);
      audioEngine.seekLocal(clamped);
    },
    [durationSec]
  );

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      seekTo(positionSec + deltaSeconds);
    },
    [positionSec, seekTo]
  );

  useEffect(() => {
    if (!isPlaying || !currentTrack) return;
    const timer = window.setInterval(() => {
      if (currentTrack.sourceKind === 'local-file') {
        const el = audioEngine.getAudioElement();
        if (el && Number.isFinite(el.currentTime)) {
          setPositionSec(el.currentTime);
          if (el.ended) {
            nextTrackRef.current();
          }
        }
      } else {
        setPositionSec((prev) => {
          if (prev + 0.25 >= currentTrack.durationSec) {
            window.setTimeout(() => {
              recordHistory(currentTrack, true);
              nextTrackRef.current();
            }, 0);
            return currentTrack.durationSec;
          }
          return prev + 0.25;
        });
      }
      setAudioEnergy(audioEngine.getEnergyLevel());
    }, 250);

    return () => {
      window.clearInterval(timer);
      setAudioEnergy(0);
    };
  }, [isPlaying, currentTrack, recordHistory]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
  }, []);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  const toggleShuffle = useCallback(() => {
    setShuffle((s) => {
      notify(!s ? 'Shuffle enabled' : 'Shuffle off', 'info');
      return !s;
    });
  }, [notify]);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => {
      const next: RepeatMode = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      notify(
        next === 'off' ? 'Repeat off' : next === 'all' ? 'Repeat all' : 'Repeat current track',
        'info'
      );
      return next;
    });
  }, [notify]);

  const addToQueue = useCallback(
    (trackId: string) => {
      const trk = getTrackById(trackId);
      setUpNextIds((prev) => [...prev, trackId]);
      notify(trk ? `Added "${trk.title}" to queue` : 'Track added to queue', 'success');
    },
    [getTrackById, notify]
  );

  const playNext = useCallback(
    (trackId: string) => {
      const trk = getTrackById(trackId);
      setUpNextIds((prev) => [trackId, ...prev]);
      notify(trk ? `"${trk.title}" will play next` : 'Added to play next', 'success');
    },
    [getTrackById, notify]
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      setUpNextIds((prev) => prev.filter((_, idx) => idx !== index));
      notify('Removed from queue', 'info');
    },
    [notify]
  );

  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    setUpNextIds((prev) => {
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= prev.length || toIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  }, []);

  const clearQueue = useCallback(() => {
    setUpNextIds([]);
    notify('Queue cleared', 'info');
  }, [notify]);

  const isLiked = useCallback((trackId: string) => likedTrackIds.includes(trackId), [likedTrackIds]);

  const toggleLike = useCallback(
    (trackId: string) => {
      const trk = getTrackById(trackId);
      const prevLikes = likedRef.current;
      const exists = prevLikes.includes(trackId);
      const nextLikes = exists ? prevLikes.filter((id) => id !== trackId) : [trackId, ...prevLikes];

      setLikedTrackIds(nextLikes);
      notify(
        exists
          ? `Removed ${trk ? `"${trk.title}"` : 'track'} from favourites`
          : `Added ${trk ? `"${trk.title}"` : 'track'} to favourites`,
        'success'
      );

      if (isAuthenticated && user?.id) {
        const trackUuid = trk?.dbId ?? trackUuidBySlug.get(trackId);
        if (!trackUuid) return;
        const op = exists ? unlikeTrackInDb(user.id, trackUuid) : likeTrackInDb(user.id, trackUuid);
        void op.catch((err) => {
          setLikedTrackIds(prevLikes);
          const normalized = logBackendError('likes.toggle', err);
          notify(normalized.message, 'error');
        });
      }
    },
    [getTrackById, notify, isAuthenticated, user?.id, trackUuidBySlug]
  );

  const resolvePlaylistUuid = (playlistId: string): string | null => {
    const found = playlistsRef.current.find((p) => p.id === playlistId || p.dbId === playlistId);
    return found?.dbId ?? (/^[0-9a-f-]{36}$/i.test(playlistId) ? playlistId : null);
  };

  const createPlaylist = useCallback(
    (title: string, description = 'Custom VELORA playlist', initialTrackIds: string[] = []): Playlist => {
      const firstTrack = initialTrackIds[0] ? getTrackById(initialTrackIds[0]) : undefined;
      const generatedUuid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `pl-user-${Date.now()}`;

      const created: Playlist = {
        id: isAuthenticated ? generatedUuid : `pl-user-${Date.now()}`,
        dbId: isAuthenticated ? generatedUuid : undefined,
        userId: user?.id ?? null,
        visibility: 'private',
        shareToken: null,
        isSystem: false,
        title: title.trim() || 'Untitled Playlist',
        description,
        creatorName: profile.displayName || 'Listener',
        artworkUrl: firstTrack?.artworkUrl ?? '/artwork/grand-piano.jpg',
        category: 'User',
        trackIds: initialTrackIds,
      };

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) => [created, ...prev]);
      notify(`Playlist "${created.title}" created`, 'success');

      if (isAuthenticated && user?.id) {
        const trackUuids = initialTrackIds
          .map((tid) => getTrackById(tid)?.dbId ?? trackUuidBySlug.get(tid))
          .filter((u): u is string => Boolean(u));

        void createDbPlaylist({
          id: generatedUuid,
          userId: user.id,
          name: created.title,
          description: created.description,
          creatorName: created.creatorName,
          artworkUrl: created.artworkUrl,
          initialTrackUuids: trackUuids,
          visibility: 'private',
        }).catch((err) => {
          setPlaylists(prevSnapshot);
          const normalized = logBackendError('playlists.create', err);
          notify(normalized.message, 'error');
        });
      }

      return created;
    },
    [getTrackById, notify, isAuthenticated, user?.id, profile.displayName, trackUuidBySlug]
  );

  const saveQueueAsPlaylist = useCallback(
    (title: string): Playlist | null => {
      const combined = [...(currentTrackId ? [currentTrackId] : []), ...upNextIds];
      if (combined.length === 0) return null;
      return createPlaylist(title || 'Queue Snapshot', 'Saved directly from playback queue', combined);
    },
    [createPlaylist, currentTrackId, upNextIds]
  );

  const renamePlaylist = useCallback(
    (playlistId: string, newTitle: string) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return;

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) => prev.map((pl) => (pl.id === playlistId ? { ...pl, title: trimmed } : pl)));
      notify('Playlist updated', 'success');

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        if (dbId) {
          void updateDbPlaylistMetadata(dbId, user.id, { name: trimmed }).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.rename', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [notify, isAuthenticated, user?.id]
  );

  const updatePlaylistDescription = useCallback(
    (playlistId: string, description: string) => {
      const trimmed = description.trim();
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return;

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) =>
        prev.map((pl) => (pl.id === playlistId ? { ...pl, description: trimmed } : pl))
      );
      notify('Playlist description updated', 'success');

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        if (dbId) {
          void updateDbPlaylistMetadata(dbId, user.id, { description: trimmed }).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.updateDescription', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [notify, isAuthenticated, user?.id]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return;

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      notify('Playlist deleted', 'info');

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        if (dbId) {
          void deleteDbPlaylist(dbId, user.id).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.delete', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [notify, isAuthenticated, user?.id]
  );

  const changePlaylistArtwork = useCallback(
    (playlistId: string, artworkUrl: string) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return;

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) => prev.map((pl) => (pl.id === playlistId ? { ...pl, artworkUrl } : pl)));
      notify('Playlist artwork updated', 'success');

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        if (dbId) {
          void updateDbPlaylistMetadata(dbId, user.id, { artworkUrl }).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.updateArtwork', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [notify, isAuthenticated, user?.id]
  );

  const uploadPlaylistArtwork = useCallback(
    async (playlistId: string, file: File): Promise<boolean> => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return false;
      if (!isAuthenticated || !user?.id) {
        notify('Sign in to upload custom playlist artwork.', 'warning');
        return false;
      }
      try {
        const { publicUrl } = await uploadUserImageAsset({
          bucket: 'playlist-artwork',
          userId: user.id,
          file,
          assetPrefix: `pl-${playlistId.slice(0, 8)}`,
          previousUrl: target.artworkUrl,
        });
        changePlaylistArtwork(playlistId, publicUrl);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to upload playlist artwork.';
        notify(msg, 'error');
        return false;
      }
    },
    [isAuthenticated, user?.id, notify, changePlaylistArtwork]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem || target.trackIds.includes(trackId)) return;

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, trackIds: [...pl.trackIds, trackId] } : pl
        )
      );
      notify('Added to playlist', 'success');

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        const trackUuid = getTrackById(trackId)?.dbId ?? trackUuidBySlug.get(trackId);
        if (dbId && trackUuid) {
          void addTrackToDbPlaylist(dbId, trackUuid).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.addTrack', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [notify, isAuthenticated, user?.id, getTrackById, trackUuidBySlug]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return;

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== trackId) } : pl
        )
      );
      notify('Track removed from playlist', 'info');

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        const trackUuid = getTrackById(trackId)?.dbId ?? trackUuidBySlug.get(trackId);
        if (dbId && trackUuid) {
          void removeTrackFromDbPlaylist(dbId, trackUuid).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.removeTrack', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [notify, isAuthenticated, user?.id, getTrackById, trackUuidBySlug]
  );

  const reorderPlaylistTracks = useCallback(
    (playlistId: string, fromIndex: number, toIndex: number) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return;
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= target.trackIds.length || toIndex >= target.trackIds.length) {
        return;
      }

      const prevSnapshot = playlistsRef.current;
      const copy = [...target.trackIds];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);

      setPlaylists((prev) =>
        prev.map((pl) => (pl.id === playlistId ? { ...pl, trackIds: copy } : pl))
      );

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        const uuids = copy
          .map((tid) => getTrackById(tid)?.dbId ?? trackUuidBySlug.get(tid))
          .filter((u): u is string => Boolean(u));
        if (dbId && uuids.length === copy.length) {
          void reorderDbPlaylistTracks(dbId, uuids).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.reorder', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [isAuthenticated, user?.id, getTrackById, trackUuidBySlug, notify]
  );

  const sortPlaylistTracks = useCallback(
    (playlistId: string, by: 'title' | 'artist' | 'duration') => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target) return;

      const sorted = [...target.trackIds].sort((aId, bId) => {
        const a = getTrackById(aId);
        const b = getTrackById(bId);
        if (!a || !b) return 0;
        if (by === 'title') return a.title.localeCompare(b.title);
        if (by === 'artist') return a.artistName.localeCompare(b.artistName);
        return a.durationSec - b.durationSec;
      });

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) =>
        prev.map((pl) => (pl.id === playlistId ? { ...pl, trackIds: sorted } : pl))
      );
      notify(`Playlist sorted by ${by}`, 'info');

      if (isAuthenticated && user?.id && !target.isSystem) {
        const dbId = resolvePlaylistUuid(playlistId);
        const uuids = sorted
          .map((tid) => getTrackById(tid)?.dbId ?? trackUuidBySlug.get(tid))
          .filter((u): u is string => Boolean(u));
        if (dbId && uuids.length === sorted.length) {
          void reorderDbPlaylistTracks(dbId, uuids).catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.sort', err);
            notify(normalized.message, 'error');
          });
        }
      }
    },
    [getTrackById, notify, isAuthenticated, user?.id, trackUuidBySlug]
  );

  const updatePlaylistSharing = useCallback(
    async (
      playlistId: string,
      visibility: PlaylistVisibility,
      regenerateToken = false
    ): Promise<{ visibility: PlaylistVisibility; shareToken: string | null } | null> => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return null;
      if (!isAuthenticated || !user?.id) {
        notify('Sign in to publish or share cloud playlist links.', 'warning');
        return null;
      }

      const dbId = resolvePlaylistUuid(playlistId);
      if (!dbId) return null;

      try {
        const updated = await updateDbPlaylistSharing(dbId, visibility, regenerateToken);
        setPlaylists((prev) =>
          prev.map((pl) =>
            pl.id === playlistId
              ? { ...pl, visibility: updated.visibility, shareToken: updated.shareToken }
              : pl
          )
        );
        notify(
          updated.visibility === 'private'
            ? 'Playlist set to Private (share link revoked)'
            : `Playlist sharing updated (${updated.visibility})`,
          'success'
        );
        return updated;
      } catch (err) {
        const normalized = logBackendError('playlists.updateSharing', err);
        notify(normalized.message, 'error');
        return null;
      }
    },
    [isAuthenticated, user?.id, notify]
  );

  const fetchSharedPlaylist = useCallback(
    async (idOrSlug: string, shareToken?: string | null): Promise<Playlist | null> => {
      try {
        return await fetchSharedPlaylistByKey(idOrSlug, shareToken);
      } catch {
        return null;
      }
    },
    []
  );

  /* Equalizer actions (debounced cloud persistence handled by AppStateContext) */
  const setEqEnabled = useCallback(
    (enabled: boolean) => {
      setEqState((prev) => {
        const next = { ...prev, enabled };
        persistCloudPreferences(next);
        return next;
      });
    },
    [persistCloudPreferences]
  );

  const setEqBandGain = useCallback(
    (index: number, gainDb: number) => {
      const clamped = Math.max(-12, Math.min(12, Number(gainDb.toFixed(1))));
      setEqState((prev) => {
        const nextGains = [...prev.gains];
        nextGains[index] = clamped;
        const next = { ...prev, activePresetId: 'custom', gains: nextGains };
        persistCloudPreferences(next);
        return next;
      });
    },
    [persistCloudPreferences]
  );

  const applyEqPreset = useCallback(
    (presetId: string) => {
      setEqState((prev) => {
        const allPresets = [...EQUALIZER_PRESETS, ...prev.customPresets];
        const found = allPresets.find((p) => p.id === presetId);
        if (!found) return prev;
        const next = {
          ...prev,
          enabled: true,
          activePresetId: found.id,
          gains: [...found.gains],
        };
        persistCloudPreferences(next);
        notify(`Equalizer preset: ${found.name}`, 'info');
        return next;
      });
    },
    [notify, persistCloudPreferences]
  );

  const resetEq = useCallback(() => {
    setEqState((prev) => {
      const next = {
        ...prev,
        activePresetId: 'flat',
        gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      };
      persistCloudPreferences(next);
      return next;
    });
    notify('Equalizer reset to Flat', 'info');
  }, [notify, persistCloudPreferences]);

  const saveCustomEqPreset = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setEqState((prev) => {
        const preset: EqualizerPreset = {
          id: `eq-custom-${Date.now()}`,
          name: trimmed,
          gains: [...prev.gains],
          isCustom: true,
        };
        const next = {
          ...prev,
          activePresetId: preset.id,
          customPresets: [preset, ...prev.customPresets],
        };
        persistCloudPreferences(next);
        notify(`Saved EQ preset "${trimmed}"`, 'success');
        return next;
      });
    },
    [notify, persistCloudPreferences]
  );

  const selectOutputDevice = useCallback(
    (deviceId: string) => {
      const found = DEMONSTRATION_OUTPUT_DEVICES.find((d) => d.id === deviceId);
      if (!found) return;
      setActiveOutputDeviceId(deviceId);
      notify(`Output profile switched to ${found.name}`, 'info');
    },
    [notify]
  );

  /* Local Music browser file picker */
  const importLocalFiles = useCallback(
    async (files: FileList | File[]): Promise<number> => {
      const list = Array.from(files).filter(
        (f) => f.type.startsWith('audio/') || /\.(mp3|wav|flac|m4a|aac|ogg|opus)$/i.test(f.name)
      );
      if (list.length === 0) return 0;

      const created: Track[] = await Promise.all(
        list.map(
          (file, idx) =>
            new Promise<Track>((resolve) => {
              const url = URL.createObjectURL(file);
              const probe = new Audio();
              probe.preload = 'metadata';
              probe.src = url;

              const cleanTitle = file.name.replace(/\.[^.]+$/, '');
              const codecInfo = inferAudioCodecFromFile(file);

              const finalize = (dur: number) => {
                resolve({
                  id: `local-${Date.now()}-${idx}`,
                  title: cleanTitle,
                  artistId: 'local-artist',
                  artistName: 'Local File',
                  albumId: 'local-album',
                  albumTitle: 'Device Selection (Session Only)',
                  durationSec: Number.isFinite(dur) && dur > 0 ? Math.round(dur) : 180,
                  artworkUrl: '/artwork/acoustic-guitar.jpg',
                  genreIds: [],
                  language: 'Instrumental',
                  releaseYear: new Date(file.lastModified).getFullYear(),
                  waveformPeaks: Array.from({ length: 44 }, (_, i) =>
                    Number((0.25 + 0.65 * Math.abs(Math.sin((i + idx) * 0.45))).toFixed(2))
                  ),
                  sourceKind: 'local-file',
                  localObjectUrl: url,
                  audioMetadata: {
                    codec: codecInfo.codec,
                    bitDepth: 'Unknown',
                    sampleRate: 'Unknown',
                    bitrate:
                      Number.isFinite(dur) && dur > 0
                        ? `${Math.round((file.size * 8) / dur / 1000)} kbps (avg)`
                        : 'Unknown',
                    fileSize: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
                    audioSource: 'Browser File Picker (Local)',
                    playbackFormat: codecInfo.playbackFormat,
                    badges: codecInfo.badges,
                    isDemonstration: false,
                    notes: 'Bit depth and hardware sample rate are not exposed by standard browser file APIs.',
                  },
                });
              };

              probe.onloadedmetadata = () => finalize(probe.duration);
              probe.onerror = () => finalize(180);
              window.setTimeout(() => finalize(probe.duration || 180), 1200);
            })
        )
      );

      setLocalTracks((prev) => [...created, ...prev]);
      notify(`Loaded ${created.length} local audio ${created.length === 1 ? 'file' : 'files'}`, 'success');
      return created.length;
    },
    [notify]
  );

  const removeLocalTrack = useCallback((trackId: string) => {
    setLocalTracks((prev) => {
      const target = prev.find((t) => t.id === trackId);
      if (target?.localObjectUrl) URL.revokeObjectURL(target.localObjectUrl);
      return prev.filter((t) => t.id !== trackId);
    });
  }, []);

  /* Honest demo download queue */
  const startDemoDownload = useCallback(
    (trackId: string) => {
      const trk = getTrackById(trackId);
      if (!trk) return;
      if (downloads.some((d) => d.trackId === trackId)) {
        notify('Already in download queue', 'info');
        return;
      }
      const dlId = `dl-${Date.now()}`;
      setDownloads((prev) => [
        {
          id: dlId,
          trackId,
          status: 'downloading',
          progressPct: 18,
          sizeLabel: trk.audioMetadata.fileSize,
        },
        ...prev,
      ]);
      notify(`Demo cache requested for "${trk.title}"`, 'info');
      window.setTimeout(() => {
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === dlId
              ? settings.general.demoOfflineMode
                ? { ...d, status: 'failed', progressPct: 34, errorMessage: 'Offline mode active — cannot reach streaming provider.' }
                : { ...d, status: 'demo-cached', progressPct: 100 }
              : d
          )
        );
      }, 900);
    },
    [downloads, getTrackById, notify, settings.general.demoOfflineMode]
  );

  const retryDemoDownload = useCallback(
    (downloadId: string) => {
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === downloadId
            ? { ...d, status: 'downloading', progressPct: 25, errorMessage: undefined }
            : d
        )
      );
      window.setTimeout(() => {
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === downloadId
              ? settings.general.demoOfflineMode
                ? { ...d, status: 'failed', progressPct: 40, errorMessage: 'Offline mode active — retry when online.' }
                : { ...d, status: 'demo-cached', progressPct: 100 }
              : d
          )
        );
      }, 800);
    },
    [settings.general.demoOfflineMode]
  );

  const removeDemoDownload = useCallback(
    (downloadId: string) => {
      setDownloads((prev) => prev.filter((d) => d.id !== downloadId));
      notify('Removed from downloads', 'info');
    },
    [notify]
  );

  const clearListeningHistory = useCallback(() => {
    const prevSnapshot = historyRef.current;
    setHistory([]);
    setHistoryHasMore(false);
    notify('Listening history cleared', 'info');

    if (isAuthenticated && user?.id) {
      void clearUserHistoryInDb(user.id).catch((err) => {
        setHistory(prevSnapshot);
        const normalized = logBackendError('history.clear', err);
        notify(normalized.message, 'error');
      });
    }
  }, [notify, isAuthenticated, user?.id]);

  const openNowPlaying = useCallback(() => setIsNowPlayingOpen(true), []);
  const closeNowPlaying = useCallback(() => setIsNowPlayingOpen(false), []);

  return (
    <PlayerContext.Provider
      value={{
        allTracks,
        getTrackById,
        currentTrack,
        hasActiveSession,
        isPlaying,
        positionSec,
        durationSec,
        volume,
        muted,
        shuffle,
        repeat,
        upNextIds,
        history,
        historyHasMore,
        isLoadingLibrary,
        likedTrackIds,
        playlists,
        eqState,
        outputDevices: DEMONSTRATION_OUTPUT_DEVICES,
        activeOutputDevice,
        localTracks,
        downloads,
        audioEnergy,
        isNowPlayingOpen,
        openNowPlaying,
        closeNowPlaying,
        isQueueOpen,
        setQueueOpen,
        isLyricsOpen,
        setLyricsOpen,
        isAudioInfoOpen,
        setAudioInfoOpen,
        playTrack,
        togglePlayPause,
        nextTrack,
        prevTrack,
        seekTo,
        skipBy,
        setVolume,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        addToQueue,
        playNext,
        removeFromQueue,
        reorderQueue,
        clearQueue,
        saveQueueAsPlaylist,
        isLiked,
        toggleLike,
        createPlaylist,
        renamePlaylist,
        updatePlaylistDescription,
        deletePlaylist,
        changePlaylistArtwork,
        uploadPlaylistArtwork,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        reorderPlaylistTracks,
        sortPlaylistTracks,
        updatePlaylistSharing,
        fetchSharedPlaylist,
        setEqEnabled,
        setEqBandGain,
        applyEqPreset,
        resetEq,
        saveCustomEqPreset,
        selectOutputDevice,
        importLocalFiles,
        removeLocalTrack,
        startDemoDownload,
        retryDemoDownload,
        removeDemoDownload,
        clearListeningHistory,
        loadMoreHistory,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
}
