import { resolveBackendSelection } from '../backends/AudioBackend';
import { PreampProcessor } from '../dsp/PreampProcessor';
import { dbToLinear } from '../dsp/DspMath';
import {
  DEFAULT_PARAMETRIC_BANDS,
  ParametricEqProcessor,
} from '../equalizer/ParametricEqProcessor';
import { buildEqualPowerCrossfadeCurves } from '../playback/PlaybackEnhancements';
import type {
  AudioBackendId,
  AudioBackendInfo,
  ClippingTelemetry,
  ParametricBand,
  VisualizationConfig,
} from '../types/dsp.types';
import {
  AudioSpectrumAnalyzer,
  DEFAULT_VISUALIZATION_CONFIG,
  type SpectrumFrame,
} from '../visualization/AudioSpectrumAnalyzer';
import { EqualizerProcessor } from './EqualizerProcessor';

export type DeckId = 'A' | 'B';

interface DeckNodes {
  element: HTMLAudioElement;
  mediaSource: MediaElementAudioSourceNode | null;
  deckGain: GainNode | null;
}

export class AudioProcessingGraph {
  private ctx: AudioContext | null = null;
  private replayGainNode: GainNode | null = null;
  private eqProcessor: EqualizerProcessor | null = null;
  private parametricProcessor: ParametricEqProcessor | null = null;
  private preampProcessor: PreampProcessor | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly spectrumAnalyzer = new AudioSpectrumAnalyzer();
  private decks: Record<DeckId, DeckNodes | null> = { A: null, B: null };
  private activeSinkId = 'default';
  private masterVolume = 0.85;
  private isMuted = false;
  private replayGainDb = 0;
  private preampDb = 0;
  private limiterEnabled = true;
  private eqEnabled = false;
  private eqGains: number[] = Array(10).fill(0);
  private parametricEnabled = false;
  private parametricBands: ParametricBand[] = DEFAULT_PARAMETRIC_BANDS;
  private activeBackendId: AudioBackendId = 'browser-webaudio';
  private energyBuffer: Uint8Array<ArrayBuffer> | null = null;
  private htmlFadeTimer: number | null = null;

  public getAudioContextSampleRate(): number | null {
    return this.ctx?.sampleRate ?? null;
  }

  public getActiveSinkId(): string {
    return this.activeSinkId;
  }

  public isEqEnabled(): boolean {
    if (this.activeBackendId === 'browser-standard') return false;
    return this.eqProcessor ? this.eqProcessor.isEnabled() : this.eqEnabled;
  }

  public isParametricEnabled(): boolean {
    if (this.activeBackendId === 'browser-standard') return false;
    return this.parametricProcessor ? this.parametricProcessor.isEnabled() : this.parametricEnabled;
  }

  public getActiveBackendInfo(): AudioBackendInfo {
    return resolveBackendSelection(this.activeBackendId);
  }

  public setBackendId(backendId: AudioBackendId): AudioBackendInfo {
    const resolved = resolveBackendSelection(backendId);
    this.activeBackendId = resolved.id;
    const standardBypass = resolved.id === 'browser-standard';
    if (standardBypass) {
      this.eqProcessor?.apply(false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      this.parametricProcessor?.apply(false, this.parametricBands);
      this.preampProcessor?.applyPreamp(0);
      this.preampProcessor?.setLimiterEnabled(false);
      if (this.replayGainNode && this.ctx) {
        this.replayGainNode.gain.setTargetAtTime(1, this.ctx.currentTime, 0.02);
      }
    } else {
      this.eqProcessor?.apply(this.eqEnabled, this.eqGains);
      this.parametricProcessor?.apply(this.parametricEnabled, this.parametricBands);
      this.preampProcessor?.applyPreamp(this.preampDb);
      this.preampProcessor?.setLimiterEnabled(this.limiterEnabled);
      if (this.replayGainNode && this.ctx) {
        this.replayGainNode.gain.setTargetAtTime(dbToLinear(this.replayGainDb), this.ctx.currentTime, 0.02);
      }
    }
    return resolved;
  }

  public ensureDeckElement(deckId: DeckId): HTMLAudioElement | null {
    if (typeof document === 'undefined') return null;
    const existing = this.decks[deckId];
    if (existing) return existing.element;

    const element = document.createElement('audio');
    element.preload = 'metadata';
    this.decks[deckId] = {
      element,
      mediaSource: null,
      deckGain: null,
    };
    return element;
  }

  public ensureContext(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.replayGainNode = this.ctx.createGain();
      this.replayGainNode.gain.value = dbToLinear(this.replayGainDb);

      this.eqProcessor = new EqualizerProcessor(this.ctx);
      this.parametricProcessor = new ParametricEqProcessor(this.ctx);
      this.parametricProcessor.apply(this.parametricEnabled, this.parametricBands);

      this.preampProcessor = new PreampProcessor(this.ctx);
      this.preampProcessor.applyPreamp(this.preampDb);
      this.preampProcessor.setLimiterEnabled(this.limiterEnabled);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.masterVolume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = DEFAULT_VISUALIZATION_CONFIG.smoothing;

      // Signal pipeline: Deck -> ReplayGain -> EQ -> Parametric -> Preamp+Limiter -> MasterGain -> Analyser -> Destination
      this.replayGainNode.connect(this.eqProcessor.input);
      this.eqProcessor.output.connect(this.parametricProcessor.input);
      this.parametricProcessor.output.connect(this.preampProcessor.input);
      this.preampProcessor.output.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  public connectDeckToGraph(deckId: DeckId): boolean {
    if (this.activeBackendId === 'browser-standard') {
      return false;
    }
    const deck = this.decks[deckId];
    if (!deck) return false;
    if (!this.ensureContext() || !this.ctx || !this.eqProcessor) return false;

    if (!deck.deckGain) {
      deck.deckGain = this.ctx.createGain();
      deck.deckGain.gain.value = deckId === 'A' ? 1 : 0;
      const targetInput = this.replayGainNode ?? this.eqProcessor.input;
      deck.deckGain.connect(targetInput);
    }

    if (!deck.mediaSource) {
      try {
        deck.mediaSource = this.ctx.createMediaElementSource(deck.element);
        deck.mediaSource.connect(deck.deckGain);
      } catch {
        // Fallback: element already has a source attached or runtime restricts it
        return false;
      }
    }
    return true;
  }

  public setDeckGain(deckId: DeckId, value: number, rampSeconds = 0): void {
    const deck = this.decks[deckId];
    const clamped = Math.max(0, Math.min(1, value));
    if (deck?.deckGain && this.ctx) {
      const now = this.ctx.currentTime;
      deck.deckGain.gain.cancelScheduledValues(now);
      if (rampSeconds > 0) {
        deck.deckGain.gain.setValueAtTime(deck.deckGain.gain.value, now);
        deck.deckGain.gain.linearRampToValueAtTime(clamped, now + rampSeconds);
      } else {
        deck.deckGain.gain.setTargetAtTime(clamped, now, 0.015);
      }
      return;
    }

    // Fallback when Web Audio graph isn't connected
    if (deck?.element) {
      deck.element.volume = this.isMuted ? 0 : clamped * this.masterVolume;
    }
  }

  public setMasterVolume(volume: number, muted: boolean): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.isMuted = muted;
    const effective = muted ? 0 : this.masterVolume;

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effective, this.ctx.currentTime, 0.02);
    }

    (['A', 'B'] as DeckId[]).forEach((id) => {
      const deck = this.decks[id];
      if (!deck) return;
      deck.element.muted = muted;
      // Keep element.volume at 1 when Web Audio MediaElementAudioSource is active so masterGain controls it cleanly
      deck.element.volume = deck.mediaSource ? 1 : effective;
    });
  }

  public crossfadeDecksEqualPower(
    fromDeck: DeckId,
    toDeck: DeckId,
    durationSec: number
  ): void {
    this.cancelHtmlFade();
    const dur = Math.max(0.1, durationSec);
    const fromGain = this.decks[fromDeck]?.deckGain;
    const toGain = this.decks[toDeck]?.deckGain;
    if (fromGain && toGain && this.ctx) {
      const now = this.ctx.currentTime;
      const { fadeOut, fadeIn } = buildEqualPowerCrossfadeCurves(32);
      fromGain.gain.cancelScheduledValues(now);
      toGain.gain.cancelScheduledValues(now);
      if (
        typeof fromGain.gain.setValueCurveAtTime === 'function' &&
        typeof toGain.gain.setValueCurveAtTime === 'function'
      ) {
        fromGain.gain.setValueCurveAtTime(fadeOut, now, dur);
        toGain.gain.setValueCurveAtTime(fadeIn, now, dur);
      } else {
        fromGain.gain.setValueAtTime(fromGain.gain.value, now);
        fromGain.gain.linearRampToValueAtTime(0, now + dur);
        toGain.gain.setValueAtTime(0, now);
        toGain.gain.linearRampToValueAtTime(1, now + dur);
      }
      return;
    }

    const fromEl = this.decks[fromDeck]?.element;
    const toEl = this.decks[toDeck]?.element;
    if (typeof window !== 'undefined' && fromEl && toEl) {
      const startMs = Date.now();
      const totalMs = Math.max(100, Math.round(dur * 1000));
      const master = this.isMuted ? 0 : this.masterVolume;
      toEl.volume = 0;
      this.htmlFadeTimer = window.setInterval(() => {
        const progress = Math.min(1, (Date.now() - startMs) / totalMs);
        const theta = progress * (Math.PI / 2);
        fromEl.volume = Math.max(0, Math.min(1, Math.cos(theta) * master));
        toEl.volume = Math.max(0, Math.min(1, Math.sin(theta) * master));
        if (progress >= 1) {
          this.cancelHtmlFade();
        }
      }, 45);
      return;
    }

    this.setDeckGain(fromDeck, 0, dur);
    this.setDeckGain(toDeck, 1, dur);
  }

  private cancelHtmlFade(): void {
    if (this.htmlFadeTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.htmlFadeTimer);
      this.htmlFadeTimer = null;
    }
  }

  public applyReplayGainDb(db: number): void {
    const clamped = Math.max(-18, Math.min(12, Number.isFinite(db) ? db : 0));
    this.replayGainDb = clamped;
    if (this.replayGainNode && this.ctx) {
      this.replayGainNode.gain.setTargetAtTime(dbToLinear(clamped), this.ctx.currentTime, 0.02);
    }
  }

  public applyPreamp(db: number): void {
    const clamped = Math.max(-12, Math.min(12, Number.isFinite(db) ? db : 0));
    this.preampDb = clamped;
    this.preampProcessor?.applyPreamp(clamped);
  }

  public setLimiterEnabled(enabled: boolean): void {
    this.limiterEnabled = Boolean(enabled);
    this.preampProcessor?.setLimiterEnabled(this.limiterEnabled);
  }

  public applyParametricEq(enabled: boolean, bands: ParametricBand[]): void {
    this.parametricEnabled = Boolean(enabled);
    this.parametricBands = bands;
    if (!this.parametricProcessor && (enabled || bands.some((b) => b.enabled && b.gainDb !== 0))) {
      this.ensureContext();
    }
    this.parametricProcessor?.apply(this.parametricEnabled, bands);
  }

  public sampleClippingTelemetry(): ClippingTelemetry {
    if (!this.preampProcessor) {
      return {
        isClipping: false,
        peakLinear: 0,
        peakDbfs: -120,
        clipCount: 0,
        limiterEnabled: this.limiterEnabled,
      };
    }
    return this.preampProcessor.sampleClippingTelemetry();
  }

  public resetClipCounter(): void {
    this.preampProcessor?.resetClipCounter();
  }

  public sampleSpectrum(config: VisualizationConfig, barCount = 40): SpectrumFrame {
    return this.spectrumAnalyzer.sample(this.analyser, config, barCount);
  }

  public applyEqualizer(enabled: boolean, gains: number[]): void {
    this.eqEnabled = Boolean(enabled);
    this.eqGains = [...gains];
    if (this.activeBackendId === 'browser-standard') {
      this.eqProcessor?.apply(false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      return;
    }
    if (!this.eqProcessor) {
      if (enabled || gains.some((g) => g !== 0)) {
        this.ensureContext();
      }
    }
    this.eqProcessor?.apply(this.eqEnabled, this.eqGains);
  }

  public async setOutputDevice(deviceId: string): Promise<{ applied: boolean; reason?: string }> {
    const targetId = deviceId || 'default';
    let applied = false;
    let reason: string | undefined;

    for (const id of ['A', 'B'] as DeckId[]) {
      const el = this.decks[id]?.element as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | undefined;
      if (el && typeof el.setSinkId === 'function') {
        try {
          await el.setSinkId(targetId);
          applied = true;
        } catch (err) {
          reason = err instanceof Error ? err.message : 'Failed to switch output sink on audio element.';
        }
      }
    }

    const ctxWithSink = this.ctx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (ctxWithSink && typeof ctxWithSink.setSinkId === 'function') {
      try {
        await ctxWithSink.setSinkId(targetId);
        applied = true;
      } catch (err) {
        reason = err instanceof Error ? err.message : reason;
      }
    }

    if (applied || targetId === 'default') {
      this.activeSinkId = targetId;
      return { applied: true };
    }

    return {
      applied: false,
      reason: reason ?? 'Browser runtime does not expose setSinkId() output routing.',
    };
  }

  public getEnergyLevel(): number {
    if (!this.analyser) return 0;
    const binCount = this.analyser.frequencyBinCount;
    if (!this.energyBuffer || this.energyBuffer.length !== binCount) {
      this.energyBuffer = new Uint8Array(new ArrayBuffer(binCount));
    }
    this.analyser.getByteFrequencyData(this.energyBuffer);
    let sum = 0;
    for (let i = 0; i < this.energyBuffer.length; i++) sum += this.energyBuffer[i];
    return sum / (this.energyBuffer.length * 255);
  }

  public destroy(): void {
    this.cancelHtmlFade();
    (['A', 'B'] as DeckId[]).forEach((id) => {
      const deck = this.decks[id];
      if (!deck) return;
      try {
        deck.element.pause();
        deck.element.removeAttribute('src');
        deck.element.load();
        deck.mediaSource?.disconnect();
        deck.deckGain?.disconnect();
      } catch {
        // Ignore teardown errors
      }
      this.decks[id] = null;
    });

    this.eqProcessor?.destroy();
    this.eqProcessor = null;
    this.parametricProcessor?.destroy();
    this.parametricProcessor = null;
    this.preampProcessor?.destroy();
    this.preampProcessor = null;

    try {
      this.replayGainNode?.disconnect();
      this.masterGain?.disconnect();
      this.analyser?.disconnect();
    } catch {
      // Ignore
    }

    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.replayGainNode = null;
    this.masterGain = null;
    this.analyser = null;
  }
}
