import type { EqualizerBandFreq } from '../../types/velora';

export const EQ_BANDS: { freqLabel: EqualizerBandFreq; hz: number }[] = [
  { freqLabel: '31 Hz', hz: 31 },
  { freqLabel: '62 Hz', hz: 62 },
  { freqLabel: '125 Hz', hz: 125 },
  { freqLabel: '250 Hz', hz: 250 },
  { freqLabel: '500 Hz', hz: 500 },
  { freqLabel: '1 kHz', hz: 1000 },
  { freqLabel: '2 kHz', hz: 2000 },
  { freqLabel: '4 kHz', hz: 4000 },
  { freqLabel: '8 kHz', hz: 8000 },
  { freqLabel: '16 kHz', hz: 16000 },
];

export class EqualizerProcessor {
  private readonly ctx: AudioContext;
  private readonly inputGain: GainNode;
  private readonly wetGain: GainNode;
  private readonly bypassGain: GainNode;
  private readonly outputNode: GainNode;
  private readonly filters: BiquadFilterNode[] = [];
  private enabled = false;
  private currentGains: number[] = EQ_BANDS.map(() => 0);

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.inputGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.bypassGain = ctx.createGain();
    this.outputNode = ctx.createGain();

    this.filters = EQ_BANDS.map((band, index) => {
      const filter = ctx.createBiquadFilter();
      filter.type = index === 0 ? 'lowshelf' : index === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = band.hz;
      filter.Q.value = 1.1;
      filter.gain.value = 0;
      return filter;
    });

    // Dry bypass branch
    this.inputGain.connect(this.bypassGain);
    this.bypassGain.connect(this.outputNode);

    // Wet 10-band EQ branch
    this.inputGain.connect(this.filters[0]);
    for (let i = 0; i < this.filters.length - 1; i++) {
      this.filters[i].connect(this.filters[i + 1]);
    }
    this.filters[this.filters.length - 1].connect(this.wetGain);
    this.wetGain.connect(this.outputNode);

    // Default to true bypass
    this.bypassGain.gain.value = 1;
    this.wetGain.gain.value = 0;
  }

  public get input(): AudioNode {
    return this.inputGain;
  }

  public get output(): AudioNode {
    return this.outputNode;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getGains(): number[] {
    return [...this.currentGains];
  }

  public apply(enabled: boolean, gains: number[]): void {
    this.enabled = enabled;
    const now = this.ctx.currentTime;

    this.filters.forEach((filter, idx) => {
      const raw = gains[idx] ?? 0;
      const clamped = Math.max(-12, Math.min(12, Number.isFinite(raw) ? raw : 0));
      this.currentGains[idx] = clamped;
      filter.gain.setTargetAtTime(enabled ? clamped : 0, now, 0.025);
    });

    // Smooth click-free bypass vs processed transition
    this.wetGain.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.02);
    this.bypassGain.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.02);
  }

  public destroy(): void {
    try {
      this.inputGain.disconnect();
      this.bypassGain.disconnect();
      this.wetGain.disconnect();
      this.outputNode.disconnect();
      this.filters.forEach((f) => f.disconnect());
    } catch {
      // Ignore already disconnected nodes
    }
  }
}
