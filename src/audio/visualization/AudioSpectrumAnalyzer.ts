import type { VisualizationConfig } from '../types/dsp.types';

export interface SpectrumFrame {
  bins: number[]; // Normalized 0..1 amplitude per display bucket
  peaks: number[]; // Peak-hold 0..1 values
  energy: number; // Overall 0..1 energy level
}

export const DEFAULT_VISUALIZATION_CONFIG: VisualizationConfig = {
  mode: 'bars',
  sensitivity: 1.15,
  smoothing: 0.78,
  showPeakHold: true,
};

export class AudioSpectrumAnalyzer {
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;
  private peakHold: number[] = [];

  public sample(
    analyser: AnalyserNode | null,
    config: VisualizationConfig,
    barCount = 40
  ): SpectrumFrame {
    const safeBars = Math.max(8, Math.min(128, barCount));
    if (this.peakHold.length !== safeBars) {
      this.peakHold = new Array(safeBars).fill(0);
    }

    if (!analyser) {
      this.peakHold = this.peakHold.map((p) => Math.max(0, p * 0.88));
      return {
        bins: new Array(safeBars).fill(0),
        peaks: [...this.peakHold],
        energy: 0,
      };
    }

    const desiredSmoothing = Math.max(0.1, Math.min(0.95, config.smoothing));
    if (Math.abs(analyser.smoothingTimeConstant - desiredSmoothing) > 0.01) {
      analyser.smoothingTimeConstant = desiredSmoothing;
    }

    if (!this.freqBuf || this.freqBuf.length !== analyser.frequencyBinCount) {
      this.freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }

    analyser.getByteFrequencyData(this.freqBuf);

    const bins = new Array<number>(safeBars).fill(0);
    const sensitivity = Math.max(0.4, Math.min(2.8, config.sensitivity));
    const maxUsableBin = Math.max(8, Math.floor(this.freqBuf.length * 0.88));
    let sum = 0;

    // Logarithmic frequency bucketing so bass, mids, and treble map naturally
    for (let i = 0; i < safeBars; i += 1) {
      const startFrac = Math.pow(i / safeBars, 1.45);
      const endFrac = Math.pow((i + 1) / safeBars, 1.45);
      const lo = Math.min(maxUsableBin - 1, Math.floor(startFrac * maxUsableBin));
      const hi = Math.max(lo + 1, Math.min(maxUsableBin, Math.ceil(endFrac * maxUsableBin)));

      let bucketMax = 0;
      for (let b = lo; b < hi; b += 1) {
        const val = this.freqBuf[b] ?? 0;
        if (val > bucketMax) bucketMax = val;
      }

      const norm = Math.min(1, (bucketMax / 255) * sensitivity);
      bins[i] = norm;
      sum += norm;

      if (norm >= this.peakHold[i]) {
        this.peakHold[i] = norm;
      } else {
        this.peakHold[i] = Math.max(norm, this.peakHold[i] - 0.014);
      }
    }

    return {
      bins,
      peaks: config.showPeakHold ? [...this.peakHold] : bins,
      energy: Math.min(1, sum / safeBars),
    };
  }

  public resetPeaks(): void {
    this.peakHold.fill(0);
  }
}
