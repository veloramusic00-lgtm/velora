import type { Track } from '../../types/velora';
import { detectAudioCapabilities } from '../capabilities/AudioCapabilities';
import { AudioProcessingGraph, type DeckId } from '../processing/AudioProcessingGraph';
import { AudioSourceManager, isSafeAudioUrl } from '../sources/AudioSourceManager';
import {
  extractReplayGainFromHeader,
  replayGainCalculator,
} from '../dsp/ReplayGainProcessor';
import { clearAbLoop, shouldTriggerAbLoop } from '../playback/PlaybackEnhancements';
import type {
  AbRepeatLoop,
  AudioBackendId,
  AudioBackendInfo,
  ClippingTelemetry,
  DspRuntimeConfig,
  ReplayGainConfig,
  ReplayGainMetadata,
  VisualizationConfig,
} from '../types/dsp.types';
import type { SpectrumFrame } from '../visualization/AudioSpectrumAnalyzer';
import type {
  AudioCapabilitiesSnapshot,
  AudioPlaybackError,
  PlaybackEngineState,
  VerifiedTrackAudioProperties,
} from '../types/audio.types';
import {
  createAudioError,
  mapMediaElementError,
  mapPlaybackPromiseError,
} from '../utils/audioErrors';

export interface LoadTrackOptions {
  positionSec?: number;
  autoplay?: boolean;
  directCandidate?: {
    url: string;
    sourceType: PlaybackEngineState['sourceType'];
    requiresCors: boolean;
  };
  onTrackEnded?: () => void;
  onCrossfadeTransition?: (nextTrack: Track) => void;
}

type StateListener = (state: PlaybackEngineState) => void;

export class AudioEngine {
  private readonly graph = new AudioProcessingGraph();
  private readonly sourceManager = new AudioSourceManager();
  private readonly listeners = new Set<StateListener>();

  private activeDeck: DeckId = 'A';
  private standbyDeck: DeckId = 'B';
  private preloadedTrackId: string | null = null;
  private preloadedTrackObj: Track | null = null;
  private preloadedSourceType: PlaybackEngineState['sourceType'] = 'local-file';
  private crossfadeSec = 0;
  private gaplessEnabled = true;
  private crossfadeTriggeredForTrackId: string | null = null;
  private crossfadeCleanupTimer: number | null = null;
  private loadGeneration = 0;
  private onTrackEndedCallback: (() => void) | null = null;
  private onCrossfadeTransitionCallback: ((nextTrack: Track) => void) | null = null;
  private trackEndNotifiedForId: string | null = null;
  private pendingStartPositionSec = 0;
  private attachedDecks = new Set<DeckId>();
  private abLoop: AbRepeatLoop = clearAbLoop();
  private replayGainConfig: ReplayGainConfig = {
    mode: 'off',
    strength: 1,
    preventClipping: true,
    fallbackGainDb: 0,
  };
  private currentReplayGainMeta: ReplayGainMetadata = { source: 'none' };
  private lastReplayGainAppliedDb = 0;

  private state: PlaybackEngineState = {
    status: 'idle',
    trackId: null,
    currentTimeSec: 0,
    durationSec: 0,
    bufferedEndSec: 0,
    volume: 0.85,
    muted: false,
    playbackRate: 1,
    isPlaying: false,
    isLoading: false,
    isBuffering: false,
    isSeekable: false,
    sourceType: 'unavailable',
    activeOutputDeviceId: 'default',
    audioProperties: null,
    error: null,
  };

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getPlaybackState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getPlaybackState();
    this.listeners.forEach((listener) => listener(snapshot));
  }

  private updateState(patch: Partial<PlaybackEngineState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  public getPlaybackState(): PlaybackEngineState {
    return { ...this.state };
  }

  public getSourceManager(): AudioSourceManager {
    return this.sourceManager;
  }

  public configureTransitions(crossfadeSec: number, gaplessPlayback: boolean): void {
    this.crossfadeSec = Math.max(0, Math.min(12, Number.isFinite(crossfadeSec) ? crossfadeSec : 0));
    this.gaplessEnabled = Boolean(gaplessPlayback);
  }

  public getCurrentTime(): number {
    const el = this.graph.ensureDeckElement(this.activeDeck);
    if (el && Number.isFinite(el.currentTime) && this.state.sourceType !== 'unavailable') {
      return el.currentTime;
    }
    return this.state.currentTimeSec;
  }

  public getDuration(): number {
    const el = this.graph.ensureDeckElement(this.activeDeck);
    if (el && Number.isFinite(el.duration) && el.duration > 0) {
      return el.duration;
    }
    return this.state.durationSec;
  }

  public async getCapabilities(): Promise<AudioCapabilitiesSnapshot> {
    return detectAudioCapabilities(
      this.graph.getActiveSinkId(),
      this.graph.getAudioContextSampleRate()
    );
  }

  private clearCrossfadeTimer(): void {
    if (this.crossfadeCleanupTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.crossfadeCleanupTimer);
      this.crossfadeCleanupTimer = null;
    }
  }

  /**
   * Synchronously primes the Web Audio context and active deck graph during a user gesture
   * so subsequent media playback is not blocked by browser autoplay policies.
   */
  public preparePlaybackForUserGesture(): void {
    this.graph.ensureContext();
    this.graph.connectDeckToGraph(this.activeDeck);
  }

  public async loadTrack(track: Track, options: LoadTrackOptions = {}): Promise<boolean> {
    const myGen = ++this.loadGeneration;
    this.clearCrossfadeTimer();
    const positionSec = Math.max(0, options.positionSec ?? 0);
    this.onTrackEndedCallback = options.onTrackEnded ?? null;
    this.onCrossfadeTransitionCallback = options.onCrossfadeTransition ?? null;
    this.trackEndNotifiedForId = null;
    this.crossfadeTriggeredForTrackId = null;
    this.abLoop = clearAbLoop();
    this.pendingStartPositionSec = positionSec;

    // Extract ReplayGain metadata from local file header if available without modifying original file
    if (track.localFile) {
      void track.localFile
        .slice(0, 65536)
        .arrayBuffer()
        .then((buf) => {
          if (myGen !== this.loadGeneration || this.state.trackId !== track.id) return;
          const rgMeta = extractReplayGainFromHeader(buf);
          this.applyReplayGainForTrack(track.id, rgMeta);
        })
        .catch(() => {
          if (myGen !== this.loadGeneration || this.state.trackId !== track.id) return;
          this.applyReplayGainForTrack(track.id, { source: 'none' });
        });
    } else {
      this.applyReplayGainForTrack(track.id, { source: 'none' });
    }

    // Pause current deck unless we can hand off seamlessly from preloaded standby deck
    const canSwapFromPreload =
      this.preloadedTrackId === track.id && positionSec === 0;

    if (canSwapFromPreload) {
      const oldActive = this.activeDeck;
      const oldEl = this.graph.ensureDeckElement(oldActive);
      if (oldEl && !oldEl.paused) {
        oldEl.pause();
      }
      this.graph.setDeckGain(oldActive, 0);

      this.activeDeck = this.standbyDeck;
      this.standbyDeck = oldActive;
      const handedOffSourceType = this.preloadedSourceType;
      this.preloadedTrackId = null;
      this.preloadedTrackObj = null;

      this.graph.setDeckGain(this.activeDeck, 1);
      const newEl = this.graph.ensureDeckElement(this.activeDeck);
      if (newEl) {
        newEl.playbackRate = this.state.playbackRate;
        this.bindDeckEvents(this.activeDeck);
      }

      const currentPos = newEl && Number.isFinite(newEl.currentTime) ? newEl.currentTime : 0;
      const props = this.buildAudioProperties(track, handedOffSourceType, true);
      this.updateState({
        status: options.autoplay || (newEl && !newEl.paused) ? 'playing' : 'ready',
        trackId: track.id,
        currentTimeSec: currentPos,
        durationSec: newEl && Number.isFinite(newEl.duration) ? newEl.duration : track.durationSec,
        bufferedEndSec: 0,
        sourceType: handedOffSourceType,
        isPlaying: Boolean(options.autoplay || (newEl && !newEl.paused)),
        isLoading: false,
        isBuffering: false,
        isSeekable: Boolean(newEl && newEl.seekable && newEl.seekable.length > 0),
        audioProperties: props,
        error: null,
      });

      if (options.autoplay && newEl && newEl.paused) {
        return this.play();
      }
      return true;
    }

    const activeEl = this.graph.ensureDeckElement(this.activeDeck);
    const standbyEl = this.graph.ensureDeckElement(this.standbyDeck);
    if (standbyEl && !standbyEl.paused) {
      standbyEl.pause();
    }

    const { resolved, error } = options.directCandidate
      ? isSafeAudioUrl(options.directCandidate.url)
        ? {
            resolved: {
              url: options.directCandidate.url,
              sourceType: options.directCandidate.sourceType,
              requiresCors: options.directCandidate.requiresCors,
              verifiedProperties: track.audioProperties ?? undefined,
            },
            error: undefined,
          }
        : {
            resolved: {
              url: null,
              sourceType: 'unavailable' as const,
              requiresCors: false,
            },
            error: createAudioError(
              'UNAVAILABLE_SOURCE',
              'The selected audio source URL is not permitted for playback.',
              false
            ),
          }
      : await this.sourceManager.resolveTrackSource(track);
    if (myGen !== this.loadGeneration) {
      return false;
    }
    if (error || !resolved.url || resolved.sourceType === 'unavailable') {
      if (activeEl && !activeEl.paused) {
        activeEl.pause();
      }
      const errObj: AudioPlaybackError =
        error ??
        createAudioError(
          'UNAVAILABLE_SOURCE',
          'No playable audio file or authorized stream URL is attached to this track.',
          false
        );

      const props = this.buildAudioProperties(track, resolved.sourceType, false, resolved.verifiedProperties);
      this.updateState({
        status: errObj.code === 'UNAVAILABLE_SOURCE' ? 'unavailable' : 'error',
        trackId: track.id,
        currentTimeSec: 0,
        durationSec: track.durationSec,
        bufferedEndSec: 0,
        isPlaying: false,
        isLoading: false,
        isBuffering: false,
        isSeekable: false,
        sourceType: resolved.sourceType,
        audioProperties: props,
        error: errObj,
      });
      return false;
    }

    if (!activeEl) {
      const errObj = createAudioError('AUDIO_CONTEXT_ERROR', 'Audio element is unavailable in this environment.', false);
      this.updateState({
        status: 'error',
        trackId: track.id,
        isPlaying: false,
        isLoading: false,
        error: errObj,
      });
      return false;
    }

    this.bindDeckEvents(this.activeDeck);

    // Prepare deck for playback
    activeEl.pause();
    if (resolved.requiresCors) {
      activeEl.crossOrigin = 'anonymous';
    } else {
      activeEl.removeAttribute('crossorigin');
    }

    this.graph.ensureContext();
    this.graph.connectDeckToGraph(this.activeDeck);
    this.graph.setDeckGain(this.activeDeck, 1);
    this.graph.setDeckGain(this.standbyDeck, 0);
    this.graph.setMasterVolume(this.state.volume, this.state.muted);

    const props = this.buildAudioProperties(
      track,
      resolved.sourceType,
      true,
      resolved.verifiedProperties
    );

    this.updateState({
      status: 'loading',
      trackId: track.id,
      currentTimeSec: positionSec,
      durationSec: resolved.verifiedProperties?.durationSec ?? track.durationSec,
      bufferedEndSec: 0,
      isPlaying: false,
      isLoading: true,
      isBuffering: false,
      isSeekable: resolved.sourceType === 'local-file' || resolved.sourceType === 'blob',
      sourceType: resolved.sourceType,
      audioProperties: props,
      error: null,
    });

    if (activeEl.src !== resolved.url) {
      activeEl.src = resolved.url;
    }
    activeEl.playbackRate = this.state.playbackRate;
    if (positionSec > 0 && activeEl.readyState >= 1) {
      try {
        activeEl.currentTime = positionSec;
        this.pendingStartPositionSec = 0;
      } catch {
        // Applied on loadedmetadata once seekable
      }
    }

    if (options.autoplay) {
      if (myGen !== this.loadGeneration) return false;
      return this.play();
    }
    return true;
  }

  public async preloadTrack(track: Track | null): Promise<void> {
    if (!track || (!this.gaplessEnabled && this.crossfadeSec <= 0)) return;
    if (this.preloadedTrackId === track.id) return;

    const { resolved, error } = await this.sourceManager.resolveTrackSource(track);
    if (error || !resolved.url || resolved.sourceType === 'unavailable') return;

    const standbyEl = this.graph.ensureDeckElement(this.standbyDeck);
    if (!standbyEl) return;
    this.bindDeckEvents(this.standbyDeck);

    if (resolved.requiresCors) {
      standbyEl.crossOrigin = 'anonymous';
    } else {
      standbyEl.removeAttribute('crossorigin');
    }

    standbyEl.preload = 'auto';
    if (standbyEl.src !== resolved.url) {
      standbyEl.src = resolved.url;
    }
    standbyEl.playbackRate = this.state.playbackRate;
    this.graph.connectDeckToGraph(this.standbyDeck);
    this.graph.setDeckGain(this.standbyDeck, 0);
    this.preloadedTrackId = track.id;
    this.preloadedTrackObj = track;
    this.preloadedSourceType = resolved.sourceType;
  }

  public async play(): Promise<boolean> {
    if (this.state.status === 'unavailable' || this.state.sourceType === 'unavailable') {
      return false;
    }
    const el = this.graph.ensureDeckElement(this.activeDeck);
    if (!el || !el.src) {
      return false;
    }

    this.graph.ensureContext();
    this.graph.connectDeckToGraph(this.activeDeck);
    this.graph.setMasterVolume(this.state.volume, this.state.muted);
    el.playbackRate = this.state.playbackRate;

    try {
      await el.play();
      this.updateState({
        status: 'playing',
        isPlaying: true,
        isLoading: false,
        isBuffering: false,
        error: null,
      });
      return true;
    } catch (err) {
      const mapped = mapPlaybackPromiseError(err);
      this.updateState({
        status: mapped.code === 'AUTOPLAY_BLOCKED' ? 'paused' : 'error',
        isPlaying: false,
        isLoading: false,
        isBuffering: false,
        error: mapped,
      });
      return false;
    }
  }

  public pause(): void {
    const activeEl = this.graph.ensureDeckElement(this.activeDeck);
    const standbyEl = this.graph.ensureDeckElement(this.standbyDeck);
    if (activeEl && !activeEl.paused) {
      activeEl.pause();
    }
    if (standbyEl && !standbyEl.paused) {
      standbyEl.pause();
    }
    if (this.state.status !== 'idle' && this.state.status !== 'unavailable' && this.state.status !== 'error') {
      this.updateState({
        status: 'paused',
        isPlaying: false,
        isBuffering: false,
      });
    }
  }

  public async togglePlayback(): Promise<boolean> {
    if (this.state.isPlaying) {
      this.pause();
      return false;
    }
    return this.play();
  }

  public seek(seconds: number): boolean {
    const el = this.graph.ensureDeckElement(this.activeDeck);
    if (!el || this.state.sourceType === 'unavailable') {
      return false;
    }

    const duration = this.getDuration();
    const clamped = Math.max(0, duration > 0 ? Math.min(seconds, duration) : seconds);

    // Check seekable ranges if present
    if (el.readyState < 1) {
      this.pendingStartPositionSec = clamped;
      this.updateState({ currentTimeSec: clamped });
      return true;
    }

    if (el.seekable && el.seekable.length === 0 && !Number.isFinite(el.duration)) {
      this.updateState({
        error: createAudioError(
          'SEEK_UNSUPPORTED',
          'This audio stream does not support seeking yet.',
          true
        ),
      });
      return false;
    }

    try {
      el.currentTime = clamped;
      this.updateState({
        currentTimeSec: clamped,
        error: this.state.error?.code === 'SEEK_UNSUPPORTED' ? null : this.state.error,
      });
      return true;
    } catch {
      this.updateState({
        error: createAudioError(
          'SEEK_UNSUPPORTED',
          'Seeking is unavailable at the current stream position.',
          true
        ),
      });
      return false;
    }
  }

  public setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    this.graph.setMasterVolume(clamped, this.state.muted);
    this.updateState({ volume: clamped });
  }

  public setMuted(muted: boolean): void {
    this.graph.setMasterVolume(this.state.volume, muted);
    this.updateState({ muted });
  }

  public setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(2, Number.isFinite(rate) ? rate : 1));
    (['A', 'B'] as DeckId[]).forEach((id) => {
      const el = this.graph.ensureDeckElement(id);
      if (el) {
        el.playbackRate = clamped;
        if ('preservesPitch' in el) {
          (el as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
        }
      }
    });
    this.updateState({ playbackRate: clamped });
  }

  public applyEqualizer(
    enabled: boolean,
    gains: number[],
    puristMode = false
  ): void {
    const effectiveEnabled = enabled && !puristMode;
    this.graph.applyEqualizer(effectiveEnabled, puristMode ? Array(gains.length).fill(0) : gains);
    if (this.state.audioProperties) {
      this.updateState({
        audioProperties: {
          ...this.state.audioProperties,
          isProcessedThroughEq: effectiveEnabled || this.graph.isParametricEnabled(),
        },
      });
    }
  }

  public applyDspConfig(config: DspRuntimeConfig): void {
    const active = config.dspEnabled && !config.puristMode;
    this.graph.applyPreamp(active ? config.preampDb : 0);
    this.graph.setLimiterEnabled(active ? config.limiterEnabled : false);
    this.graph.applyParametricEq(active && config.parametricEnabled, config.parametricBands);
    this.replayGainConfig = config.puristMode
      ? { ...config.replayGain, mode: 'off' }
      : config.replayGain;
    this.applyReplayGainForTrack(
      this.state.trackId ?? 'none',
      this.currentReplayGainMeta
    );
  }

  public applyReplayGainForTrack(trackKey: string, metadata: ReplayGainMetadata): void {
    this.currentReplayGainMeta = metadata;
    const decision = replayGainCalculator.computeEffectiveGain({
      trackKey,
      config: this.replayGainConfig,
      metadata,
    });
    this.lastReplayGainAppliedDb = decision.appliedDb;
    this.graph.applyReplayGainDb(decision.appliedDb);
  }

  public getReplayGainTelemetry(): {
    appliedDb: number;
    metadata: ReplayGainMetadata;
  } {
    return {
      appliedDb: this.lastReplayGainAppliedDb,
      metadata: this.currentReplayGainMeta,
    };
  }

  public setAbLoop(loop: AbRepeatLoop): void {
    this.abLoop = { ...loop };
  }

  public getAbLoop(): AbRepeatLoop {
    return { ...this.abLoop };
  }

  public getSpectrumFrame(config: VisualizationConfig, barCount = 40): SpectrumFrame {
    return this.graph.sampleSpectrum(config, barCount);
  }

  public getClippingTelemetry(): ClippingTelemetry {
    return this.graph.sampleClippingTelemetry();
  }

  public resetClipCounter(): void {
    this.graph.resetClipCounter();
  }

  public setBackendId(backendId: AudioBackendId): AudioBackendInfo {
    return this.graph.setBackendId(backendId);
  }

  public getBackendInfo(): AudioBackendInfo {
    return this.graph.getActiveBackendInfo();
  }

  public async setOutputDevice(deviceId: string): Promise<{ applied: boolean; reason?: string }> {
    const result = await this.graph.setOutputDevice(deviceId);
    if (result.applied) {
      this.updateState({ activeOutputDeviceId: deviceId || 'default' });
    }
    return result;
  }

  public stop(): void {
    (['A', 'B'] as DeckId[]).forEach((id) => {
      const el = this.graph.ensureDeckElement(id);
      if (el) {
        el.pause();
        try {
          el.currentTime = 0;
        } catch {
          // Ignore
        }
      }
    });
    this.pendingStartPositionSec = 0;
    this.updateState({
      status: this.state.trackId ? 'paused' : 'idle',
      currentTimeSec: 0,
      isPlaying: false,
      isLoading: false,
      isBuffering: false,
    });
  }

  public getEnergyLevel(): number {
    if (!this.state.isPlaying) return 0;
    return this.graph.getEnergyLevel();
  }

  public destroy(): void {
    this.clearCrossfadeTimer();
    this.sourceManager.revokeAll();
    this.graph.destroy();
    this.attachedDecks.clear();
    this.listeners.clear();
    this.onTrackEndedCallback = null;
    this.onCrossfadeTransitionCallback = null;
  }

  private bindDeckEvents(deckId: DeckId): void {
    if (this.attachedDecks.has(deckId)) return;
    const el = this.graph.ensureDeckElement(deckId);
    if (!el) return;
    this.attachedDecks.add(deckId);

    el.addEventListener('loadedmetadata', () => {
      if (deckId !== this.activeDeck) return;
      if (this.pendingStartPositionSec > 0) {
        try {
          el.currentTime = this.pendingStartPositionSec;
        } catch {
          // Ignore
        }
        this.pendingStartPositionSec = 0;
      }
      const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : this.state.durationSec;
      const seekable = Boolean(el.seekable && el.seekable.length > 0);
      this.updateState({
        status: el.paused ? 'ready' : 'playing',
        durationSec: duration,
        isLoading: false,
        isSeekable: seekable,
        audioProperties: this.state.audioProperties
          ? {
              ...this.state.audioProperties,
              durationSec: duration,
              seekable,
              outputSampleRateHz: this.graph.getAudioContextSampleRate(),
            }
          : null,
      });
    });

    el.addEventListener('canplay', () => {
      if (deckId !== this.activeDeck) return;
      if (this.state.isLoading || this.state.isBuffering) {
        this.updateState({
          status: el.paused ? 'ready' : 'playing',
          isLoading: false,
          isBuffering: false,
        });
      }
    });

    el.addEventListener('playing', () => {
      if (deckId !== this.activeDeck) return;
      this.updateState({
        status: 'playing',
        isPlaying: true,
        isLoading: false,
        isBuffering: false,
        error: null,
      });
    });

    el.addEventListener('pause', () => {
      if (deckId !== this.activeDeck) return;
      if (!el.ended && this.state.status === 'playing') {
        this.updateState({
          status: 'paused',
          isPlaying: false,
        });
      }
    });

    el.addEventListener('waiting', () => {
      if (deckId !== this.activeDeck) return;
      if (this.state.status === 'playing' || this.state.status === 'loading') {
        this.updateState({
          status: 'buffering',
          isBuffering: true,
        });
      }
    });

    el.addEventListener('stalled', () => {
      if (deckId !== this.activeDeck) return;
      if (this.state.isPlaying) {
        this.updateState({
          status: 'buffering',
          isBuffering: true,
        });
      }
    });

    el.addEventListener('progress', () => {
      if (deckId !== this.activeDeck) return;
      let bufferedEndSec = 0;
      if (el.buffered && el.buffered.length > 0) {
        bufferedEndSec = el.buffered.end(el.buffered.length - 1);
      }
      this.updateState({ bufferedEndSec });
    });

    el.addEventListener('timeupdate', () => {
      if (deckId !== this.activeDeck) return;
      const current = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : this.state.durationSec;

      // Enforce A-B repeat loop boundary cleanly without tearing down audio graph
      if (shouldTriggerAbLoop(this.abLoop, current) && this.abLoop.pointASec !== null) {
        try {
          el.currentTime = this.abLoop.pointASec;
          this.updateState({ currentTimeSec: this.abLoop.pointASec });
          return;
        } catch {
          // Ignore seek rejection on unseekable streams
        }
      }

      // Smooth equal-power crossfade handoff with atomic deck swap when standby deck is preloaded & crossfade > 0
      if (
        this.crossfadeSec > 0 &&
        this.preloadedTrackId &&
        this.preloadedTrackObj &&
        this.state.trackId &&
        this.crossfadeTriggeredForTrackId !== this.state.trackId &&
        duration > this.crossfadeSec + 2 &&
        duration - current <= this.crossfadeSec
      ) {
        const standbyEl = this.graph.ensureDeckElement(this.standbyDeck);
        if (standbyEl && standbyEl.src && standbyEl.readyState >= 2) {
          const oldDeck = this.activeDeck;
          const newDeck = this.standbyDeck;
          const nextTrk = this.preloadedTrackObj;
          const handedOffSourceType = this.preloadedSourceType;

          this.crossfadeTriggeredForTrackId = this.state.trackId;
          this.graph.setDeckGain(newDeck, 0);
          standbyEl.playbackRate = this.state.playbackRate;
          void standbyEl.play().catch(() => {});
          this.graph.crossfadeDecksEqualPower(oldDeck, newDeck, this.crossfadeSec);

          this.activeDeck = newDeck;
          this.standbyDeck = oldDeck;
          this.preloadedTrackId = null;
          this.preloadedTrackObj = null;
          this.trackEndNotifiedForId = null;
          this.bindDeckEvents(this.activeDeck);

          const fadeMs = Math.max(150, Math.round(this.crossfadeSec * 1000));
          this.clearCrossfadeTimer();
          if (typeof window !== 'undefined') {
            this.crossfadeCleanupTimer = window.setTimeout(() => {
              this.crossfadeCleanupTimer = null;
              if (this.standbyDeck === oldDeck) {
                const fadingEl = this.graph.ensureDeckElement(oldDeck);
                if (fadingEl && !fadingEl.paused) {
                  fadingEl.pause();
                }
                this.graph.setDeckGain(oldDeck, 0);
              }
            }, fadeMs);
          }

          const nextProps = this.buildAudioProperties(nextTrk, handedOffSourceType, true);
          this.updateState({
            status: 'playing',
            trackId: nextTrk.id,
            currentTimeSec: 0,
            durationSec:
              Number.isFinite(standbyEl.duration) && standbyEl.duration > 0
                ? standbyEl.duration
                : nextTrk.durationSec,
            bufferedEndSec: 0,
            sourceType: handedOffSourceType,
            isPlaying: true,
            isLoading: false,
            isBuffering: false,
            isSeekable: Boolean(standbyEl.seekable && standbyEl.seekable.length > 0),
            audioProperties: nextProps,
            error: null,
          });
          this.onCrossfadeTransitionCallback?.(nextTrk);
          return;
        }
      }

      this.updateState({ currentTimeSec: current, durationSec: duration });
    });

    el.addEventListener('ended', () => {
      if (deckId !== this.activeDeck) return;
      if (this.trackEndNotifiedForId === this.state.trackId && this.state.status === 'ended') {
        return;
      }
      this.trackEndNotifiedForId = this.state.trackId;
      this.updateState({
        status: 'ended',
        isPlaying: false,
        isBuffering: false,
        currentTimeSec: this.state.durationSec,
      });
      this.onTrackEndedCallback?.();
    });

    el.addEventListener('error', () => {
      if (deckId !== this.activeDeck) return;
      const mapped = mapMediaElementError(el.error, this.state.sourceType);
      this.updateState({
        status: 'error',
        isPlaying: false,
        isLoading: false,
        isBuffering: false,
        error: mapped,
      });
    });
  }

  private buildAudioProperties(
    track: Track,
    sourceType: PlaybackEngineState['sourceType'],
    seekable: boolean,
    verified?: Partial<VerifiedTrackAudioProperties>
  ): VerifiedTrackAudioProperties {
    const codec = verified?.codec ?? track.audioMetadata.codec;
    return {
      format: verified?.format ?? codec,
      codec,
      container: verified?.container ?? track.audioMetadata.playbackFormat,
      sampleRateHz: verified?.sampleRateHz ?? track.audioMetadata.sampleRateHz ?? null,
      bitDepth: verified?.bitDepth ?? track.audioMetadata.bitDepthNum ?? null,
      channels: verified?.channels ?? track.audioMetadata.channels ?? null,
      bitrateKbps: verified?.bitrateKbps ?? null,
      fileSizeBytes: verified?.fileSizeBytes ?? null,
      durationSec: verified?.durationSec ?? track.durationSec,
      sourceType,
      isLossless:
        verified?.isLossless ??
        track.audioMetadata.badges.some((b) =>
          ['FLAC', 'WAV', 'ALAC', 'Lossless'].includes(b)
        ),
      verifiedBySignature: Boolean(verified?.verifiedBySignature),
      seekable,
      outputSampleRateHz: this.graph.getAudioContextSampleRate(),
      outputBitDepthLabel: '32-bit float (Browser Web Audio mix)',
      isProcessedThroughEq: this.graph.isEqEnabled(),
      notes: verified?.notes ?? track.audioMetadata.notes,
    };
  }
}

export const audioEngine = new AudioEngine();
