import { clampParametricBand } from '../dsp/DspMath';
import type { ParametricBand } from '../types/dsp.types';

export const DEFAULT_PARAMETRIC_BANDS: ParametricBand[] = [
  { id: 'peq-1', enabled: false, frequencyHz: 80, gainDb: 0, q: 0.7, type: 'lowshelf' },
  { id: 'peq-2', enabled: false, frequencyHz: 320, gainDb: 0, q: 1.4, type: 'peaking' },
  { id: 'peq-3', enabled: false, frequencyHz: 1200, gainDb: 0, q: 1.4, type: 'peaking' },
  { id: 'peq-4', enabled: false, frequencyHz: 4500, gainDb: 0, q: 1.6, type: 'peaking' },
  { id: 'peq-5', enabled: false, frequencyHz: 12000, gainDb: 0, q: 0.7, type: 'highshelf' },
];

export class ParametricEqProcessor {
  private readonly ctx: AudioContext;
  private readonly inputGain: GainNode;
  private readonly outputGain: GainNode;
  private filterNodes: BiquadFilterNode[] = [];
  private activeBands: ParametricBand[] = [];
  private enabled = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.inputGain = ctx.createGain();
    this.outputGain = ctx.createGain();
    this.inputGain.connect(this.outputGain);
  }

  public get input(): AudioNode {
    return this.inputGain;
  }

  public get output(): AudioNode {
    return this.outputGain;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getActiveBandCount(): number {
    if (!this.enabled) return 0;
    return this.activeBands.filter((b) => b.enabled).length;
  }

  public apply(enabled: boolean, bands: ParametricBand[]): void {
    this.enabled = enabled;
    const sampleRate = this.ctx.sampleRate || 48000;
    const clamped = bands.map((b) => clampParametricBand(b, sampleRate));
    this.activeBands = clamped;

    const activeOnly = enabled ? clamped.filter((b) => b.enabled) : [];

    // Rebuild filter chain only if band count changed cleanly, else update params smoothly
    if (activeOnly.length !== this.filterNodes.length) {
      try {
        this.inputGain.disconnect();
        this.filterNodes.forEach((n) => n.disconnect());
      } catch {
        // Ignore teardown edge cases
      }

      this.filterNodes = activeOnly.map((band) => {
        const node = this.ctx.createBiquadFilter();
        node.type = band.type;
        node.frequency.value = band.frequencyHz;
        node.Q.value = band.q;
        node.gain.value = band.gainDb;
        return node;
      });

      if (this.filterNodes.length === 0) {
        this.inputGain.connect(this.outputGain);
      } else {
        this.inputGain.connect(this.filterNodes[0]);
        for (let i = 0; i < this.filterNodes.length - 1; i += 1) {
          this.filterNodes[i].connect(this.filterNodes[i + 1]);
        }
        this.filterNodes[this.filterNodes.length - 1].connect(this.outputGain);
      }
      return;
    }

    const now = this.ctx.currentTime;
    activeOnly.forEach((band, idx) => {
      const node = this.filterNodes[idx];
      if (!node) return;
      if (node.type !== band.type) {
        node.type = band.type;
      }
      node.frequency.setTargetAtTime(band.frequencyHz, now, 0.02);
      node.Q.setTargetAtTime(band.q, now, 0.02);
      node.gain.setTargetAtTime(band.gainDb, now, 0.02);
    });
  }

  public destroy(): void {
    try {
      this.inputGain.disconnect();
      this.outputGain.disconnect();
      this.filterNodes.forEach((n) => n.disconnect());
    } catch {
      // Ignore
    }
    this.filterNodes = [];
  }
}
