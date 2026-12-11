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
import type {
  DownloadItem,
  EqualizerPreset,
  EqualizerState,
  ListeningHistoryEntry,
  OutputDevice,
  Playlist,
  RepeatMode,
  Track,
} from '../types/velora';
import { audioEngine } from '../utils/audioEngine';
import { inferAudioCodecFromFile, readStorage, writeStorage } from '../utils/format';
import { useAppState } from './AppStateContext';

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
  deletePlaylist: (playlistId: string) => void;
  changePlaylistArtwork: (playlistId: string, artworkUrl: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => void;
  sortPlaylistTracks: (playlistId: string, by: 'title' | 'artist' | 'duration') => void;

  /* EQ & Devices */
  setEqEnabled: (enabled: boolean) => void;
  setEqBandGain: (index: number, gainDb: number) => void;
  applyEqPreset: (presetId: string) => void;
  resetEq: () => void;
  saveCustomEqPreset: (name: string) => void;
  selectOutputDevice: (deviceId: string) => void;

  /* Local files & Downloads */
  importLocalFiles: (files: FileList | File[]) => Promise<number>;
  removeLocalTrack: (trackId: string) => void;
  startDemoDownload: (trackId: string) => void;
  retryDemoDownload: (downloadId: string) => void;
  removeDemoDownload: (downloadId: string) => void;
  clearListeningHistory: () => void;
}

const DEFAULT_EQ: EqualizerState = {
  enabled: true,
  activePresetId: 'flat',
  gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  customPresets: [],
};

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { notify, settings } = useAppState();

  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(() =>
    readStorage<string | null>('velora_current_track_v1', 'trk-midnight-confessions')
  );
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSec, setPositionSec] = useState<number>(() =>
    readStorage<number>('velora_position_v1', 145) // 2:25 matches reference crop!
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

  const allTracks = useMemo(() => [...TRACKS, ...localTracks], [localTracks]);

  const getTrackById = useCallback(
    (id: string) => allTracks.find((t) => t.id === id),
    [allTracks]
  );

  const currentTrack = useMemo(
    () => (currentTrackId ? getTrackById(currentTrackId) ?? TRACKS[0] : null),
    [currentTrackId, getTrackById]
  );

  const durationSec = currentTrack?.durationSec ?? 0;

  const activeOutputDevice = useMemo(
    () => DEMONSTRATION_OUTPUT_DEVICES.find((d) => d.id === activeOutputDeviceId) ?? DEMONSTRATION_OUTPUT_DEVICES[0],
    [activeOutputDeviceId]
  );

  // Persist player preferences
  useEffect(() => writeStorage('velora_current_track_v1', currentTrackId), [currentTrackId]);
  useEffect(() => writeStorage('velora_position_v1', Math.floor(positionSec)), [positionSec]);
  useEffect(() => writeStorage('velora_volume_v1', volume), [volume]);
  useEffect(() => writeStorage('velora_queue_v1', upNextIds), [upNextIds]);
  useEffect(() => writeStorage('velora_history_v1', history), [history]);
  useEffect(() => writeStorage('velora_liked_v1', likedTrackIds), [likedTrackIds]);
  useEffect(() => writeStorage('velora_playlists_v1', playlists), [playlists]);
  useEffect(() => writeStorage('velora_eq_v1', eqState), [eqState]);
  useEffect(() => writeStorage('velora_output_device_v1', activeOutputDeviceId), [activeOutputDeviceId]);
  useEffect(() => writeStorage('velora_downloads_v1', downloads), [downloads]);

  // Sync audio volume and EQ
  useEffect(() => {
    audioEngine.setVolume(volume, muted);
  }, [volume, muted]);

  useEffect(() => {
    audioEngine.applyEqualizer(eqState.enabled, eqState.gains);
  }, [eqState.enabled, eqState.gains]);

  const recordHistory = useCallback(
    (track: Track) => {
      if (!settings.privacy.saveListeningHistory) return;
      setHistory((prev) => [
        {
          id: `hist-${Date.now()}`,
          trackId: track.id,
          playedAtIso: new Date().toISOString(),
          durationListenedSec: track.durationSec,
        },
        ...prev.slice(0, 49),
      ]);
    },
    [settings.privacy.saveListeningHistory]
  );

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
        const remaining = idx >= 0 ? queueTrackIds.slice(idx + 1) : queueTrackIds.filter((id) => id !== trackId);
        setUpNextIds(remaining);
      }

      setCurrentTrackId(trackId);
      setPositionSec(0);
      setHasActiveSession(true);
      setIsPlaying(true);
      recordHistory(target);
      startTrackAudio(target, 0);
    },
    [getTrackById, recordHistory, startTrackAudio]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentTrack) {
      playTrack(TRACKS[0].id);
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
  }, [currentTrack, isPlaying, playTrack, positionSec, startTrackAudio]);

  const nextTrack = useCallback(() => {
    if (!currentTrack) return;
    if (repeat === 'one') {
      setPositionSec(0);
      startTrackAudio(currentTrack, 0);
      setIsPlaying(true);
      return;
    }

    let nextId: string | undefined;
    let nextQueue = [...upNextIds];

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
        setCurrentTrackId(nextId);
        setPositionSec(0);
        setIsPlaying(true);
        recordHistory(target);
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

  // Playback progress ticker & energy meter
  useEffect(() => {
    if (!isPlaying || !currentTrack) {
      return;
    }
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
            window.setTimeout(() => nextTrackRef.current(), 0);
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
  }, [isPlaying, currentTrack]);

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
      setLikedTrackIds((prev) => {
        const exists = prev.includes(trackId);
        notify(
          exists
            ? `Removed ${trk ? `"${trk.title}"` : 'track'} from favourites`
            : `Added ${trk ? `"${trk.title}"` : 'track'} to favourites`,
          'success'
        );
        return exists ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
      });
    },
    [getTrackById, notify]
  );

  const createPlaylist = useCallback(
    (title: string, description = 'Custom VELORA playlist', initialTrackIds: string[] = []): Playlist => {
      const firstTrack = initialTrackIds[0] ? getTrackById(initialTrackIds[0]) : undefined;
      const created: Playlist = {
        id: `pl-user-${Date.now()}`,
        title: title.trim() || 'Untitled Playlist',
        description,
        creatorName: 'Alexander',
        artworkUrl: firstTrack?.artworkUrl ?? '/artwork/grand-piano.jpg',
        category: 'User',
        trackIds: initialTrackIds,
      };
      setPlaylists((prev) => [created, ...prev]);
      notify(`Playlist "${created.title}" created`, 'success');
      return created;
    },
    [getTrackById, notify]
  );

  const saveQueueAsPlaylist = useCallback(
    (title: string): Playlist | null => {
      const combined = [
        ...(currentTrackId ? [currentTrackId] : []),
        ...upNextIds,
      ];
      if (combined.length === 0) return null;
      return createPlaylist(title || 'Queue Snapshot', 'Saved directly from playback queue', combined);
    },
    [createPlaylist, currentTrackId, upNextIds]
  );

  const renamePlaylist = useCallback(
    (playlistId: string, newTitle: string) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      setPlaylists((prev) => prev.map((pl) => (pl.id === playlistId ? { ...pl, title: trimmed } : pl)));
      notify('Playlist updated', 'success');
    },
    [notify]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      notify('Playlist deleted', 'info');
    },
    [notify]
  );

  const changePlaylistArtwork = useCallback(
    (playlistId: string, artworkUrl: string) => {
      setPlaylists((prev) => prev.map((pl) => (pl.id === playlistId ? { ...pl, artworkUrl } : pl)));
      notify('Playlist artwork updated', 'success');
    },
    [notify]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.trackIds.includes(trackId)) return pl;
          return { ...pl, trackIds: [...pl.trackIds, trackId] };
        })
      );
      notify('Added to playlist', 'success');
    },
    [notify]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== trackId) } : pl
        )
      );
      notify('Track removed from playlist', 'info');
    },
    [notify]
  );

  const reorderPlaylistTracks = useCallback((playlistId: string, fromIndex: number, toIndex: number) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        if (fromIndex < 0 || toIndex < 0 || fromIndex >= pl.trackIds.length || toIndex >= pl.trackIds.length) {
          return pl;
        }
        const copy = [...pl.trackIds];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        return { ...pl, trackIds: copy };
      })
    );
  }, []);

  const sortPlaylistTracks = useCallback(
    (playlistId: string, by: 'title' | 'artist' | 'duration') => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const sorted = [...pl.trackIds].sort((aId, bId) => {
            const a = getTrackById(aId);
            const b = getTrackById(bId);
            if (!a || !b) return 0;
            if (by === 'title') return a.title.localeCompare(b.title);
            if (by === 'artist') return a.artistName.localeCompare(b.artistName);
            return a.durationSec - b.durationSec;
          });
          return { ...pl, trackIds: sorted };
        })
      );
      notify(`Playlist sorted by ${by}`, 'info');
    },
    [getTrackById, notify]
  );

  /* Equalizer actions */
  const setEqEnabled = useCallback((enabled: boolean) => {
    setEqState((prev) => ({ ...prev, enabled }));
  }, []);

  const setEqBandGain = useCallback((index: number, gainDb: number) => {
    const clamped = Math.max(-12, Math.min(12, Number(gainDb.toFixed(1))));
    setEqState((prev) => {
      const nextGains = [...prev.gains];
      nextGains[index] = clamped;
      return { ...prev, activePresetId: 'custom', gains: nextGains };
    });
  }, []);

  const applyEqPreset = useCallback(
    (presetId: string) => {
      const allPresets = [...EQUALIZER_PRESETS, ...eqState.customPresets];
      const found = allPresets.find((p) => p.id === presetId);
      if (!found) return;
      setEqState((prev) => ({
        ...prev,
        enabled: true,
        activePresetId: found.id,
        gains: [...found.gains],
      }));
      notify(`Equalizer preset: ${found.name}`, 'info');
    },
    [eqState.customPresets, notify]
  );

  const resetEq = useCallback(() => {
    setEqState((prev) => ({
      ...prev,
      activePresetId: 'flat',
      gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    }));
    notify('Equalizer reset to Flat', 'info');
  }, [notify]);

  const saveCustomEqPreset = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const preset: EqualizerPreset = {
        id: `eq-custom-${Date.now()}`,
        name: trimmed,
        gains: [...eqState.gains],
        isCustom: true,
      };
      setEqState((prev) => ({
        ...prev,
        activePresetId: preset.id,
        customPresets: [preset, ...prev.customPresets],
      }));
      notify(`Saved EQ preset "${trimmed}"`, 'success');
    },
    [eqState.gains, notify]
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

  /* Honest demo download queue (no fake instant completed catalogue files) */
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
    setHistory([]);
    notify('Listening history cleared', 'info');
  }, [notify]);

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
        deletePlaylist,
        changePlaylistArtwork,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        reorderPlaylistTracks,
        sortPlaylistTracks,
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
