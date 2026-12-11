import { EqualizerProcessor } from './EqualizerProcessor';

export type DeckId = 'A' | 'B';

interface DeckNodes {
  element: HTMLAudioElement;
  mediaSource: MediaElementAudioSourceNode | null;
  deckGain: GainNode | null;
}

export class AudioProcessingGraph {
  private ctx: AudioContext | null = null;
  private eqProcessor: EqualizerProcessor | null = null;
  private safetyLimiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private decks: Record<DeckId, DeckNodes | null> = { A: null, B: null };
  private activeSinkId = 'default';
  private masterVolume = 0.85;
  private isMuted = false;

  public getAudioContextSampleRate(): number | null {
    return this.ctx?.sampleRate ?? null;
  }

  public getActiveSinkId(): string {
    return this.activeSinkId;
  }

  public isEqEnabled(): boolean {
    return this.eqProcessor?.isEnabled() ?? false;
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
      this.eqProcessor = new EqualizerProcessor(this.ctx);

      this.safetyLimiter = this.ctx.createDynamicsCompressor();
      this.safetyLimiter.threshold.value = -1.5;
      this.safetyLimiter.knee.value = 6;
      this.safetyLimiter.ratio.value = 12;
      this.safetyLimiter.attack.value = 0.002;
      this.safetyLimiter.release.value = 0.15;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.masterVolume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;

      this.eqProcessor.output.connect(this.safetyLimiter);
      this.safetyLimiter.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  public connectDeckToGraph(deckId: DeckId): boolean {
    const deck = this.decks[deckId];
    if (!deck) return false;
    if (!this.ensureContext() || !this.ctx || !this.eqProcessor) return false;

    if (!deck.deckGain) {
      deck.deckGain = this.ctx.createGain();
      deck.deckGain.gain.value = deckId === 'A' ? 1 : 0;
      deck.deckGain.connect(this.eqProcessor.input);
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

  public applyEqualizer(enabled: boolean, gains: number[]): void {
    if (!this.eqProcessor) {
      if (enabled || gains.some((g) => g !== 0)) {
        this.ensureContext();
      }
    }
    this.eqProcessor?.apply(enabled, gains);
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
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    return sum / (data.length * 255);
  }

  public destroy(): void {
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

    try {
      this.safetyLimiter?.disconnect();
      this.masterGain?.disconnect();
      this.analyser?.disconnect();
    } catch {
      // Ignore
    }

    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.safetyLimiter = null;
    this.masterGain = null;
    this.analyser = null;
  }
}
