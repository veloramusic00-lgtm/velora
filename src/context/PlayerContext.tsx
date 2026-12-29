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
import { QueueManager } from '../audio/queue/QueueManager';
import { sanitizeQueueForPersistence } from '../audio/queue/QueuePersistence';
import { buildAudioDiagnosticSnapshot } from '../audio/analysis/AudioDiagnostics';
import {
  detectAvailableBackends,
  resolveBackendSelection,
} from '../audio/backends/AudioBackend';
import { DEFAULT_PARAMETRIC_BANDS } from '../audio/equalizer/ParametricEqProcessor';
import {
  clearAbLoop,
  setAbPointA,
  setAbPointB,
} from '../audio/playback/PlaybackEnhancements';
import type {
  AbRepeatLoop,
  AudioBackendId,
  AudioBackendInfo,
  AudioDiagnosticSnapshot,
  ClippingTelemetry,
  DspRuntimeConfig,
  ParametricBand,
  VisualizationConfig,
} from '../audio/types/dsp.types';
import { DEFAULT_VISUALIZATION_CONFIG } from '../audio/visualization/AudioSpectrumAnalyzer';
import { waveformAnalyzer } from '../audio/visualization/WaveformAnalyzer';
import type {
  AudioCapabilitiesSnapshot,
  AudioOutputDeviceInfo,
  AudioPlaybackError,
  PlaybackStatus,
  VerifiedTrackAudioProperties,
} from '../audio/types/audio.types';
import { INITIAL_PLAYLISTS, TRACKS } from '../data/catalog';
import { EQUALIZER_PRESETS } from '../data/devices';
import { logBackendError } from '../lib/supabase';
import type { IdentificationOutcome } from '../music/identification/TrackIdentifier';
import {
  defaultDownloadManager,
  type DownloadManagerSnapshot,
} from '../music/downloads/DownloadManager';
import type { DownloadTaskRecord } from '../music/downloads/Download.types';
import {
  localImporterService,
  type ImportedLocalAudioItem,
} from '../music/importer/LocalImporterService';
import type { OfflineStoredAssetRecord } from '../music/offline/OfflineDatabase';
import { offlineManager } from '../music/offline/OfflineManager';
import type { QualityVersionOption } from '../music/quality/Quality.types';
import { audioQualityAnalyzer } from '../music/quality/AudioQualityAnalyzer';
import { mapSettingsQualityPreference } from '../music/quality/qualitySelection';
import { fallbackOrchestrator } from '../music/sources/fallbackOrchestrator';
import { userFriendlyPlaybackError } from '../audio/playback/playbackStateMachine';
import { defaultAcquisitionManager } from '../music/sources/services/AcquisitionManager';
import {
  audioSourceResolver,
  type ResolvedSourceOutcome,
} from '../music/sources/services/AudioSourceResolver';
import type { AudioSourceCandidate } from '../music/sources/types/source.types';
import {
  createSignedAudioUrl,
  deletePrivateUserAudioAsset,
  fetchPrivateUserAudioTracks,
  fetchUserStorageStats,
  uploadPrivateUserAudioAsset,
  validateUserAudioUpload,
} from '../repositories/audioAssets.repository';
import {
  syncDownloadHistoryToCloud,
  syncDownloadTaskToCloud,
  syncQualityReportToCloud,
  syncStorageUsageSnapshot,
} from '../repositories/acquisition.repository';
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
import { openMusicDiscoveryService } from '../music/discovery/OpenMusicDiscoveryService';
import {
  ensureOpenTrackInSupabase,
  recordUserLibraryAssociation,
} from '../repositories/musicCatalogue.repository';
import {
  clearMediaSession,
  registerMediaSessionHandlers,
  syncMediaSessionMetadata,
  syncMediaSessionPlaybackState,
} from '../platform';
import {
  isNativeAndroidPlaybackAvailable,
  nativeLoadTrack,
  nativeAppendQueue,
  nativePlay,
  nativePause,
  nativeStop,
  nativeSeek,
  nativeSetPlaybackRate,
  nativeSetVolume,
  nativeNext,
  nativeGetState,
  nativeGetAudioDiagnostics,
  nativeSetPuristMode,
  nativeSetShuffle,
  nativeSetRepeat,
  addNativePlaybackListener,
} from '../platform/nativePlaybackBridge';
import {
  nativeChooseLocalFiles,
  nativeChooseLocalFolder,
  nativeForgetLocalTrack,
  nativeGetLocalLibrary,
} from '../platform/nativeLocalLibraryBridge';
import {
  isNativeAndroidDownloadsAvailable,
  nativeEnqueueDownload,
  nativeGetDownloadTasks,
  addNativeDownloadListener,
} from '../platform/nativeDownloadBridge';
import { reconcileNativeQueue } from '../platform/nativeQueueRecovery';
import type { NativeAudioDiagnostics } from '../platform/platform.types';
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
import { readStorage, writeStorage } from '../utils/format';
import { useAppState } from './AppStateContext';
import { useAuthContext } from './AuthContext';

interface PlayerContextValue {
  allTracks: Track[];
  discoveredTracks: Track[];
  isLoadingDiscovery: boolean;
  discoveryError: string | null;
  refreshDiscoveryFeed: () => Promise<void>;
  getTrackById: (id: string) => Track | undefined;
  currentTrack: Track | null;
  inspectedTrack: Track | null;
  hasActiveSession: boolean;
  playbackStatus: PlaybackStatus;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  isBuffering: boolean;
  isSeekable: boolean;
  positionSec: number;
  durationSec: number;
  bufferedEndSec: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackError: AudioPlaybackError | null;
  audioCapabilities: AudioCapabilitiesSnapshot | null;
  nativeAudioDiagnostics: NativeAudioDiagnostics | null;
  verifiedAudioProperties: VerifiedTrackAudioProperties | null;
  browserOutputDevices: AudioOutputDeviceInfo[];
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
  androidLibraryError: string | null;
  privateAudioTracks: Track[];
  localImportDetails: Record<string, ImportedLocalAudioItem>;
  downloads: DownloadItem[];
  downloadSnapshot: DownloadManagerSnapshot;
  supabaseStorageStats: { totalBytes: number; assetCount: number };
  audioEnergy: number;

  /* Global overlays */
  isNowPlayingOpen: boolean;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  isLyricsOpen: boolean;
  setLyricsOpen: (open: boolean) => void;
  openLyricsForTrack: (trackId?: string) => void;
  isAudioInfoOpen: boolean;
  setAudioInfoOpen: (open: boolean) => void;
  openAudioInfoForTrack: (trackId?: string) => void;

  /* Transport actions */
  playTrack: (trackId: string, queueTrackIds?: string[]) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  skipBy: (deltaSeconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  setPlaybackRate: (rate: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  clearPlaybackError: () => void;
  refreshAudioCapabilities: () => Promise<void>;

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
  renameCustomEqPreset: (presetId: string, newName: string) => void;
  deleteCustomEqPreset: (presetId: string) => void;
  comparePresetId: string | null;
  setComparePresetId: (id: string | null) => void;
  dspConfig: DspRuntimeConfig;
  updateDspConfig: (patch: Partial<DspRuntimeConfig>) => void;
  updateParametricBand: (bandId: string, patch: Partial<ParametricBand>) => void;
  visualizationConfig: VisualizationConfig;
  updateVisualizationConfig: (patch: Partial<VisualizationConfig>) => void;
  abLoop: AbRepeatLoop;
  setAbPointAAtCurrent: () => void;
  setAbPointBAtCurrent: () => void;
  clearAbLoopPoints: () => void;
  backendId: AudioBackendId;
  activeBackendInfo: AudioBackendInfo;
  availableBackends: AudioBackendInfo[];
  selectAudioBackend: (id: AudioBackendId) => void;
  clippingTelemetry: ClippingTelemetry;
  resetClipCounter: () => void;
  getDiagnosticSnapshot: () => AudioDiagnosticSnapshot;
  selectOutputDevice: (deviceId: string) => void;

  /* Local files, External Open Audio, Cloud Storage, Downloads & Offline Library */
  importLocalFiles: (files: FileList | File[]) => Promise<number>;
  importAndroidLocalFiles: () => Promise<number>;
  importAndroidLocalFolder: () => Promise<number>;
  rescanAndroidLocalLibrary: () => Promise<number>;
  removeLocalTrack: (trackId: string) => void;
  applyVerifiedMetadataToLocalTrack: (trackId: string, outcome: IdentificationOutcome) => void;
  refreshPrivateAudioTracks: () => Promise<void>;
  uploadLocalTrackToCloud: (
    trackId: string,
    options?: { notifyOnSuccess?: boolean }
  ) => Promise<boolean>;
  uploadPersonalAudioFiles: (
    files: File[],
    onProgress?: (fileName: string, pct: number, state: 'uploading' | 'success' | 'error', message?: string) => void
  ) => Promise<number>;
  deletePrivateAudioTrack: (trackId: string) => Promise<boolean>;
  externalOpenTracks: Track[];
  registerExternalTrack: (candidate: AudioSourceCandidate) => Track;
  playCandidate: (candidate: AudioSourceCandidate, queueCandidates?: AudioSourceCandidate[]) => void;
  offlineAssets: OfflineStoredAssetRecord[];
  offlineStorageUsage: { usageBytes: number | null; quotaBytes: number | null; storedBytes: number };
  refreshOfflineLibrary: () => Promise<void>;
  refreshStorageStats: () => Promise<void>;
  enqueueProviderDownload: (
    candidate: AudioSourceCandidate,
    version?: QualityVersionOption
  ) => Promise<DownloadTaskRecord | null>;
  pauseDownloadTask: (taskId: string) => Promise<void>;
  resumeDownloadTask: (taskId: string) => Promise<void>;
  cancelDownloadTask: (taskId: string) => Promise<void>;
  retryDownloadTask: (taskId: string) => Promise<void>;
  clearCompletedDownloads: () => Promise<void>;
  clearTempDownloadCache: () => Promise<void>;
  clearDownloadHistory: () => Promise<void>;
  setDownloadConcurrency: (limit: number) => void;
  downloadTrackOffline: (track: Track) => Promise<boolean>;
  removeOfflineTrack: (trackId: string) => Promise<void>;
  clearListeningHistory: () => void;
  loadMoreHistory: () => Promise<void>;
}

const LEGACY_DEMO_TRACK_IDS = new Set([
  'trk-midnight-confessions',
  'trk-neon-horizon',
  'trk-fock-anthem',
  'trk-starlit-reverie',
  'trk-velvet-brass',
  'trk-blue-bourbon',
  'trk-raat-ki-galiyan',
  'trk-khamosh-sitare',
  'trk-saanjh-savera',
  'trk-raga-yaman',
  'trk-darbar-dawn',
  'trk-nocturne-crimson',
  'trk-modular-pulse',
  'trk-subharmonic-drift',
  'trk-crimson-oscillator',
  'trk-cedar-strings',
  'trk-amber-letters',
  'trk-quiet-harbour',
  'trk-glass-cathedral',
  'trk-distant-monsoon',
]);

const LEGACY_DEMO_PLAYLIST_IDS = new Set([
  'pl-fock-fest-2025',
  'pl-midnight-confessions',
  'pl-starlit-reverie',
  'pl-hindi-night-room',
  'pl-audiophile-reference',
  'pl-private-vinyl',
]);

const DEFAULT_EQ: EqualizerState = {
  enabled: false,
  activePresetId: 'flat',
  gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  customPresets: [],
};

const DEFAULT_DSP_CONFIG: DspRuntimeConfig = {
  dspEnabled: false,
  puristMode: false,
  preampDb: 0,
  limiterEnabled: true,
  parametricEnabled: false,
  parametricBands: DEFAULT_PARAMETRIC_BANDS,
  replayGain: {
    mode: 'off',
    strength: 1,
    preventClipping: true,
    fallbackGainDb: 0,
  },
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
    remotePlaybackSnapshot,
    persistCloudPreferences,
    persistCloudPlaybackState,
    pushActivityNotice,
  } = useAppState();

  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [androidLibraryReady, setAndroidLibraryReady] = useState(false);
  const [androidLibraryError, setAndroidLibraryError] = useState<string | null>(null);
  const [privateAudioTracks, setPrivateAudioTracks] = useState<Track[]>([]);
  const [discoveredTracks, setDiscoveredTracks] = useState<Track[]>([]);
  const [isLoadingDiscovery, setIsLoadingDiscovery] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(() => {
    const stored = readStorage<string | null>('velora_current_track_v1', null);
    if (!stored || stored.startsWith('local-') || LEGACY_DEMO_TRACK_IDS.has(stored)) {
      return null;
    }
    return stored;
  });
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isSeekable, setIsSeekable] = useState(false);
  const [positionSec, setPositionSec] = useState<number>(() =>
    readStorage<number>('velora_position_v1', 0)
  );
  const [bufferedEndSec, setBufferedEndSec] = useState(0);
  const [volume, setVolumeState] = useState<number>(() => readStorage<number>('velora_volume_v1', 0.78));
  const [muted, setMuted] = useState(() => readStorage<boolean>('velora_muted_v1', false));
  const [playbackRate, setPlaybackRateState] = useState<number>(() =>
    readStorage<number>('velora_playback_rate_v1', 1)
  );
  const [shuffle, setShuffle] = useState(() => readStorage<boolean>('velora_shuffle_v1', false));
  const [repeat, setRepeat] = useState<RepeatMode>(() =>
    readStorage<RepeatMode>('velora_repeat_v1', 'off')
  );
  const [playbackError, setPlaybackError] = useState<AudioPlaybackError | null>(null);
  const [audioCapabilities, setAudioCapabilities] = useState<AudioCapabilitiesSnapshot | null>(null);
  const [nativeAudioDiagnostics, setNativeAudioDiagnostics] =
    useState<NativeAudioDiagnostics | null>(null);
  const [verifiedAudioProperties, setVerifiedAudioProperties] =
    useState<VerifiedTrackAudioProperties | null>(null);
  const [upNextIds, setUpNextIds] = useState<string[]>(() =>
    readStorage<string[]>('velora_queue_v1', []).filter(
      (id) => !id.startsWith('local-') && !LEGACY_DEMO_TRACK_IDS.has(id)
    )
  );
  const [history, setHistory] = useState<ListeningHistoryEntry[]>(() =>
    readStorage<ListeningHistoryEntry[]>('velora_history_v1', []).filter(
      (h) => !LEGACY_DEMO_TRACK_IDS.has(h.trackId) && !['hist-1', 'hist-2', 'hist-3'].includes(h.id)
    )
  );
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [likedTrackIds, setLikedTrackIds] = useState<string[]>(() =>
    readStorage<string[]>('velora_liked_v1', []).filter((id) => !LEGACY_DEMO_TRACK_IDS.has(id))
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readStorage<Playlist[]>('velora_playlists_v1', INITIAL_PLAYLISTS).filter(
      (p) => !LEGACY_DEMO_PLAYLIST_IDS.has(p.id)
    )
  );
  const [eqState, setEqState] = useState<EqualizerState>(() =>
    readStorage<EqualizerState>('velora_eq_v1', DEFAULT_EQ)
  );
  const [activeOutputDeviceId, setActiveOutputDeviceId] = useState<string>(() =>
    readStorage<string>('velora_output_device_v1', 'default')
  );
  const [downloads, setDownloads] = useState<DownloadItem[]>(() =>
    readStorage<DownloadItem[]>('velora_downloads_v1', [])
  );
  const [audioEnergy, setAudioEnergy] = useState(0);
  const [dspConfig, setDspConfig] = useState<DspRuntimeConfig>(() => {
    const stored = readStorage<Partial<DspRuntimeConfig>>('velora_dsp_v1', {});
    return {
      ...DEFAULT_DSP_CONFIG,
      ...stored,
      puristMode: Boolean(stored.puristMode ?? settings.audioQuality.puristMode),
      replayGain: { ...DEFAULT_DSP_CONFIG.replayGain, ...stored.replayGain },
    };
  });
  const [visualizationConfig, setVisualizationConfig] = useState<VisualizationConfig>(() =>
    readStorage<VisualizationConfig>('velora_viz_v1', DEFAULT_VISUALIZATION_CONFIG)
  );
  const [abLoop, setAbLoopState] = useState<AbRepeatLoop>(() => clearAbLoop());
  const [backendId, setBackendId] = useState<AudioBackendId>(() =>
    readStorage<AudioBackendId>('velora_backend_v1', 'browser-webaudio')
  );
  const [comparePresetId, setComparePresetId] = useState<string | null>(null);
  const [clippingTelemetry, setClippingTelemetry] = useState<ClippingTelemetry>({
    isClipping: false,
    peakLinear: 0,
    peakDbfs: -120,
    clipCount: 0,
    limiterEnabled: true,
  });

  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [isLyricsOpen, setLyricsOpen] = useState(false);
  const [isAudioInfoOpen, setAudioInfoOpen] = useState(false);
  const [inspectedTrackId, setInspectedTrackId] = useState<string | null>(null);

  const queueManagerRef = useRef<QueueManager | null>(null);
  const nativeRecoveryStartedRef = useRef(false);
  const autoSyncQueueRunningRef = useRef(false);
  if (!queueManagerRef.current) {
    queueManagerRef.current = new QueueManager({
      queue: { currentTrackId, upNextIds, historyIds: [] },
      shuffle,
      repeat,
    });
  }

  const syncedUidRef = useRef<string | null>(null);
  const suppressGuestPersistRef = useRef(false);
  const hydratingCloudRef = useRef(false);
  const lastHistoryWriteRef = useRef<{ trackId: string; ts: number }>({ trackId: '', ts: 0 });
  const listenAccumRef = useRef<{ trackId: string; lastSampleMs: number; listenedSec: number; thresholdRecorded: boolean }>({
    trackId: '',
    lastSampleMs: 0,
    listenedSec: 0,
    thresholdRecorded: false,
  });
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const likedRef = useRef(likedTrackIds);
  likedRef.current = likedTrackIds;
  const historyRef = useRef(history);
  historyRef.current = history;
  const eqStateRef = useRef(eqState);
  eqStateRef.current = eqState;

  const [externalOpenTracks, setExternalOpenTracks] = useState<Track[]>([]);
  const registeredExternalTracksRef = useRef<Map<string, Track>>(new Map());
  const privateAudioLoadRef = useRef(0);
  const privateAudioOwnerRef = useRef<string | null>(null);
  const [localImportDetails, setLocalImportDetails] = useState<Record<string, ImportedLocalAudioItem>>({});
  const [downloadSnapshot, setDownloadSnapshot] = useState<DownloadManagerSnapshot>(() =>
    defaultDownloadManager.getSnapshot()
  );
  const [supabaseStorageStats, setSupabaseStorageStats] = useState<{
    totalBytes: number;
    assetCount: number;
  }>({ totalBytes: 0, assetCount: 0 });
  const [offlineAssets, setOfflineAssets] = useState<OfflineStoredAssetRecord[]>([]);
  const [offlineStorageUsage, setOfflineStorageUsage] = useState<{
    usageBytes: number | null;
    quotaBytes: number | null;
    storedBytes: number;
  }>({ usageBytes: null, quotaBytes: null, storedBytes: 0 });

  const catalogTracks = useMemo(
    () => (catalogBundle && catalogBundle.tracks.length > 0 ? catalogBundle.tracks : TRACKS),
    [catalogBundle]
  );

  const allTracks = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of [
      ...catalogTracks,
      ...localTracks,
      ...privateAudioTracks,
      ...externalOpenTracks,
      ...discoveredTracks,
    ]) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return Array.from(map.values());
  }, [catalogTracks, localTracks, privateAudioTracks, externalOpenTracks, discoveredTracks]);

  const refreshPrivateAudioTracks = useCallback(async () => {
    const requestId = ++privateAudioLoadRef.current;
    if (!isAuthenticated || !user?.id) {
      privateAudioOwnerRef.current = null;
      setPrivateAudioTracks([]);
      return;
    }
    if (privateAudioOwnerRef.current !== user.id) {
      privateAudioOwnerRef.current = user.id;
      setPrivateAudioTracks([]);
    }

    try {
      const tracks = await fetchPrivateUserAudioTracks(user.id);
      if (privateAudioLoadRef.current === requestId) setPrivateAudioTracks(tracks);
    } catch (err) {
      if (privateAudioLoadRef.current === requestId) {
        notify(err instanceof Error ? err.message : 'Unable to load private cloud audio.', 'warning');
      }
    }
  }, [isAuthenticated, user?.id, notify]);

  useEffect(() => {
    void refreshPrivateAudioTracks();
  }, [refreshPrivateAudioTracks]);

  const extraTrackUuidRef = useRef<Map<string, string>>(new Map());
  const trackUuidBySlug = useMemo(() => {
    const map = new Map<string, string>();
    if (catalogBundle) {
      catalogBundle.trackUuidBySlug.forEach((uuid, slug) => map.set(slug, uuid));
    }
    extraTrackUuidRef.current.forEach((uuid, slug) => {
      if (!map.has(slug)) map.set(slug, uuid);
    });
    return map;
  }, [catalogBundle]);

  const resolveOrEnsureTrackUuid = useCallback(
    async (trackId: string): Promise<string | null> => {
      const cached =
        trackUuidBySlug.get(trackId) ?? extraTrackUuidRef.current.get(trackId) ?? null;
      if (cached) return cached;
      if (!isAuthenticated || !user?.id) return null;
      const trk = allTracks.find((t) => t.id === trackId || t.dbId === trackId);
      if (!trk) return null;
      if (trk.dbId) {
        extraTrackUuidRef.current.set(trk.id, trk.dbId);
        return trk.dbId;
      }
      if (trk.audioMetadata?.isDemonstration) return null;
      const uuid = await ensureOpenTrackInSupabase(trk);
      if (uuid) {
        extraTrackUuidRef.current.set(trk.id, uuid);
      }
      return uuid;
    },
    [allTracks, isAuthenticated, trackUuidBySlug, user?.id]
  );

  const getTrackById = useCallback(
    (id: string) =>
      allTracks.find((t) => t.id === id || t.dbId === id) ??
      registeredExternalTracksRef.current.get(id),
    [allTracks]
  );

  const currentTrack = useMemo(
    () => (currentTrackId ? getTrackById(currentTrackId) ?? null : null),
    [currentTrackId, getTrackById]
  );
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const sourceFailoverRef = useRef<
    (trackId: string, error: AudioPlaybackError) => void
  >(() => {});
  const attemptedAudioUrlsRef = useRef(new Map<string, Set<string>>());
  const sourceFailoverInProgressRef = useRef(new Set<string>());
  const sourceFailoverExhaustedRef = useRef(new Set<string>());

  const inspectedTrack = useMemo(
    () => (inspectedTrackId ? getTrackById(inspectedTrackId) ?? currentTrack : currentTrack),
    [inspectedTrackId, getTrackById, currentTrack]
  );

  const refreshDiscoveryFeed = useCallback(async () => {
    setIsLoadingDiscovery(true);
    try {
      const outcome = await openMusicDiscoveryService.fetchTrendingOpenTracks({
        limit: 12,
        offlineMode: settings.general.demoOfflineMode,
      });
      setDiscoveredTracks(outcome.tracks);
      setDiscoveryError(outcome.error);
    } catch (err) {
      setDiscoveryError(err instanceof Error ? err.message : 'Unable to load discovery tracks.');
    } finally {
      setIsLoadingDiscovery(false);
    }
  }, [settings.general.demoOfflineMode]);

  useEffect(() => {
    void refreshDiscoveryFeed();
  }, [refreshDiscoveryFeed]);

  useEffect(
    () =>
      openMusicDiscoveryService.startBrowserScheduler({
        intervalMs: 30 * 60_000,
        refresh: refreshDiscoveryFeed,
      }),
    [refreshDiscoveryFeed]
  );

  const durationSec = currentTrack?.durationSec ?? 0;

  const browserOutputDevices = useMemo(
    () => audioCapabilities?.outputDevices ?? [],
    [audioCapabilities]
  );

  const outputDevices = useMemo<OutputDevice[]>(() => {
    const supportedFormats =
      audioCapabilities?.codecs
        .filter((c) => c.nativeSupport !== 'unsupported')
        .map((c) => c.format) ?? ['FLAC', 'WAV', 'MP3', 'AAC'];
    const mixRate = audioCapabilities?.audioContextSampleRateHz
      ? `${(audioCapabilities.audioContextSampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz (Browser Mix)`
      : 'Browser Managed';
    const rawList = audioCapabilities?.outputDevices ?? [];
    if (rawList.length === 0) {
      return [
        {
          id: 'default',
          name: 'System Default Audio Output',
          kind: 'speakers',
          connectionType: 'Browser Web Audio Output',
          connectionStatus: 'Connected',
          outputFormat: 'Stereo PCM (Web Audio Mix)',
          sampleRate: mixRate,
          bitDepth: '32-bit float (Browser Mix)',
          supportedRates: [mixRate],
          supportedBitDepths: ['32-bit float (Resampled by OS)'],
          supportedFormats,
          isDemonstration: true,
        },
      ];
    }

    return rawList.map((dev) => {
      const lower = dev.label.toLowerCase();
      const kind: OutputDevice['kind'] =
        lower.includes('bluetooth') || lower.includes('airpods') || lower.includes('buds')
          ? 'bluetooth'
          : lower.includes('usb') || lower.includes('dac')
            ? 'usb-dac'
            : lower.includes('headphone') || lower.includes('headset')
              ? 'wired'
              : 'speakers';

      return {
        id: dev.deviceId,
        name: dev.label,
        kind,
        connectionType: audioCapabilities?.setSinkIdSupported
          ? 'Browser MediaDevice (setSinkId Ready)'
          : 'OS Default Audio Route',
        connectionStatus: dev.isCurrent ? 'Connected' : 'Disconnected',
        outputFormat: 'Stereo PCM (Browser Resampled)',
        sampleRate: mixRate,
        bitDepth: '32-bit float (Web Audio Mix)',
        supportedRates: [mixRate],
        supportedBitDepths: ['OS Mixer / 32-bit float'],
        supportedFormats,
        isDemonstration: !dev.isRealBrowserDevice,
      };
    });
  }, [audioCapabilities]);

  const activeOutputDevice = useMemo(
    () => outputDevices.find((d) => d.id === activeOutputDeviceId) ?? outputDevices[0],
    [outputDevices, activeOutputDeviceId]
  );

  // Hydrate or purge account-specific playlists, likes, and history BEFORE guest localStorage effects run
  useEffect(() => {
    const uid = user?.id ?? null;

    if (!uid || !isAuthenticated) {
      if (syncedUidRef.current !== null) {
        syncedUidRef.current = null;
        suppressGuestPersistRef.current = true;
        extraTrackUuidRef.current.clear();
        audioEngine.stop();
        setCurrentTrackId(() => {
          const stored = readStorage<string | null>('velora_current_track_v1', null);
          return stored && !stored.startsWith('local-') && !LEGACY_DEMO_TRACK_IDS.has(stored) ? stored : null;
        });
        setHasActiveSession(false);
        setPositionSec(readStorage<number>('velora_position_v1', 0));
        setUpNextIds(
          readStorage<string[]>('velora_queue_v1', []).filter(
            (id) => !id.startsWith('local-') && !LEGACY_DEMO_TRACK_IDS.has(id)
          )
        );
        setDownloads([]);
        setEqState(readStorage<EqualizerState>('velora_eq_v1', DEFAULT_EQ));
        setHistory(
          readStorage<ListeningHistoryEntry[]>('velora_history_v1', []).filter(
            (h) => !LEGACY_DEMO_TRACK_IDS.has(h.trackId) && !['hist-1', 'hist-2', 'hist-3'].includes(h.id)
          )
        );
        setLikedTrackIds(
          readStorage<string[]>('velora_liked_v1', []).filter((id) => !LEGACY_DEMO_TRACK_IDS.has(id))
        );
        setPlaylists(
          readStorage<Playlist[]>('velora_playlists_v1', INITIAL_PLAYLISTS).filter(
            (p) => !LEGACY_DEMO_PLAYLIST_IDS.has(p.id)
          )
        );
        setHistoryHasMore(false);
      }
      return;
    }

    if (!catalogBundle) return;
    if (syncedUidRef.current === uid) return;
    syncedUidRef.current = uid;
    hydratingCloudRef.current = true;

    let cancelled = false;
    setIsLoadingLibrary(true);
    setPlaylists(catalogBundle.systemPlaylists);
    setLikedTrackIds([]);
    setHistory([]);
    setHistoryHasMore(false);

    const hydrateAccountData = async () => {
      try {
        const existingPlaylists = await fetchPlaylistsForUser(uid, catalogBundle.trackSlugByUuid);
        const existingSourceIds = new Set(
          existingPlaylists
            .map((p) => p.sourceLocalId)
            .filter((s): s is string => Boolean(s))
        );
        const migrationBefore = getMigrationRecord(uid);

        if (!migrationBefore || migrationBefore.status !== 'completed') {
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
        if (!cancelled) {
          setIsLoadingLibrary(false);
          window.setTimeout(() => {
            hydratingCloudRef.current = false;
          }, 0);
        }
      }
    };

    void hydrateAccountData();

    return () => {
      cancelled = true;
      hydratingCloudRef.current = false;
    };
  }, [user?.id, user?.email, isAuthenticated, catalogBundle, notify]);

  // Persist local playback & guest-only library caches ONLY when running cleanly in guest mode
  useEffect(() => {
    if (isAuthenticated || syncedUidRef.current !== null || suppressGuestPersistRef.current) return;
    const persisted = sanitizeQueueForPersistence(
      { currentTrackId, upNextIds, historyIds: [] },
      { shuffle, repeat, positionSec, volume, muted, playbackRate }
    );
    writeStorage('velora_current_track_v1', persisted.currentTrackId);
    writeStorage('velora_position_v1', Math.floor(persisted.positionSec));
    writeStorage('velora_volume_v1', persisted.volume);
    writeStorage('velora_muted_v1', persisted.muted);
    writeStorage('velora_shuffle_v1', persisted.shuffle);
    writeStorage('velora_repeat_v1', persisted.repeat);
    writeStorage('velora_playback_rate_v1', persisted.playbackRate);
    writeStorage('velora_queue_v1', persisted.upNextIds);
  }, [isAuthenticated, currentTrackId, upNextIds, shuffle, repeat, positionSec, volume, muted, playbackRate]);

  useEffect(() => {
    if (!isAuthenticated && syncedUidRef.current === null && !suppressGuestPersistRef.current) {
      writeStorage('velora_output_device_v1', activeOutputDeviceId);
    }
  }, [activeOutputDeviceId, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated && syncedUidRef.current === null && !suppressGuestPersistRef.current) {
      writeStorage('velora_downloads_v1', downloads);
    }
  }, [downloads, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated && syncedUidRef.current === null && !suppressGuestPersistRef.current) {
      writeStorage('velora_history_v1', history);
    }
  }, [history, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated && syncedUidRef.current === null && !suppressGuestPersistRef.current) {
      writeStorage('velora_liked_v1', likedTrackIds);
    }
  }, [likedTrackIds, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated && syncedUidRef.current === null && !suppressGuestPersistRef.current) {
      writeStorage('velora_playlists_v1', playlists);
    }
  }, [playlists, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated && syncedUidRef.current === null && !suppressGuestPersistRef.current) {
      writeStorage('velora_eq_v1', eqState);
    }
  }, [eqState, isAuthenticated]);

  useEffect(() => {
    suppressGuestPersistRef.current = false;
  });

  // Apply remote cloud EQ & sanitized playback snapshot when hydrated for an authenticated user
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

  useEffect(() => {
    if (!isAuthenticated || !remotePlaybackSnapshot) return;
    if (typeof remotePlaybackSnapshot.volume === 'number') {
      setVolumeState(remotePlaybackSnapshot.volume);
    }
    if (typeof remotePlaybackSnapshot.muted === 'boolean') {
      setMuted(remotePlaybackSnapshot.muted);
    }
    if (typeof remotePlaybackSnapshot.shuffle === 'boolean') {
      setShuffle(remotePlaybackSnapshot.shuffle);
      queueManagerRef.current?.setShuffle(remotePlaybackSnapshot.shuffle);
      if (isNativeAndroidPlaybackAvailable()) {
        void nativeSetShuffle(remotePlaybackSnapshot.shuffle);
      }
    }
    if (remotePlaybackSnapshot.repeat) {
      setRepeat(remotePlaybackSnapshot.repeat);
      queueManagerRef.current?.setRepeat(remotePlaybackSnapshot.repeat);
      if (isNativeAndroidPlaybackAvailable()) {
        void nativeSetRepeat(remotePlaybackSnapshot.repeat);
      }
    }
    if (typeof remotePlaybackSnapshot.playbackRate === 'number') {
      setPlaybackRateState(remotePlaybackSnapshot.playbackRate);
      audioEngine.setPlaybackRate(remotePlaybackSnapshot.playbackRate);
    }
    if (remotePlaybackSnapshot.activeOutputDeviceId) {
      setActiveOutputDeviceId(remotePlaybackSnapshot.activeOutputDeviceId);
    }
    if (
      remotePlaybackSnapshot.currentTrackId &&
      !isPlaying &&
      currentTrackRef.current?.sourceKind !== 'local-file'
    ) {
      setCurrentTrackId(remotePlaybackSnapshot.currentTrackId);
      if (typeof remotePlaybackSnapshot.positionSec === 'number') {
        setPositionSec(Math.max(0, remotePlaybackSnapshot.positionSec));
      }
    }
    if (Array.isArray(remotePlaybackSnapshot.upNextIds) && remotePlaybackSnapshot.upNextIds.length > 0) {
      setUpNextIds(remotePlaybackSnapshot.upNextIds);
      queueManagerRef.current?.setState({
        queue: {
          currentTrackId: remotePlaybackSnapshot.currentTrackId ?? currentTrackId,
          upNextIds: remotePlaybackSnapshot.upNextIds,
          historyIds: [],
        },
        shuffle: remotePlaybackSnapshot.shuffle ?? shuffle,
        repeat: remotePlaybackSnapshot.repeat ?? repeat,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, remotePlaybackSnapshot]);

  const refreshAudioCapabilities = useCallback(async () => {
    const snapshot = await audioEngine.getCapabilities();
    setAudioCapabilities(snapshot);
  }, []);

  useEffect(() => {
    if (!isNativeAndroidDownloadsAvailable()) return;
    let disposed = false;
    let remover: (() => Promise<void>) | null = null;
    const sync = (tasks: Awaited<ReturnType<typeof nativeGetDownloadTasks>>) => {
      if (disposed) return;
      setDownloads((previous) => {
        const browserItems = previous.filter((item) => !item.id.startsWith('android-download-'));
        const nativeItems: DownloadItem[] = tasks.map((task) => ({
          id: task.id,
          trackId: task.trackId,
          status:
            task.state === 'queued'
              ? 'queued'
              : task.state === 'downloading'
                ? 'downloading'
                : task.state === 'paused'
                  ? 'paused'
                  : task.state === 'completed'
                    ? 'completed'
                    : 'failed',
          progressPct: task.progressPct,
          sizeLabel:
            task.totalBytes && task.totalBytes > 0
              ? `${Math.round(task.totalBytes / 1024 / 1024)} MB`
              : 'Android download',
          errorMessage: task.state === 'failed' ? 'The download could not be completed.' : undefined,
        }));
        return [...browserItems, ...nativeItems];
      });
    };
    void nativeGetDownloadTasks().then(sync);
    void addNativeDownloadListener((event) => sync(event.tasks)).then((handle) => {
      if (disposed) void handle.remove();
      else remover = handle.remove;
    });
    return () => {
      disposed = true;
      if (remover) void remover();
    };
  }, []);

  useEffect(() => {
    void refreshAudioCapabilities();
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices || typeof mediaDevices.addEventListener !== 'function') return;
    const handleDeviceChange = () => {
      void refreshAudioCapabilities();
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshAudioCapabilities]);

  // Synchronize Settings Playback Normalization toggle <-> DSP ReplayGain mode
  useEffect(() => {
    setDspConfig((prev) => {
      const wantMode = settings.playback.volumeNormalisation ? 'track' : 'off';
      if (prev.replayGain.mode === wantMode && prev.dspEnabled === (wantMode !== 'off' || prev.parametricEnabled || prev.preampDb !== 0)) {
        return prev;
      }
      if (wantMode === 'track' && prev.replayGain.mode === 'off') {
        return {
          ...prev,
          dspEnabled: true,
          replayGain: { ...prev.replayGain, mode: 'track' },
        };
      }
      if (wantMode === 'off' && prev.replayGain.mode !== 'off') {
        return {
          ...prev,
          replayGain: { ...prev.replayGain, mode: 'off' },
        };
      }
      return prev;
    });
  }, [settings.playback.volumeNormalisation]);

  useEffect(() => {
    setDspConfig((prev) =>
      prev.puristMode === settings.audioQuality.puristMode
        ? prev
        : { ...prev, puristMode: settings.audioQuality.puristMode }
    );
  }, [settings.audioQuality.puristMode]);

  // Configure transition behavior (crossfade / gapless)
  useEffect(() => {
    audioEngine.configureTransitions(
      dspConfig.puristMode ? 0 : settings.playback.crossfadeSec,
      settings.playback.gaplessPlayback
    );
  }, [dspConfig.puristMode, settings.playback.crossfadeSec, settings.playback.gaplessPlayback]);

  // Apply Phase 05 DSP config & persist locally
  useEffect(() => {
    audioEngine.applyDspConfig(dspConfig);
    writeStorage('velora_dsp_v1', dspConfig);
  }, [dspConfig]);

  useEffect(() => {
    writeStorage('velora_viz_v1', visualizationConfig);
  }, [visualizationConfig]);

  useEffect(() => {
    audioEngine.setBackendId(backendId);
    writeStorage('velora_backend_v1', backendId);
  }, [backendId]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setClippingTelemetry(audioEngine.getClippingTelemetry());
    }, 220);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  // Persist cloud playback snapshot lazily on meaningful transport/preference changes (never on initial hydration or every tick)
  const cloudSyncBootedRef = useRef(false);
  useEffect(() => {
    if (!isAuthenticated) {
      cloudSyncBootedRef.current = false;
      return;
    }
    if (hydratingCloudRef.current) return;
    if (!cloudSyncBootedRef.current) {
      cloudSyncBootedRef.current = true;
      return;
    }
    const persisted = sanitizeQueueForPersistence(
      { currentTrackId, upNextIds, historyIds: [] },
      { shuffle, repeat, positionSec, volume, muted, playbackRate }
    );
    persistCloudPlaybackState({
      ...persisted,
      activeOutputDeviceId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isAuthenticated,
    volume,
    muted,
    shuffle,
    repeat,
    playbackRate,
    currentTrackId,
    upNextIds,
    activeOutputDeviceId,
    isPlaying,
  ]);

  // Sync audio volume, muted, playback rate, and EQ
  useEffect(() => {
    if (isNativeAndroidPlaybackAvailable()) {
      void nativeSetVolume(muted ? 0 : volume);
      return;
    }
    audioEngine.setVolume(volume);
    audioEngine.setMuted(muted);
  }, [volume, muted]);

  useEffect(() => {
    if (isNativeAndroidPlaybackAvailable()) return;
    audioEngine.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  useEffect(() => {
    if (!isNativeAndroidPlaybackAvailable()) {
      audioEngine.applyEqualizer(eqState.enabled, eqState.gains, dspConfig.puristMode);
    }
  }, [eqState.enabled, eqState.gains, dspConfig.puristMode]);

  useEffect(() => {
    if (isNativeAndroidPlaybackAvailable()) void nativeSetPuristMode(dspConfig.puristMode);
  }, [dspConfig.puristMode]);

  const recordHistory = useCallback(
    (track: Track, completed = false, listenedSec?: number) => {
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

      const durationHeard =
        typeof listenedSec === 'number'
          ? Math.max(1, Math.round(listenedSec))
          : completed
            ? track.durationSec
            : 10;

      const entry: ListeningHistoryEntry = {
        id: `hist-${now}`,
        trackId: track.id,
        playedAtIso: new Date(now).toISOString(),
        durationListenedSec: durationHeard,
        completed,
      };
      setHistory((prev) => [entry, ...prev.slice(0, 99)]);

      if (isAuthenticated && user?.id) {
        void resolveOrEnsureTrackUuid(track.id)
          .then((trackUuid) => {
            if (!trackUuid) return null;
            return recordPlaybackHistoryEntry({
              userId: user.id,
              trackUuid,
              progressSeconds: entry.durationListenedSec,
              completed,
              deviceId: currentDeviceId,
              playedAtIso: entry.playedAtIso,
            });
          })
          .then((dbEntryId) => {
            if (!dbEntryId) return;
            setHistory((prev) =>
              prev.map((item) => (item.id === entry.id ? { ...item, id: dbEntryId } : item))
            );
          })
          .catch((err) => {
            logBackendError('history.record', err);
          });
      }
    },
    [settings.privacy.saveListeningHistory, isAuthenticated, user?.id, resolveOrEnsureTrackUuid, currentDeviceId]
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

  const nextTrackRef = useRef<() => void>(() => {});
  const previousTrackRef = useRef<() => void>(() => {});
  const recordHistoryRef = useRef(recordHistory);
  recordHistoryRef.current = recordHistory;

  // Subscribe to core AudioEngine state transitions
  useEffect(() => {
    const unsubscribe = audioEngine.subscribe((engineState) => {
      setPlaybackStatus(engineState.status);
      setIsPlaying(engineState.isPlaying);
      setIsLoadingAudio(engineState.isLoading);
      setIsBuffering(engineState.isBuffering);
      setIsSeekable(engineState.isSeekable);
      setBufferedEndSec(engineState.bufferedEndSec);
      setPlaybackError(engineState.error);
      setVerifiedAudioProperties(engineState.audioProperties);

      if (engineState.error && engineState.trackId) {
        sourceFailoverRef.current(engineState.trackId, engineState.error);
      }

      const activeTrack = currentTrackRef.current;
      if (engineState.trackId && activeTrack && engineState.trackId === activeTrack.id) {
        if (engineState.status !== 'idle') {
          setPositionSec(engineState.currentTimeSec);
        }

        // Accumulate genuine listening seconds for playback threshold history (>= 10s or >= 50%)
        if (engineState.isPlaying) {
          const now = Date.now();
          if (listenAccumRef.current.trackId !== activeTrack.id) {
            listenAccumRef.current = {
              trackId: activeTrack.id,
              lastSampleMs: now,
              listenedSec: 0,
              thresholdRecorded: false,
            };
          } else {
            const deltaSec = Math.min(2, Math.max(0, (now - listenAccumRef.current.lastSampleMs) / 1000));
            listenAccumRef.current.lastSampleMs = now;
            listenAccumRef.current.listenedSec += deltaSec;

            const threshold = Math.min(10, Math.max(4, activeTrack.durationSec * 0.5));
            if (
              !listenAccumRef.current.thresholdRecorded &&
              listenAccumRef.current.listenedSec >= threshold
            ) {
              listenAccumRef.current.thresholdRecorded = true;
              recordHistoryRef.current(
                activeTrack,
                false,
                listenAccumRef.current.listenedSec
              );
            }
          }
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isNativeAndroidPlaybackAvailable()) return;

    let disposed = false;
    const removers: Array<() => Promise<void>> = [];
    void addNativePlaybackListener('veloraState', (event) => {
      if (disposed) return;
      const state = event as {
        status: PlaybackStatus;
        trackId: string | null;
        currentTimeSec: number;
        durationSec: number;
        bufferedEndSec: number;
        playbackRate: number;
        isPlaying: boolean;
        isLoading: boolean;
        isBuffering: boolean;
        errorCode: string | null;
        errorMessage: string | null;
        errorRecoverable?: boolean;
        sourceQuality?: NativeAudioDiagnostics['sourceQuality'];
      };
      setPlaybackStatus(state.status);
      if (state.trackId) setCurrentTrackId(state.trackId);
      setIsPlaying(state.isPlaying);
      setIsLoadingAudio(state.isLoading);
      setIsBuffering(state.isBuffering);
      setPositionSec(Number.isFinite(state.currentTimeSec) ? state.currentTimeSec : 0);
      setBufferedEndSec(Number.isFinite(state.bufferedEndSec) ? state.bufferedEndSec : 0);
      setPlaybackRateState(Number.isFinite(state.playbackRate) ? state.playbackRate : 1);
      setIsSeekable(state.durationSec > 0);
      if (state.sourceQuality) {
        setNativeAudioDiagnostics((previous) =>
          previous ? { ...previous, sourceQuality: state.sourceQuality! } : previous
        );
      }
      if (state.errorCode && state.errorMessage) {
        setPlaybackError({
          code: 'NETWORK_ERROR',
          message: state.errorMessage,
          recoverable: state.errorRecoverable ?? true,
          detail: state.errorCode,
        });
      } else if (state.status !== 'error') {
        setPlaybackError(null);
      }
    }).then((handle) => {
      if (disposed) void handle.remove();
      else removers.push(handle.remove);
    });
    void nativeGetState().then((state) => {
      if (!disposed && state) {
        setPlaybackStatus(state.status);
        if (state.trackId) {
          setCurrentTrackId(state.trackId);
          const queueSnapshot = queueManagerRef.current?.getSnapshot();
          if (queueSnapshot) {
            const recoveredQueue = reconcileNativeQueue(state, queueSnapshot.queue);
            queueManagerRef.current?.setState({
              queue: {
                ...queueSnapshot.queue,
                ...recoveredQueue,
              },
              shuffle: queueSnapshot.shuffle,
              repeat: queueSnapshot.repeat,
            });
            setUpNextIds(recoveredQueue.upNextIds);
          }
        }
        setIsPlaying(state.isPlaying);
        setIsLoadingAudio(state.isLoading);
        setIsBuffering(state.isBuffering);
        setPositionSec(Number.isFinite(state.currentTimeSec) ? state.currentTimeSec : 0);
        setBufferedEndSec(Number.isFinite(state.bufferedEndSec) ? state.bufferedEndSec : 0);
        setPlaybackRateState(Number.isFinite(state.playbackRate) ? state.playbackRate : 1);
        setIsSeekable(state.durationSec > 0);
        if (state.errorCode && state.errorMessage) {
          setPlaybackError({
            code: 'NETWORK_ERROR',
            message: state.errorMessage,
            recoverable: state.errorRecoverable ?? true,
            detail: state.errorCode,
          });
        }
        if (state.sourceQuality) {
          setNativeAudioDiagnostics((previous) =>
            previous ? { ...previous, sourceQuality: state.sourceQuality! } : previous
          );
        }
      }
    });
    const refreshNativeDiagnostics = () => {
      void nativeGetAudioDiagnostics().then((diagnostics) => {
        if (!disposed) setNativeAudioDiagnostics(diagnostics);
      });
    };
    refreshNativeDiagnostics();
    void addNativePlaybackListener('veloraOutputChanged', refreshNativeDiagnostics).then((handle) => {
      if (disposed) void handle.remove();
      else removers.push(handle.remove);
    });
    void addNativePlaybackListener('veloraError', (event) => {
      if (disposed) return;
      const error = event as { code: string; message: string; recoverable: boolean };
      setPlaybackStatus('error');
      setIsPlaying(false);
      setPlaybackError({
        code: 'NETWORK_ERROR',
        message: 'Playback could not continue. VELORA is trying another source.',
        recoverable: error.recoverable,
        detail: error.code,
      });
      const failedTrackId = currentTrackRef.current?.id;
      if (failedTrackId) {
        sourceFailoverRef.current(failedTrackId, {
          code: 'NETWORK_ERROR',
          message: error.message,
          recoverable: error.recoverable,
          detail: error.code,
        });
      }
    }).then((handle) => {
      if (disposed) void handle.remove();
      else removers.push(handle.remove);
    });
    void addNativePlaybackListener('veloraNext', () => {
      if (!disposed) nextTrackRef.current();
    }).then((handle) => {
      if (disposed) void handle.remove();
      else removers.push(handle.remove);
    });
    void addNativePlaybackListener('veloraPrevious', () => {
      if (!disposed) previousTrackRef.current();
    }).then((handle) => {
      if (disposed) void handle.remove();
      else removers.push(handle.remove);
    });
    return () => {
      disposed = true;
      void Promise.all(removers.map((remove) => remove()));
    };
  }, []);

  // Poll frequency energy for orb visualiser ONLY during active playback
  useEffect(() => {
    if (!isPlaying) {
      setAudioEnergy(0);
      return;
    }
    const timer = window.setInterval(() => {
      setAudioEnergy(audioEngine.getEnergyLevel());
    }, 180);
    return () => {
      window.clearInterval(timer);
      setAudioEnergy(0);
    };
  }, [isPlaying]);

  const startTrackInEngine = useCallback(
    (
      track: Track,
      startSec = 0,
      autoplay = true,
      sourceOverride?: AudioSourceCandidate
    ): Promise<boolean> => {
      if (!sourceOverride) {
        attemptedAudioUrlsRef.current.set(track.id, new Set());
        sourceFailoverExhaustedRef.current.delete(track.id);
        listenAccumRef.current = {
          trackId: track.id,
          lastSampleMs: Date.now(),
          listenedSec: 0,
          thresholdRecorded: false,
        };
      }
      if (!isNativeAndroidPlaybackAvailable() && backendId !== 'browser-standard') {
        audioEngine.applyEqualizer(eqState.enabled, eqState.gains, dspConfig.puristMode);
      }

      const handleCrossfadeTransition = (nextTrk: Track) => {
        recordHistoryRef.current(track, true, track.durationSec);
        const manager = queueManagerRef.current;
        if (manager) {
          const advance = manager.advanceNext(false);
          setUpNextIds(advance.snapshot.queue.upNextIds);
          const upcomingId = manager.peekNextTrackId();
          if (upcomingId && upcomingId !== nextTrk.id) {
            const upcoming = getTrackById(upcomingId) ?? null;
            void audioEngine.preloadTrack(upcoming);
          }
        }
        setCurrentTrackId(nextTrk.id);
        setPositionSec(0);
        setHasActiveSession(true);
      };

      const remoteRequired =
        track.sourceKind === 'remote-url' ||
        track.sourceKind === 'supabase-storage' ||
        track.sourceKind === 'unavailable';
      if (settings.general.demoOfflineMode && remoteRequired) {
        return audioSourceResolver
          .resolveTrack(track)
          .then((res) => {
            if (res.candidate && (res.candidate.sourceType === 'blob' || res.candidate.sourceType === 'local-file')) {
              return audioEngine.loadTrack(
                {
                  ...track,
                  sourceKind: res.candidate.sourceType,
                  localObjectUrl: res.candidate.streamUrl ?? track.localObjectUrl,
                },
                {
                  positionSec: startSec,
                  autoplay,
                  onTrackEnded: () => {
                    recordHistoryRef.current(track, true, track.durationSec);
                    nextTrackRef.current();
                  },
                  onCrossfadeTransition: handleCrossfadeTransition,
                }
              );
            }
            notify(`Offline mode active — "${track.title}" requires network access unless saved offline.`, 'warning');
            return false;
          })
          .catch(() => {
            notify(`Offline mode active — unable to load "${track.title}".`, 'warning');
            return false;
          });
      }

      // Fast path: when a valid direct candidate is already resolved on browser, start playback
      // synchronously during the original user gesture without an extra async hop or re-resolution.
      if (
        sourceOverride?.streamUrl &&
        !isNativeAndroidPlaybackAvailable() &&
        (!settings.general.demoOfflineMode ||
          sourceOverride.sourceType === 'blob' ||
          sourceOverride.sourceType === 'local-file')
      ) {
        const directHydrated: Track = {
          ...track,
          sourceKind: sourceOverride.sourceType,
          localObjectUrl:
            sourceOverride.sourceType === 'blob' || sourceOverride.sourceType === 'local-file'
              ? sourceOverride.streamUrl
              : track.localObjectUrl,
          audioUrl:
            sourceOverride.sourceType === 'remote-url' || sourceOverride.sourceType === 'supabase-storage'
              ? sourceOverride.streamUrl
              : track.audioUrl,
          signedUrlExpiresAt: sourceOverride.expiresAtMs ?? track.signedUrlExpiresAt,
          storageBucket: sourceOverride.storageBucket ?? track.storageBucket,
          storagePath: sourceOverride.storagePath ?? track.storagePath,
        };
        const attempted = attemptedAudioUrlsRef.current.get(track.id) ?? new Set<string>();
        attempted.add(sourceOverride.streamUrl);
        attemptedAudioUrlsRef.current.set(track.id, attempted);

        return audioEngine
          .loadTrack(directHydrated, {
            positionSec: startSec,
            autoplay,
            directCandidate: {
              url: sourceOverride.streamUrl,
              sourceType: sourceOverride.sourceType,
              requiresCors: sourceOverride.requiresCors,
            },
            onTrackEnded: () => {
              recordHistoryRef.current(track, true, track.durationSec);
              nextTrackRef.current();
            },
            onCrossfadeTransition: handleCrossfadeTransition,
          })
          .then((ok) => {
            if (!ok) {
              const latest = audioEngine.getPlaybackState().error;
              if (latest?.code === 'AUTOPLAY_BLOCKED') {
                notify('Tap Play to resume audio — your browser paused automatic playback.', 'info');
              } else if (latest?.code === 'UNAVAILABLE_SOURCE') {
                notify(`No playable audio source is available for "${track.title}".`, 'warning');
              } else if (latest) {
                notify(latest.message, 'error');
              }
            } else {
              const nextId = queueManagerRef.current?.peekNextTrackId();
              if (nextId) {
                const upcoming = getTrackById(nextId) ?? null;
                void audioEngine.preloadTrack(upcoming);
              }
            }
            return ok;
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : 'Unable to play this track right now.';
            notify(msg, 'error');
            return false;
          });
      }

      const sourceResolution: Promise<ResolvedSourceOutcome> = sourceOverride
        ? Promise.resolve({
            candidate: sourceOverride,
            checkedProviders: [sourceOverride.providerId],
          })
        : audioSourceResolver.resolveTrack(track);
      return sourceResolution
        .then(async (resolvedOutcome) => {
          let candidate = sourceOverride ?? resolvedOutcome.candidate;

          // Automatically re-sign expired Supabase private audio URLs when path is known
          if (
            !candidate &&
            resolvedOutcome.error?.code === 'AUDIO_SOURCE_EXPIRED' &&
            track.storagePath &&
            track.storageBucket
          ) {
            try {
              const signed = await createSignedAudioUrl(track.storagePath, track.storageBucket, 1800);
              candidate = {
                id: `supabase:${track.id}`,
                trackId: track.id,
                providerId: 'supabase-storage',
                providerLabel: 'Supabase Private Storage',
                sourceType: 'supabase-storage',
                streamUrl: signed.signedUrl,
                available: true,
                requiresCors: true,
                title: track.title,
                artistName: track.artistName,
                expiresAtMs: signed.expiresAtMs,
                license: {
                  ownershipClass: 'user-owned',
                  licenseName: 'Owner Private Cloud Audio',
                  downloadEligible: true,
                  offlinePermitted: true,
                },
              };
            } catch {
              // Preserve expiration error if re-signing fails
            }
          }

          const hydratedTrack: Track = candidate?.streamUrl
            ? {
                ...track,
                sourceKind: candidate.sourceType,
                localObjectUrl:
                  candidate.sourceType === 'blob' || candidate.sourceType === 'local-file'
                    ? candidate.streamUrl
                    : track.localObjectUrl,
                audioUrl:
                  candidate.sourceType === 'remote-url' || candidate.sourceType === 'supabase-storage'
                    ? candidate.streamUrl
                    : track.audioUrl,
                signedUrlExpiresAt: candidate.expiresAtMs ?? track.signedUrlExpiresAt,
                storageBucket: candidate.storageBucket ?? track.storageBucket,
                storagePath: candidate.storagePath ?? track.storagePath,
              }
            : track;

          if (candidate?.streamUrl) {
            const attempted = attemptedAudioUrlsRef.current.get(track.id) ?? new Set<string>();
            attempted.add(candidate.streamUrl);
            attemptedAudioUrlsRef.current.set(track.id, attempted);
          }

          if (isNativeAndroidPlaybackAvailable()) {
            if (!candidate?.streamUrl) {
              const error: AudioPlaybackError = {
                code: 'UNAVAILABLE_SOURCE',
                message: `No playable native source for "${track.title}".`,
                recoverable: false,
              };
              setPlaybackError(error);
              sourceFailoverRef.current(track.id, error);
              return false;
            }
            const nativeOk = await nativeLoadTrack({
              id: hydratedTrack.id,
              title: hydratedTrack.title,
              artist: hydratedTrack.artistName,
              album: hydratedTrack.albumTitle ?? '',
              artworkUrl: hydratedTrack.artworkUrl.startsWith('data:')
                ? undefined
                : hydratedTrack.artworkUrl,
              streamUrl: candidate.streamUrl,
              durationSec: hydratedTrack.durationSec,
              mimeType: candidate.mimeType,
              ...(candidate.requestHeaders ? { requestHeaders: candidate.requestHeaders } : {}),
            }, {
              positionSec: startSec,
              autoplay,
            });
            if (!nativeOk) {
              setPlaybackError({
                code: 'NETWORK_ERROR',
                message: `Android playback could not start "${track.title}".`,
                recoverable: true,
                detail: 'Native source rejected',
              });
              sourceFailoverRef.current(track.id, {
                code: 'NETWORK_ERROR',
                message: `Android playback could not start "${track.title}".`,
                recoverable: true,
                detail: 'Native source rejected',
              });
              return false;
            }

            const upcomingIds = queueManagerRef.current?.getSnapshot().queue.upNextIds.slice(0, 8) ?? [];
            if (upcomingIds.length > 0) {
              void Promise.all(
                upcomingIds.map(async (id) => {
                  const upcoming = getTrackById(id);
                  if (!upcoming) return null;
                  const outcome = await audioSourceResolver.resolveTrack(upcoming);
                  if (!outcome.candidate?.streamUrl) return null;
                  return {
                    id: upcoming.id,
                    title: upcoming.title,
                    artist: upcoming.artistName,
                    album: upcoming.albumTitle ?? '',
                    artworkUrl: upcoming.artworkUrl.startsWith('data:')
                      ? undefined
                      : upcoming.artworkUrl,
                    streamUrl: outcome.candidate.streamUrl,
                    durationSec: upcoming.durationSec,
                    mimeType: outcome.candidate.mimeType,
                    ...(outcome.candidate.requestHeaders
                      ? { requestHeaders: outcome.candidate.requestHeaders }
                      : {}),
                  };
                })
              ).then((nativeQueue) => {
                const payloads = nativeQueue.filter(
                  (item): item is NonNullable<typeof item> => item !== null
                );
                if (payloads.length > 0) {
                  void nativeAppendQueue(payloads, hydratedTrack.id);
                }
              });
            }

            setPlaybackError(null);
            setVerifiedAudioProperties(track.audioProperties ?? null);
            return true;
          }

          return audioEngine.loadTrack(hydratedTrack, {
            positionSec: startSec,
            autoplay,
            onTrackEnded: () => {
              recordHistoryRef.current(track, true, track.durationSec);
              nextTrackRef.current();
            },
            onCrossfadeTransition: handleCrossfadeTransition,
          });
        })
        .then((ok) => {
          if (!ok) {
            const latest = audioEngine.getPlaybackState().error;
            if (latest?.code === 'UNAVAILABLE_SOURCE') {
              notify(`No playable audio source for "${track.title}". Import a local file or select a playable open track.`, 'warning');
            } else if (latest) {
              notify(latest.message, 'error');
            }
          } else {
            const nextId = queueManagerRef.current?.peekNextTrackId();
            if (nextId && !isNativeAndroidPlaybackAvailable()) {
              const upcoming = getTrackById(nextId) ?? null;
              void audioEngine.preloadTrack(upcoming);
            }
          }
          return ok;
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Unable to resolve or decode track audio.';
          notify(msg, 'error');
          return false;
        });
    },
    [
      backendId,
      dspConfig.puristMode,
      eqState.enabled,
      eqState.gains,
      getTrackById,
      notify,
      settings.general.demoOfflineMode,
    ]
  );

  const retryWithAlternativeSource = useCallback(
    (trackId: string, error: AudioPlaybackError) => {
      const track = currentTrackRef.current;
      if (
        !track ||
        track.id !== trackId ||
        settings.general.demoOfflineMode ||
        error.code === 'AUTOPLAY_BLOCKED' ||
        error.code === 'SEEK_UNSUPPORTED' ||
        sourceFailoverInProgressRef.current.has(trackId) ||
        sourceFailoverExhaustedRef.current.has(trackId)
      ) {
        return;
      }

      sourceFailoverInProgressRef.current.add(trackId);
      const attempted = attemptedAudioUrlsRef.current.get(trackId) ?? new Set<string>();
      attemptedAudioUrlsRef.current.set(trackId, attempted);
      const qualityPreference = mapSettingsQualityPreference(
        settings.playback.defaultQualityPreference
      );

      void fallbackOrchestrator
        .runFallback({
          track,
          error,
          failedProviderId: track.providerId ?? undefined,
          failedUrl: track.audioUrl ?? undefined,
          positionSec: Math.max(0, audioEngine.getCurrentTime()),
          attemptedUrls: attempted,
          qualityPreference,
          collectCandidates: async (excludedUrls) => {
            const refreshedOutcome = await audioSourceResolver.resolveTrack(track).catch(() => null);
            const refreshed = refreshedOutcome?.candidate;
            const refreshedCandidates =
              refreshed?.streamUrl && !excludedUrls.has(refreshed.streamUrl) ? [refreshed] : [];
            const alternatives = await audioSourceResolver.findAlternativeSources(
              track,
              excludedUrls,
              undefined,
              qualityPreference
            );
            return [...refreshedCandidates, ...alternatives];
          },
          attemptPlayback: (candidate, startPositionSec) =>
            startTrackInEngine(track, startPositionSec, true, candidate),
          isPositionSeekable: (candidate) => candidate.sourceType !== 'unavailable',
          isTrackStillActive: () => currentTrackRef.current?.id === trackId,
        })
        .then((outcome) => {
          if (outcome.status === 'exhausted' && currentTrackRef.current?.id === trackId) {
            sourceFailoverExhaustedRef.current.add(trackId);
            setPlaybackStatus('error');
            setIsPlaying(false);
            setPlaybackError({
              code: 'NETWORK_ERROR',
              message: userFriendlyPlaybackError(error),
              recoverable: true,
            });
          }
        })
        .catch(() => {
          if (currentTrackRef.current?.id === trackId) {
            sourceFailoverExhaustedRef.current.add(trackId);
            setPlaybackStatus('error');
            setIsPlaying(false);
            setPlaybackError({
              code: 'NETWORK_ERROR',
              message: userFriendlyPlaybackError(error),
              recoverable: true,
            });
          }
        })
        .finally(() => {
          sourceFailoverInProgressRef.current.delete(trackId);
        });
    },
    [settings.general.demoOfflineMode, settings.playback.defaultQualityPreference, startTrackInEngine]
  );

  useEffect(() => {
    sourceFailoverRef.current = retryWithAlternativeSource;
    return () => {
      sourceFailoverRef.current = () => {};
    };
  }, [retryWithAlternativeSource]);

  useEffect(() => {
    if (
      !isNativeAndroidPlaybackAvailable() ||
      !androidLibraryReady ||
      nativeRecoveryStartedRef.current
    ) return;
    let cancelled = false;
    void nativeGetState().then((state) => {
      if (cancelled || nativeRecoveryStartedRef.current) return;
      if (state?.trackId) {
        nativeRecoveryStartedRef.current = true;
        return;
      }
      const savedTrack = currentTrackRef.current;
      if (!savedTrack) return;
      nativeRecoveryStartedRef.current = true;
      setHasActiveSession(true);
      startTrackInEngine(savedTrack, Math.max(0, positionSec), false);
    });
    return () => {
      cancelled = true;
    };
  }, [androidLibraryReady, currentTrack?.id, positionSec, startTrackInEngine]);

  const playTrack = useCallback(
    (trackId: string, queueTrackIds?: string[]) => {
      const target = getTrackById(trackId);
      if (!target) return;

      if (!isNativeAndroidPlaybackAvailable()) {
        audioEngine.preparePlaybackForUserGesture();
      }

      const snapshot = queueManagerRef.current!.playTrack(target.id, queueTrackIds);
      setUpNextIds(snapshot.queue.upNextIds);
      setCurrentTrackId(target.id);
      setPositionSec(0);
      setPlaybackError(null);
      setPlaybackStatus('loading');
      setIsLoadingAudio(true);
      setHasActiveSession(true);
      void startTrackInEngine(target, 0, true);
    },
    [getTrackById, startTrackInEngine]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentTrack) {
      if (localTracks[0]) {
        playTrack(localTracks[0].id);
      } else if (catalogTracks[0]) {
        playTrack(catalogTracks[0].id);
      }
      return;
    }

    if (isNativeAndroidPlaybackAvailable()) {
      void nativeGetState().then((state) => {
        if (state?.isPlaying) void nativePause();
        else void nativePlay();
      });
      return;
    }

    const engineState = audioEngine.getPlaybackState();
    if (engineState.isPlaying) {
      audioEngine.pause();
      return;
    }

    if (engineState.trackId === currentTrack.id && (engineState.status === 'paused' || engineState.status === 'ready')) {
      setHasActiveSession(true);
      void audioEngine.play();
      return;
    }

    setHasActiveSession(true);
    startTrackInEngine(currentTrack, positionSec, true);
  }, [currentTrack, localTracks, catalogTracks, playTrack, positionSec, startTrackInEngine]);

  const advanceQueue = useCallback(
    (manualSkip: boolean) => {
      if (!currentTrack) return;
      const manager = queueManagerRef.current!;

      if (manager.getSnapshot().queue.upNextIds.length === 0 && (repeat === 'all' || settings.playback.autoplay)) {
        const pool =
          localTracks.length > 0 && currentTrack.sourceKind === 'local-file' ? localTracks : allTracks;
        if (pool.length > 1) {
          const ids = pool.map((t) => t.id);
          manager.playTrack(currentTrack.id, ids);
        }
      }

      const result = manager.advanceNext(manualSkip);
      setUpNextIds(result.snapshot.queue.upNextIds);

      if (result.restartedCurrent) {
        if (isNativeAndroidPlaybackAvailable()) {
          void nativeSeek(0);
          void nativePlay();
          setPositionSec(0);
          return;
        }
        audioEngine.seek(0);
        setPositionSec(0);
        void audioEngine.play();
        return;
      }

      if (result.nextTrackId) {
        const target = getTrackById(result.nextTrackId);
        if (target) {
          setCurrentTrackId(target.id);
          setPositionSec(0);
          setHasActiveSession(true);
          startTrackInEngine(target, 0, true);
          return;
        }
      }

      if (isNativeAndroidPlaybackAvailable()) void nativePause();
      else audioEngine.pause();
    },
    [
      allTracks,
      currentTrack,
      getTrackById,
      localTracks,
      repeat,
      settings.playback.autoplay,
      startTrackInEngine,
    ]
  );

  const nextTrack = useCallback(() => {
    if (isNativeAndroidPlaybackAvailable()) {
      void nativeNext();
      return;
    }
    advanceQueue(true);
  }, [advanceQueue]);

  useEffect(() => {
    nextTrackRef.current = () => advanceQueue(false);
  }, [advanceQueue]);

  // Synchronize OS / Android lock-screen MediaSession metadata & playback progress
  const activeTrackId = currentTrack?.id ?? null;
  const activeTrackTitle = currentTrack?.title ?? '';
  const activeTrackArtist = currentTrack?.artistName ?? '';
  const activeTrackAlbum = currentTrack?.albumTitle ?? '';
  const activeTrackArtwork = currentTrack?.artworkUrl ?? null;

  useEffect(() => {
    if (isNativeAndroidPlaybackAvailable()) return;
    if (!activeTrackId) {
      clearMediaSession();
      return;
    }
    syncMediaSessionMetadata({
      id: activeTrackId,
      title: activeTrackTitle,
      artist: activeTrackArtist,
      album: activeTrackAlbum,
      artworkUrl: activeTrackArtwork,
    });
  }, [
    activeTrackId,
    activeTrackTitle,
    activeTrackArtist,
    activeTrackAlbum,
    activeTrackArtwork,
  ]);

  const roundedPositionSec = Math.floor(positionSec);
  useEffect(() => {
    if (isNativeAndroidPlaybackAvailable()) return;
    if (!currentTrack) return;
    syncMediaSessionPlaybackState({
      isPlaying,
      playbackStatus,
      durationSec,
      positionSec: roundedPositionSec,
      playbackRate,
    });
  }, [currentTrack, isPlaying, playbackStatus, durationSec, roundedPositionSec, playbackRate]);

  const prevTrack = useCallback(() => {
    if (!currentTrack) return;
    if (isNativeAndroidPlaybackAvailable()) {
      if (positionSec > 3) {
        void nativeSeek(0);
        setPositionSec(0);
        return;
      }
    }
    if (
      !isNativeAndroidPlaybackAvailable() &&
      (audioEngine.getCurrentTime() > 3 || positionSec > 3)
    ) {
      audioEngine.seek(0);
      setPositionSec(0);
      if (!isPlaying) {
        void audioEngine.play();
      }
      return;
    }

    const result = queueManagerRef.current!.stepPrevious();
    setUpNextIds(result.snapshot.queue.upNextIds);
    if (result.previousTrackId) {
      const prevTarget = getTrackById(result.previousTrackId);
      if (prevTarget) {
        setCurrentTrackId(prevTarget.id);
        setPositionSec(0);
        setHasActiveSession(true);
        startTrackInEngine(prevTarget, 0, true);
        return;
      }
    }

    const pool =
      localTracks.length > 0 && currentTrack.sourceKind === 'local-file' ? localTracks : allTracks;
    const idx = pool.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx <= 0 ? pool.length - 1 : idx - 1;
    const prevTarget = pool[prevIdx];
    if (prevTarget) {
      playTrack(
        prevTarget.id,
        pool.map((t) => t.id)
      );
    }
  }, [allTracks, currentTrack, getTrackById, isPlaying, localTracks, playTrack, positionSec, startTrackInEngine]);

  useEffect(() => {
    previousTrackRef.current = () => {
      prevTrack();
    };
  }, [prevTrack]);

  const seekTo = useCallback(
    (seconds: number) => {
      const maxDur = durationSec > 0 ? durationSec : audioEngine.getDuration();
      const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, seconds) : seconds);
      setPositionSec(clamped);
      if (isNativeAndroidPlaybackAvailable()) {
        void nativeSeek(clamped);
        return;
      }
      audioEngine.seek(clamped);
    },
    [durationSec]
  );

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      seekTo(positionSec + deltaSeconds);
    },
    [positionSec, seekTo]
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
    if (isNativeAndroidPlaybackAvailable()) {
      void nativeSetVolume(clamped);
    }
  }, []);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(2, Number(rate.toFixed(2))));
    setPlaybackRateState(clamped);
    if (isNativeAndroidPlaybackAvailable()) {
      void nativeSetPlaybackRate(clamped);
      return;
    }
    audioEngine.setPlaybackRate(clamped);
  }, []);

  const clearPlaybackError = useCallback(() => {
    setPlaybackError(null);
  }, []);

  const mediaHandlersRef = useRef({
    onPlay: () => {},
    onPause: () => {},
    onNextTrack: () => {},
    onPreviousTrack: () => {},
    onSeekTo: (_seconds: number) => {},
    onSeekForward: (_offsetSec: number) => {},
    onSeekBackward: (_offsetSec: number) => {},
    onStop: () => {},
  });

  mediaHandlersRef.current = {
    onPlay: () => {
      if (isNativeAndroidPlaybackAvailable()) {
        void nativePlay();
        return;
      }
      if (!audioEngine.getPlaybackState().isPlaying) {
        togglePlayPause();
      }
    },
    onPause: () => {
      if (isNativeAndroidPlaybackAvailable()) {
        void nativePause();
        return;
      }
      audioEngine.pause();
    },
    onNextTrack: () => nextTrack(),
    onPreviousTrack: () => prevTrack(),
    onSeekTo: (seconds: number) => seekTo(seconds),
    onSeekForward: (offsetSec: number) => skipBy(offsetSec),
    onSeekBackward: (offsetSec: number) => skipBy(-offsetSec),
    onStop: () => {
      if (isNativeAndroidPlaybackAvailable()) {
        void nativeStop();
        return;
      }
      audioEngine.stop();
    },
  };

  useEffect(() => {
    if (isNativeAndroidPlaybackAvailable()) return;
    return registerMediaSessionHandlers({
      onPlay: () => mediaHandlersRef.current.onPlay(),
      onPause: () => mediaHandlersRef.current.onPause(),
      onNextTrack: () => mediaHandlersRef.current.onNextTrack(),
      onPreviousTrack: () => mediaHandlersRef.current.onPreviousTrack(),
      onSeekTo: (seconds) => mediaHandlersRef.current.onSeekTo(seconds),
      onSeekForward: (offsetSec) => mediaHandlersRef.current.onSeekForward(offsetSec),
      onSeekBackward: (offsetSec) => mediaHandlersRef.current.onSeekBackward(offsetSec),
      onStop: () => mediaHandlersRef.current.onStop(),
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    const snap = queueManagerRef.current!.toggleShuffle();
    setShuffle(snap.shuffle);
    if (isNativeAndroidPlaybackAvailable()) {
      void nativeSetShuffle(snap.shuffle);
    }
    notify(snap.shuffle ? 'Shuffle enabled (non-repeating)' : 'Shuffle off', 'info');
  }, [notify]);

  const cycleRepeat = useCallback(() => {
    const snap = queueManagerRef.current!.cycleRepeat();
    setRepeat(snap.repeat);
    if (isNativeAndroidPlaybackAvailable()) {
      void nativeSetRepeat(snap.repeat);
    }
    notify(
      snap.repeat === 'off' ? 'Repeat off' : snap.repeat === 'all' ? 'Repeat all' : 'Repeat current track',
      'info'
    );
  }, [notify]);

  const addToQueue = useCallback(
    (trackId: string) => {
      const trk = getTrackById(trackId);
      const snap = queueManagerRef.current!.addToQueue(trackId);
      setUpNextIds(snap.queue.upNextIds);
      if (snap.queue.currentTrackId && !currentTrackId) {
        setCurrentTrackId(snap.queue.currentTrackId);
      }
      notify(trk ? `Added "${trk.title}" to queue` : 'Track added to queue', 'success');
    },
    [getTrackById, notify, currentTrackId]
  );

  const playNext = useCallback(
    (trackId: string) => {
      const trk = getTrackById(trackId);
      const snap = queueManagerRef.current!.addNext(trackId);
      setUpNextIds(snap.queue.upNextIds);
      if (snap.queue.currentTrackId && !currentTrackId) {
        setCurrentTrackId(snap.queue.currentTrackId);
      }
      notify(trk ? `"${trk.title}" will play next` : 'Added to play next', 'success');
    },
    [getTrackById, notify, currentTrackId]
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      const snap = queueManagerRef.current!.removeAt(index);
      setUpNextIds(snap.queue.upNextIds);
      notify('Removed from queue', 'info');
    },
    [notify]
  );

  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    const snap = queueManagerRef.current!.reorder(fromIndex, toIndex);
    setUpNextIds(snap.queue.upNextIds);
  }, []);

  const clearQueue = useCallback(() => {
    const snap = queueManagerRef.current!.clearUpNext();
    setUpNextIds(snap.queue.upNextIds);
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
        void resolveOrEnsureTrackUuid(trackId)
          .then((trackUuid) => {
            if (!trackUuid) return;
            return exists ? unlikeTrackInDb(user.id, trackUuid) : likeTrackInDb(user.id, trackUuid);
          })
          .catch((err) => {
            setLikedTrackIds(prevLikes);
            const normalized = logBackendError('likes.toggle', err);
            notify(normalized.message, 'error');
          });
      }
    },
    [getTrackById, notify, isAuthenticated, user?.id, resolveOrEnsureTrackUuid]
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
        artworkUrl: firstTrack?.artworkUrl || '',
        category: 'User',
        trackIds: initialTrackIds,
      };

      const prevSnapshot = playlistsRef.current;
      setPlaylists((prev) => [created, ...prev]);
      notify(`Playlist "${created.title}" created`, 'success');
      pushActivityNotice('Playlist Created', `"${created.title}" added to your library.`);

      if (isAuthenticated && user?.id) {
        void Promise.all(initialTrackIds.map((tid) => resolveOrEnsureTrackUuid(tid)))
          .then((resolved) => {
            const trackUuids = resolved.filter((u): u is string => Boolean(u));
            return createDbPlaylist({
              id: generatedUuid,
              userId: user.id,
              name: created.title,
              description: created.description,
              creatorName: created.creatorName,
              artworkUrl: created.artworkUrl,
              initialTrackUuids: trackUuids,
              visibility: 'private',
            });
          })
          .catch((err) => {
            setPlaylists(prevSnapshot);
            const normalized = logBackendError('playlists.create', err);
            notify(normalized.message, 'error');
          });
      }

      return created;
    },
    [getTrackById, notify, pushActivityNotice, isAuthenticated, user?.id, profile.displayName, resolveOrEnsureTrackUuid]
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
        if (dbId) {
          void resolveOrEnsureTrackUuid(trackId)
            .then((trackUuid) => {
              if (!trackUuid) return;
              return addTrackToDbPlaylist(dbId, trackUuid);
            })
            .catch((err) => {
              setPlaylists(prevSnapshot);
              const normalized = logBackendError('playlists.addTrack', err);
              notify(normalized.message, 'error');
            });
        }
      }
    },
    [notify, isAuthenticated, user?.id, resolveOrEnsureTrackUuid]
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
        const immediateUuid =
          trackUuidBySlug.get(trackId) ??
          extraTrackUuidRef.current.get(trackId) ??
          getTrackById(trackId)?.dbId ??
          null;
        if (dbId) {
          void (immediateUuid ? Promise.resolve(immediateUuid) : resolveOrEnsureTrackUuid(trackId))
            .then((trackUuid) => {
              if (!trackUuid) return;
              return removeTrackFromDbPlaylist(dbId, trackUuid);
            })
            .catch((err) => {
              setPlaylists(prevSnapshot);
              const normalized = logBackendError('playlists.removeTrack', err);
              notify(normalized.message, 'error');
            });
        }
      }
    },
    [notify, isAuthenticated, user?.id, getTrackById, trackUuidBySlug, resolveOrEnsureTrackUuid]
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
        if (dbId) {
          void Promise.all(copy.map((tid) => resolveOrEnsureTrackUuid(tid)))
            .then((resolved) => {
              const uuids = resolved.filter((u): u is string => Boolean(u));
              if (uuids.length === copy.length) {
                return reorderDbPlaylistTracks(dbId, uuids);
              }
              return undefined;
            })
            .catch((err) => {
              setPlaylists(prevSnapshot);
              const normalized = logBackendError('playlists.reorder', err);
              notify(normalized.message, 'error');
            });
        }
      }
    },
    [isAuthenticated, user?.id, resolveOrEnsureTrackUuid, notify]
  );

  const sortPlaylistTracks = useCallback(
    (playlistId: string, by: 'title' | 'artist' | 'duration') => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target || target.isSystem) return;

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

      if (isAuthenticated && user?.id) {
        const dbId = resolvePlaylistUuid(playlistId);
        if (dbId) {
          void Promise.all(sorted.map((tid) => resolveOrEnsureTrackUuid(tid)))
            .then((resolved) => {
              const uuids = resolved.filter((u): u is string => Boolean(u));
              if (uuids.length === sorted.length) {
                return reorderDbPlaylistTracks(dbId, uuids);
              }
              return undefined;
            })
            .catch((err) => {
              setPlaylists(prevSnapshot);
              const normalized = logBackendError('playlists.sort', err);
              notify(normalized.message, 'error');
            });
        }
      }
    },
    [getTrackById, notify, isAuthenticated, user?.id, resolveOrEnsureTrackUuid]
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
      const next = { ...eqStateRef.current, enabled };
      setEqState(next);
      persistCloudPreferences(next);
    },
    [persistCloudPreferences]
  );

  const setEqBandGain = useCallback(
    (index: number, gainDb: number) => {
      const clamped = Math.max(-12, Math.min(12, Number(gainDb.toFixed(1))));
      const nextGains = [...eqStateRef.current.gains];
      nextGains[index] = clamped;
      const next = { ...eqStateRef.current, activePresetId: 'custom', gains: nextGains };
      setEqState(next);
      persistCloudPreferences(next);
    },
    [persistCloudPreferences]
  );

  const applyEqPreset = useCallback(
    (presetId: string) => {
      const prev = eqStateRef.current;
      const allPresets = [...EQUALIZER_PRESETS, ...prev.customPresets];
      const found = allPresets.find((p) => p.id === presetId);
      if (!found) return;
      const next = {
        ...prev,
        enabled: true,
        activePresetId: found.id,
        gains: [...found.gains],
      };
      setEqState(next);
      persistCloudPreferences(next);
      notify(`Equalizer preset: ${found.name}`, 'info');
    },
    [notify, persistCloudPreferences]
  );

  const resetEq = useCallback(() => {
    const next = {
      ...eqStateRef.current,
      activePresetId: 'flat',
      gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };
    setEqState(next);
    persistCloudPreferences(next);
    notify('Equalizer reset to Flat', 'info');
  }, [notify, persistCloudPreferences]);

  const saveCustomEqPreset = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const prev = eqStateRef.current;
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
      setEqState(next);
      persistCloudPreferences(next);
      notify(`Saved EQ preset "${trimmed}"`, 'success');
    },
    [notify, persistCloudPreferences]
  );

  const renameCustomEqPreset = useCallback(
    (presetId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const prev = eqStateRef.current;
      const next = {
        ...prev,
        customPresets: prev.customPresets.map((p) =>
          p.id === presetId ? { ...p, name: trimmed } : p
        ),
      };
      setEqState(next);
      persistCloudPreferences(next);
      notify(`Renamed preset to "${trimmed}"`, 'info');
    },
    [notify, persistCloudPreferences]
  );

  const deleteCustomEqPreset = useCallback(
    (presetId: string) => {
      const prev = eqStateRef.current;
      const next = {
        ...prev,
        activePresetId: prev.activePresetId === presetId ? 'custom' : prev.activePresetId,
        customPresets: prev.customPresets.filter((p) => p.id !== presetId),
      };
      setEqState(next);
      persistCloudPreferences(next);
      if (comparePresetId === presetId) setComparePresetId(null);
      notify('Deleted custom EQ preset', 'info');
    },
    [comparePresetId, notify, persistCloudPreferences]
  );

  const updateDspConfig = useCallback((patch: Partial<DspRuntimeConfig>) => {
    setDspConfig((prev) => ({
      ...prev,
      ...patch,
      replayGain: patch.replayGain ? { ...prev.replayGain, ...patch.replayGain } : prev.replayGain,
    }));
  }, []);

  const updateParametricBand = useCallback(
    (bandId: string, patch: Partial<ParametricBand>) => {
      setDspConfig((prev) => ({
        ...prev,
        parametricBands: prev.parametricBands.map((b) =>
          b.id === bandId ? { ...b, ...patch } : b
        ),
      }));
    },
    []
  );

  const updateVisualizationConfig = useCallback((patch: Partial<VisualizationConfig>) => {
    setVisualizationConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const setAbPointAAtCurrent = useCallback(() => {
    const dur = audioEngine.getDuration() || currentTrackRef.current?.durationSec || 0;
    const pos = audioEngine.getCurrentTime();
    const next = setAbPointA(abLoop, pos, dur);
    setAbLoopState(next);
    audioEngine.setAbLoop(next);
    notify(`Set loop Point A at ${pos.toFixed(1)}s`, 'info');
  }, [abLoop, notify]);

  const setAbPointBAtCurrent = useCallback(() => {
    const dur = audioEngine.getDuration() || currentTrackRef.current?.durationSec || 0;
    const pos = audioEngine.getCurrentTime();
    const next = setAbPointB(abLoop, pos, dur);
    if (!next) {
      notify('Point B must occur after Point A', 'warning');
      return;
    }
    setAbLoopState(next);
    audioEngine.setAbLoop(next);
    notify(`Repeating A–B (${next.pointASec}s – ${next.pointBSec}s)`, 'success');
  }, [abLoop, notify]);

  const clearAbLoopPoints = useCallback(() => {
    const cleared = clearAbLoop();
    setAbLoopState(cleared);
    audioEngine.setAbLoop(cleared);
    notify('Cleared A–B loop', 'info');
  }, [notify]);

  const availableBackends = useMemo(() => detectAvailableBackends(), []);
  const activeBackendInfo = useMemo(() => resolveBackendSelection(backendId), [backendId]);

  const selectAudioBackend = useCallback(
    (id: AudioBackendId) => {
      const resolved = resolveBackendSelection(id);
      setBackendId(resolved.id);
      if (resolved.id !== id) {
        notify('Requested native audio backend is unavailable in browser; kept Web Audio backend.', 'warning');
      } else {
        notify(`Switched playback backend: ${resolved.label}`, 'info');
      }
    },
    [notify]
  );

  const resetClipCounter = useCallback(() => {
    audioEngine.resetClipCounter();
    setClippingTelemetry(audioEngine.getClippingTelemetry());
  }, []);

  const getDiagnosticSnapshot = useCallback((): AudioDiagnosticSnapshot => {
    const trk = currentTrackRef.current;
    const rgTel = audioEngine.getReplayGainTelemetry();
    const details = trk ? localImportDetails[trk.id] : undefined;
    return buildAudioDiagnosticSnapshot({
      track: trk ?? null,
      engineState: audioEngine.getPlaybackState(),
      qualityReport: details?.qualityReport ?? null,
      verifiedProperties: verifiedAudioProperties,
      activeBackend: resolveBackendSelection(backendId),
      dspConfig,
      eqEnabled: eqStateRef.current.enabled && !dspConfig.puristMode,
      replayGainAppliedDb: rgTel.appliedDb,
      replayGainMetadata: rgTel.metadata,
    });
  }, [backendId, dspConfig, localImportDetails, verifiedAudioProperties]);

  const selectOutputDevice = useCallback(
    async (deviceId: string) => {
      const target = outputDevices.find((d) => d.id === deviceId) ?? outputDevices[0];
      const result = await audioEngine.setOutputDevice(deviceId);
      setActiveOutputDeviceId(deviceId);
      void refreshAudioCapabilities();

      if (result.applied) {
        notify(`Output device switched to ${target?.name ?? deviceId}`, 'success');
      } else {
        notify(
          result.reason ??
            'Selected output preference locally; this browser does not support setSinkId() hardware switching.',
          'warning'
        );
      }
    },
    [notify, outputDevices, refreshAudioCapabilities]
  );

  /* Local Music browser file picker */
  const importLocalFiles = useCallback(
    async (files: FileList | File[]): Promise<number> => {
      const existingSha256Map = new Map<string, string>();
      Object.entries(localImportDetails).forEach(([tid, item]) => {
        if (item.sha256) existingSha256Map.set(tid, item.sha256);
      });

      const { imported, skippedUnsupported } = await localImporterService.importFiles({
        files: Array.from(files),
        existingTracks: [...localTracks, ...catalogTracks],
        existingSha256ByTrackId: existingSha256Map,
      });

      if (imported.length === 0) {
        if (skippedUnsupported.length > 0) {
          notify(
            `Skipped ${skippedUnsupported.length} unsupported/empty file(s).`,
            'warning'
          );
        }
        return 0;
      }

      const registeredTracks: Track[] = [];
      const detailsPatch: Record<string, ImportedLocalAudioItem> = {};
      let duplicateCount = 0;
      let upsampleCount = 0;

      for (const item of imported) {
        if (item.track.localObjectUrl) {
          try {
            URL.revokeObjectURL(item.track.localObjectUrl);
          } catch {
            // Ignore cleanup failure in non-DOM test runtimes
          }
        }
        const reg = await audioEngine
          .getSourceManager()
          .registerLocalFile(item.track.id, item.file);

        const finalTrack: Track = {
          ...item.track,
          localObjectUrl: reg.objectUrl,
        };
        registeredTracks.push(finalTrack);
        detailsPatch[finalTrack.id] = {
          ...item,
          track: finalTrack,
        };

        if (item.duplicateOutcome.relationship === 'identical_file') {
          duplicateCount += 1;
        }
        if (item.qualityReport.suspiciousUpsample) {
          upsampleCount += 1;
        }
        if (isAuthenticated && user?.id) {
          void syncQualityReportToCloud({
            userId: user.id,
            trackExternalId: finalTrack.id,
            sha256: item.sha256,
            report: item.qualityReport,
          });
        }
      }

      setLocalTracks((prev) => [...registeredTracks, ...prev]);
      setLocalImportDetails((prev) => ({ ...prev, ...detailsPatch }));

      // Extract genuine waveforms lazily & non-blockingly using cached Web Audio decoder
      registeredTracks.forEach((trk) => {
        if (!trk.localFile) return;
        const key = `${trk.id}:${trk.localFile.size}`;
        void waveformAnalyzer
          .extractWaveformForFile(key, trk.localFile, 48)
          .then((res) => {
            if (!res?.peaks) return;
            setLocalTracks((prev) =>
              prev.map((item) => (item.id === trk.id ? { ...item, waveformPeaks: res.peaks } : item))
            );
          })
          .catch(() => {});
      });

      const parts = [
        `Loaded ${registeredTracks.length} local ${registeredTracks.length === 1 ? 'file' : 'files'}`,
      ];
      if (duplicateCount > 0) parts.push(`${duplicateCount} identical SHA-256 detected`);
      if (upsampleCount > 0) parts.push(`${upsampleCount} suspicious upsample flagged`);
      notify(parts.join(' • '), duplicateCount > 0 || upsampleCount > 0 ? 'warning' : 'success');
      if (registeredTracks.length > 0) {
        pushActivityNotice('Local Library Import', parts.join(' • '));
      }
      return registeredTracks.length;
    },
    [catalogTracks, isAuthenticated, localImportDetails, localTracks, notify, pushActivityNotice, user?.id]
  );

  const replaceAndroidLocalTracks = useCallback((tracks: Track[]) => {
    setLocalTracks((previous) => [
      ...tracks,
      ...previous.filter(
        (track) => !(track.providerId === 'local-device' && track.audioUrl?.startsWith('content://'))
      ),
    ]);
  }, []);

  const applyAndroidLibraryResult = useCallback((result: Awaited<ReturnType<typeof nativeGetLocalLibrary>>) => {
    if (result.cancelled) return 0;
    replaceAndroidLocalTracks(result.tracks);
    setAndroidLibraryError(null);
    if (result.skippedUnsupported > 0) {
      notify(
        `Skipped ${result.skippedUnsupported} files that Android could not identify as supported audio.`,
        'warning'
      );
    }
    return result.tracks.filter(
      (track) => track.externalIdentifiers?.accessStatus === 'available'
    ).length;
  }, [notify, replaceAndroidLocalTracks]);

  const runAndroidLibraryImport = useCallback(async (
    action: () => ReturnType<typeof nativeGetLocalLibrary>
  ) => {
    try {
      return applyAndroidLibraryResult(await action());
    } catch (error) {
      setAndroidLibraryError(
        error instanceof Error ? error.message : 'Android local library operation failed.'
      );
      throw error;
    }
  }, [applyAndroidLibraryResult]);

  const importAndroidLocalFolder = useCallback(
    () => runAndroidLibraryImport(nativeChooseLocalFolder),
    [runAndroidLibraryImport]
  );
  const importAndroidLocalFiles = useCallback(
    () => runAndroidLibraryImport(nativeChooseLocalFiles),
    [runAndroidLibraryImport]
  );
  const rescanAndroidLocalLibrary = useCallback(
    () => runAndroidLibraryImport(nativeGetLocalLibrary),
    [runAndroidLibraryImport]
  );

  const removeLocalTrack = useCallback((trackId: string) => {
    const target = localTracks.find((track) => track.id === trackId);
    if (target?.providerId === 'local-device' && target.audioUrl?.startsWith('content://')) {
      void nativeForgetLocalTrack(trackId).catch((error: unknown) => {
        notify(
          error instanceof Error ? error.message : 'Android could not remove this local library item.',
          'error'
        );
      });
    }
    audioEngine.getSourceManager().unregisterTrack(trackId);
    setLocalTracks((prev) => prev.filter((t) => t.id !== trackId));
  }, [localTracks, notify]);

  useEffect(() => {
    if (!isNativeAndroidPlaybackAvailable()) return;

    let active = true;
    void nativeGetLocalLibrary()
      .then((result) => {
        if (!active) return;
        replaceAndroidLocalTracks(result.tracks);
        setAndroidLibraryError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAndroidLibraryError(
          error instanceof Error ? error.message : 'Android local library could not be restored.'
        );
      })
      .finally(() => {
        if (active) setAndroidLibraryReady(true);
      });

    return () => {
      active = false;
    };
  }, [replaceAndroidLocalTracks]);

  const refreshOfflineLibrary = useCallback(async () => {
    try {
      const [assets, summary] = await Promise.all([
        offlineManager.listOfflineAssets(),
        offlineManager.getStorageSummary(),
      ]);
      setOfflineAssets(assets);
      setOfflineStorageUsage({
        usageBytes: summary.estimate.usageBytes,
        quotaBytes: summary.estimate.quotaBytes,
        storedBytes: summary.storedBytes,
      });
    } catch {
      // Ignore IndexedDB absence in restricted environments
    }
  }, []);

  const refreshStorageStats = useCallback(async () => {
    await refreshOfflineLibrary();
    if (isAuthenticated && user?.id) {
      try {
        const stats = await fetchUserStorageStats(user.id);
        setSupabaseStorageStats(stats);
        const summary = await offlineManager.getStorageSummary();
        const dlSnap = defaultDownloadManager.getSnapshot();
        void syncStorageUsageSnapshot({
          userId: user.id,
          offlineAssetBytes: summary.storedBytes,
          offlineAssetCount: summary.storedCount,
          tempCacheBytes: dlSnap.tempCacheBytes,
          supabaseStorageBytes: stats.totalBytes,
          supabaseAssetCount: stats.assetCount,
          browserQuotaBytes: summary.estimate.quotaBytes,
        });
      } catch {
        // Ignore storage stats fetch errors gracefully
      }
    } else {
      setSupabaseStorageStats({ totalBytes: 0, assetCount: 0 });
    }
  }, [isAuthenticated, refreshOfflineLibrary, user?.id]);

  useEffect(() => {
    void defaultDownloadManager.initialize();
    const unsub = defaultDownloadManager.subscribe((snap) => {
      setDownloadSnapshot(snap);
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    defaultDownloadManager.setHooks({
      refreshSignedUrl: async ({ task }) => {
        if (!task.storagePath) return null;
        try {
          const signed = await createSignedAudioUrl(
            task.storagePath,
            task.storageBucket ?? 'user-audio',
            1800
          );
          return { url: signed.signedUrl, expiresAtMs: signed.expiresAtMs };
        } catch {
          return null;
        }
      },
      onTaskPersisted: async (task) => {
        if (isAuthenticated && user?.id) {
          await syncDownloadTaskToCloud(user.id, task);
        }
      },
      onHistoryPersisted: async (entry) => {
        if (isAuthenticated && user?.id) {
          await syncDownloadHistoryToCloud(user.id, entry);
        }
      },
      onAssetVerified: async () => {
        await refreshStorageStats();
      },
    });
  }, [isAuthenticated, refreshStorageStats, user?.id]);

  useEffect(() => {
    void refreshStorageStats();
  }, [refreshStorageStats]);

  const registerExternalTrack = useCallback((candidate: AudioSourceCandidate): Track => {
    const newTrack = defaultAcquisitionManager.candidateToPlayableTrack(candidate);
    registeredExternalTracksRef.current.set(newTrack.id, newTrack);

    setExternalOpenTracks((prev) =>
      prev.some((t) => t.id === newTrack.id)
        ? prev.map((t) => (t.id === newTrack.id ? newTrack : t))
        : [newTrack, ...prev]
    );
    return newTrack;
  }, []);

  const playCandidate = useCallback(
    (candidate: AudioSourceCandidate, queueCandidates?: AudioSourceCandidate[]) => {
      const target = defaultAcquisitionManager.candidateToPlayableTrack(candidate);
      registeredExternalTracksRef.current.set(target.id, target);

      const batchTracks: Track[] = [target];
      const queueIds: string[] = [];
      if (queueCandidates && queueCandidates.length > 0) {
        for (const item of queueCandidates) {
          const mapped =
            item.trackId === candidate.trackId
              ? target
              : defaultAcquisitionManager.candidateToPlayableTrack(item);
          registeredExternalTracksRef.current.set(mapped.id, mapped);
          if (!batchTracks.some((t) => t.id === mapped.id)) batchTracks.push(mapped);
          queueIds.push(mapped.id);
        }
      }

      setExternalOpenTracks((prev) => {
        const byId = new Map(prev.map((t) => [t.id, t]));
        for (const trk of batchTracks) byId.set(trk.id, trk);
        return Array.from(byId.values());
      });

      if (!isNativeAndroidPlaybackAvailable()) {
        audioEngine.preparePlaybackForUserGesture();
      }

      const snapshot = queueManagerRef.current!.playTrack(
        target.id,
        queueIds.length > 0 ? queueIds : undefined
      );
      setUpNextIds(snapshot.queue.upNextIds);
      setCurrentTrackId(target.id);
      setPositionSec(0);
      setPlaybackError(null);
      setPlaybackStatus('loading');
      setIsLoadingAudio(true);
      setHasActiveSession(true);
      void startTrackInEngine(target, 0, true, candidate);
    },
    [startTrackInEngine]
  );

  const applyVerifiedMetadataToLocalTrack = useCallback(
    (trackId: string, outcome: IdentificationOutcome) => {
      const rec = outcome.bestMatch?.recording;
      if (!rec) return;

      setLocalTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          return {
            ...t,
            title: rec.title || t.title,
            artistName: rec.artistName || t.artistName,
            albumTitle: rec.albumTitle || t.albumTitle,
            artworkUrl:
              outcome.artwork && !outcome.artwork.isFallback
                ? outcome.artwork.primaryUrl
                : t.artworkUrl,
            musicbrainzRecordingId: rec.mbid ?? null,
            isrc: rec.primaryIsrc ?? null,
            editionTag: rec.editionTag ?? null,
            metadataStatus: outcome.verificationStatus,
            metadataConfidence: outcome.bestMatch?.confidence ?? null,
          };
        })
      );
      notify(`Applied verified metadata for "${rec.title}"`, 'success');
    },
    [notify]
  );

  const uploadLocalTrackToCloud = useCallback(
    async (
      trackId: string,
      options: { notifyOnSuccess?: boolean } = {}
    ): Promise<boolean> => {
      if (!isAuthenticated || !user?.id) {
        notify('Sign in first to save personal audio files into private cloud storage.', 'warning');
        return false;
      }
      const target = localTracks.find((t) => t.id === trackId);
      if (!target?.localFile) {
        notify('Original local file is required to upload to your cloud vault.', 'error');
        return false;
      }

      try {
        const trackUuid = target.dbId ?? null;
        const asset = await uploadPrivateUserAudioAsset({
          userId: user.id,
          file: target.localFile,
          trackUuid,
        });
        await recordUserLibraryAssociation({
          userId: user.id,
          trackUuid,
          audioAssetId: asset.id,
          titleOverride: target.title,
          artistOverride: target.artistName,
          albumOverride: target.albumTitle,
        });
        setLocalTracks((prev) =>
          prev.map((t) =>
            t.id === trackId
              ? {
                  ...t,
                  dbId: trackUuid ?? t.dbId,
                  storageBucket: asset.storageBucket,
                  storagePath: asset.storagePath,
                  audioMetadata: {
                    ...t.audioMetadata,
                    audioSource: 'Supabase Private Audio Vault (Owner Only)',
                  },
                }
              : t
          )
        );
        await Promise.all([refreshPrivateAudioTracks(), refreshStorageStats()]);
        if (options.notifyOnSuccess !== false) {
          notify(`Saved "${target.title}" to your private cloud vault.`, 'success');
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to upload audio to private storage.';
        notify(msg, 'error');
        return false;
      }
    },
    [isAuthenticated, user?.id, localTracks, notify, refreshPrivateAudioTracks, refreshStorageStats]
  );

  useEffect(() => {
    if (
      !settings.storage.automaticallySyncLocalMusic ||
      !isAuthenticated ||
      !user?.id ||
      autoSyncQueueRunningRef.current
    ) {
      return;
    }

    const pendingTracks = localTracks.filter(
      (track) => track.localFile && !track.storagePath && track.sourceKind === 'local-file'
    );
    if (pendingTracks.length === 0) return;

    autoSyncQueueRunningRef.current = true;
    void (async () => {
      try {
        for (const track of pendingTracks) {
          await uploadLocalTrackToCloud(track.id, { notifyOnSuccess: false });
        }
      } finally {
        autoSyncQueueRunningRef.current = false;
      }
    })();
  }, [
    isAuthenticated,
    localTracks,
    settings.storage.automaticallySyncLocalMusic,
    uploadLocalTrackToCloud,
    user?.id,
  ]);

  const uploadPersonalAudioFiles = useCallback(
    async (
      files: File[],
      onProgress?: (fileName: string, pct: number, state: 'uploading' | 'success' | 'error', message?: string) => void
    ): Promise<number> => {
      if (!isAuthenticated || !user?.id) {
        files.forEach((file) => onProgress?.(file.name, 0, 'error', 'Sign in to upload personal audio.'));
        notify('Sign in first to save personal audio files.', 'warning');
        return 0;
      }

      let successful = 0;
      for (const file of files) {
        onProgress?.(file.name, 5, 'uploading');
        try {
          const validationError = validateUserAudioUpload(file);
          if (validationError) throw new Error(validationError);
          const report = await audioQualityAnalyzer.analyzeFile(file);
          const tags = report.embeddedTags;
          const baseTitle = file.name.replace(/\.[^/.]+$/, '').trim();
          const title = tags.title || baseTitle || 'Untitled';
          const artist = tags.artist || 'Unknown Artist';
          const album = tags.album || 'Uncategorized';
          onProgress?.(file.name, 20, 'uploading');

          const asset = await uploadPrivateUserAudioAsset({
            userId: user.id,
            file,
          });
          onProgress?.(file.name, 75, 'uploading');

          await recordUserLibraryAssociation({
            userId: user.id,
            audioAssetId: asset.id,
            titleOverride: title,
            artistOverride: artist,
            albumOverride: album,
            metadataOverrides: {
              genre: tags.genre ?? null,
              trackNumber: tags.trackNumber ?? null,
              year: tags.year ?? null,
              artwork: tags.embeddedArtworkDataUrl ?? null,
              isrc: tags.isrc ?? null,
            },
          });
          onProgress?.(file.name, 100, 'success');
          successful += 1;
        } catch (err) {
          onProgress?.(
            file.name,
            100,
            'error',
            err instanceof Error ? err.message : 'Upload failed.'
          );
        }
      }

      await Promise.all([refreshPrivateAudioTracks(), refreshStorageStats()]);
      if (successful > 0) {
        notify(`${successful} personal audio file${successful === 1 ? '' : 's'} saved.`, 'success');
      }
      return successful;
    },
    [isAuthenticated, user?.id, notify, refreshPrivateAudioTracks, refreshStorageStats]
  );

  const deletePrivateAudioTrack = useCallback(
    async (trackId: string): Promise<boolean> => {
      if (!isAuthenticated || !user?.id) {
        notify('Sign in first to manage your private cloud audio.', 'warning');
        return false;
      }

      const target = privateAudioTracks.find((track) => track.id === trackId);
      if (!target?.audioAssetId) {
        notify('This private cloud audio asset could not be found.', 'warning');
        return false;
      }

      try {
        const deleted = await deletePrivateUserAudioAsset({
          userId: user.id,
          assetId: target.audioAssetId,
        });
        if (!deleted) {
          notify('This private cloud audio asset could not be found.', 'warning');
          await refreshPrivateAudioTracks();
          return false;
        }

        await Promise.all([refreshPrivateAudioTracks(), refreshStorageStats()]);
        notify(`Deleted "${target.title}" from your private cloud vault.`, 'success');
        return true;
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Unable to delete private cloud audio.',
          'error'
        );
        return false;
      }
    },
    [
      isAuthenticated,
      user?.id,
      privateAudioTracks,
      notify,
      refreshPrivateAudioTracks,
      refreshStorageStats,
    ]
  );

  const downloadTrackOffline = useCallback(
    async (track: Track): Promise<boolean> => {
      const outcome = await audioSourceResolver.resolveTrack(track);
      if (!outcome.candidate) {
        notify(outcome.error?.message ?? 'No downloadable audio source attached.', 'warning');
        return false;
      }

      if (isNativeAndroidDownloadsAvailable()) {
        if (!outcome.candidate.license.downloadEligible) {
          notify('This provider does not permit downloading this track.', 'warning');
          return false;
        }
        if (!outcome.candidate.streamUrl) {
          notify('No downloadable audio file is attached to this track.', 'warning');
          return false;
        }
        try {
          await nativeEnqueueDownload({
            trackId: track.id,
            title: track.title,
            artist: track.artistName ?? 'Unknown artist',
            artworkUrl: track.artworkUrl ?? null,
            url: outcome.candidate.streamUrl,
          });
          notify(`Queued "${track.title}" for Android offline storage.`, 'success');
          return true;
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Android download failed.', 'warning');
          return false;
        }
      }

      try {
        const task = await defaultAcquisitionManager.downloadCandidateVersion(outcome.candidate);
        notify(
          task.state === 'completed'
            ? `"${track.title}" is already available offline.`
            : `Queued "${track.title}" for offline download.`,
          'success'
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Offline download rejected or failed.';
        notify(msg, 'warning');
        return false;
      }
    },
    [notify]
  );

  const removeOfflineTrack = useCallback(
    async (trackId: string) => {
      await offlineManager.removeOfflineAsset(trackId);
      setDownloads((prev) => prev.filter((d) => d.trackId !== trackId));
      await refreshOfflineLibrary();
      notify('Removed offline copy', 'info');
    },
    [notify, refreshOfflineLibrary]
  );

  const enqueueProviderDownload = useCallback(
    async (
      candidate: AudioSourceCandidate,
      version?: QualityVersionOption
    ): Promise<DownloadTaskRecord | null> => {
      try {
        registerExternalTrack(candidate);
        const task = await defaultAcquisitionManager.downloadCandidateVersion(
          candidate,
          version
        );
        notify(
          `Queued download: "${candidate.title}" (${task.selectedFormat})`,
          'info'
        );
        return task;
      } catch (err) {
        const msg =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Download rejected or unsupported.';
        notify(msg, 'warning');
        return null;
      }
    },
    [notify, registerExternalTrack]
  );

  const pauseDownloadTask = useCallback(async (taskId: string) => {
    await defaultDownloadManager.pauseDownload(taskId);
  }, []);

  const resumeDownloadTask = useCallback(async (taskId: string) => {
    await defaultDownloadManager.resumeDownload(taskId);
  }, []);

  const cancelDownloadTask = useCallback(
    async (taskId: string) => {
      await defaultDownloadManager.cancelDownload(taskId);
      notify('Download cancelled and temporary chunks removed.', 'info');
    },
    [notify]
  );

  const retryDownloadTask = useCallback(async (taskId: string) => {
    await defaultDownloadManager.retryDownload(taskId);
  }, []);

  const clearCompletedDownloads = useCallback(async () => {
    await defaultDownloadManager.clearCompleted();
    notify('Cleared finished transfers from active queue.', 'info');
  }, [notify]);

  const clearTempDownloadCache = useCallback(async () => {
    await defaultDownloadManager.clearTempData();
    await refreshStorageStats();
    notify('Cleared abandoned temporary download chunks.', 'success');
  }, [notify, refreshStorageStats]);

  const clearDownloadHistory = useCallback(async () => {
    await defaultDownloadManager.clearHistory();
    notify('Cleared download history.', 'info');
  }, [notify]);

  const setDownloadConcurrency = useCallback((limit: number) => {
    defaultDownloadManager.setConcurrency(limit);
  }, []);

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
  const openLyricsForTrack = useCallback((trackId?: string) => {
    setInspectedTrackId(trackId ?? null);
    setLyricsOpen(true);
  }, []);
  useEffect(() => {
    if (isLyricsOpen && currentTrack?.id) {
      setInspectedTrackId(currentTrack.id);
    }
  }, [isLyricsOpen, currentTrack?.id]);
  const openAudioInfoForTrack = useCallback((trackId?: string) => {
    setInspectedTrackId(trackId ?? null);
    setAudioInfoOpen(true);
  }, []);

  return (
    <PlayerContext.Provider
      value={{
        allTracks,
        discoveredTracks,
        isLoadingDiscovery,
        discoveryError,
        refreshDiscoveryFeed,
        getTrackById,
        currentTrack,
        inspectedTrack,
        hasActiveSession,
        playbackStatus,
        isPlaying,
        isLoadingAudio,
        isBuffering,
        isSeekable,
        positionSec,
        durationSec,
        bufferedEndSec,
        volume,
        muted,
        playbackRate,
        shuffle,
        repeat,
        playbackError,
        audioCapabilities,
        nativeAudioDiagnostics,
        verifiedAudioProperties,
        browserOutputDevices,
        upNextIds,
        history,
        historyHasMore,
        isLoadingLibrary,
        likedTrackIds,
        playlists,
        eqState,
        outputDevices,
        activeOutputDevice,
        localTracks,
        androidLibraryError,
        localImportDetails,
        downloads,
        downloadSnapshot,
        supabaseStorageStats,
        audioEnergy,
        isNowPlayingOpen,
        openNowPlaying,
        closeNowPlaying,
        isQueueOpen,
        setQueueOpen,
        isLyricsOpen,
        setLyricsOpen,
        openLyricsForTrack,
        isAudioInfoOpen,
        setAudioInfoOpen,
        openAudioInfoForTrack,
        playTrack,
        togglePlayPause,
        nextTrack,
        prevTrack,
        seekTo,
        skipBy,
        setVolume,
        toggleMute,
        setPlaybackRate,
        toggleShuffle,
        cycleRepeat,
        clearPlaybackError,
        refreshAudioCapabilities,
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
        renameCustomEqPreset,
        deleteCustomEqPreset,
        comparePresetId,
        setComparePresetId,
        dspConfig,
        updateDspConfig,
        updateParametricBand,
        visualizationConfig,
        updateVisualizationConfig,
        abLoop,
        setAbPointAAtCurrent,
        setAbPointBAtCurrent,
        clearAbLoopPoints,
        backendId,
        activeBackendInfo,
        availableBackends,
        selectAudioBackend,
        clippingTelemetry,
        resetClipCounter,
        getDiagnosticSnapshot,
        selectOutputDevice,
        importLocalFiles,
        importAndroidLocalFiles,
        importAndroidLocalFolder,
        rescanAndroidLocalLibrary,
        removeLocalTrack,
        applyVerifiedMetadataToLocalTrack,
        privateAudioTracks,
        refreshPrivateAudioTracks,
        uploadLocalTrackToCloud,
        uploadPersonalAudioFiles,
        deletePrivateAudioTrack,
        externalOpenTracks,
        registerExternalTrack,
        playCandidate,
        offlineAssets,
        offlineStorageUsage,
        refreshOfflineLibrary,
        refreshStorageStats,
        enqueueProviderDownload,
        pauseDownloadTask,
        resumeDownloadTask,
        cancelDownloadTask,
        retryDownloadTask,
        clearCompletedDownloads,
        clearTempDownloadCache,
        clearDownloadHistory,
        setDownloadConcurrency,
        downloadTrackOffline,
        removeOfflineTrack,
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
