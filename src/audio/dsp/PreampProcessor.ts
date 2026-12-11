import type { ClippingTelemetry } from '../types/dsp.types';
import { dbToLinear, linearToDbfs } from './DspMath';

export class PreampProcessor {
  private readonly ctx: AudioContext;
  private readonly preampGain: GainNode;
  private readonly dryBranch: GainNode;
  private readonly wetBranch: GainNode;
  private readonly limiterNode: DynamicsCompressorNode;
  private readonly outputNode: GainNode;
  private readonly peakAnalyser: AnalyserNode;
  private readonly timeDomainBuf: Float32Array<ArrayBuffer>;

  private preampDb = 0;
  private limiterEnabled = true;
  private clipCount = 0;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.preampGain = ctx.createGain();
    this.dryBranch = ctx.createGain();
    this.wetBranch = ctx.createGain();
    this.outputNode = ctx.createGain();

    this.limiterNode = ctx.createDynamicsCompressor();
    this.limiterNode.threshold.value = -1.2;
    this.limiterNode.knee.value = 3;
    this.limiterNode.ratio.value = 16;
    this.limiterNode.attack.value = 0.0015;
    this.limiterNode.release.value = 0.12;

    this.peakAnalyser = ctx.createAnalyser();
    this.peakAnalyser.fftSize = 256;
    this.timeDomainBuf = new Float32Array(new ArrayBuffer(this.peakAnalyser.fftSize * 4));

    // Preamp -> optional limiter or direct branch -> output + peak monitor
    this.preampGain.connect(this.dryBranch);
    this.dryBranch.connect(this.outputNode);

    this.preampGain.connect(this.limiterNode);
    this.limiterNode.connect(this.wetBranch);
    this.wetBranch.connect(this.outputNode);

    this.outputNode.connect(this.peakAnalyser);

    this.preampGain.gain.value = 1;
    this.dryBranch.gain.value = 0;
    this.wetBranch.gain.value = 1;
  }

  public get input(): AudioNode {
    return this.preampGain;
  }

  public get output(): AudioNode {
    return this.outputNode;
  }

  public getPreampDb(): number {
    return this.preampDb;
  }

  public isLimiterEnabled(): boolean {
    return this.limiterEnabled;
  }

  public applyPreamp(db: number): void {
    const clamped = Math.max(-12, Math.min(12, Number.isFinite(db) ? db : 0));
    this.preampDb = clamped;
    const linear = dbToLinear(clamped);
    this.preampGain.gain.setTargetAtTime(linear, this.ctx.currentTime, 0.02);
  }

  public setLimiterEnabled(enabled: boolean): void {
    this.limiterEnabled = Boolean(enabled);
    const now = this.ctx.currentTime;
    this.wetBranch.gain.setTargetAtTime(this.limiterEnabled ? 1 : 0, now, 0.02);
    this.dryBranch.gain.setTargetAtTime(this.limiterEnabled ? 0 : 1, now, 0.02);
  }

  public resetClipCounter(): void {
    this.clipCount = 0;
  }

  public sampleClippingTelemetry(): ClippingTelemetry {
    this.peakAnalyser.getFloatTimeDomainData(this.timeDomainBuf);
    let maxAbs = 0;
    for (let i = 0; i < this.timeDomainBuf.length; i += 1) {
      const a = Math.abs(this.timeDomainBuf[i]);
      if (a > maxAbs) maxAbs = a;
    }
    const isClipping = maxAbs >= 0.99;
    if (isClipping) {
      this.clipCount += 1;
    }
    return {
      isClipping,
      peakLinear: Number(maxAbs.toFixed(4)),
      peakDbfs: Number(linearToDbfs(maxAbs).toFixed(1)),
      clipCount: this.clipCount,
      limiterEnabled: this.limiterEnabled,
    };
  }

  public destroy(): void {
    try {
      this.preampGain.disconnect();
      this.dryBranch.disconnect();
      this.wetBranch.disconnect();
      this.limiterNode.disconnect();
      this.outputNode.disconnect();
      this.peakAnalyser.disconnect();
    } catch {
      // Ignore already torn-down nodes
    }
  }
}
