import type { ParametricBand, ParametricFilterType } from '../types/dsp.types';
import { EQ_BANDS } from '../processing/EqualizerProcessor';

export interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, db / 20);
}

export function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) return -120;
  return 20 * Math.log10(linear);
}

export function clampParametricBand(
  band: ParametricBand,
  sampleRateHz = 48000
): ParametricBand {
  const maxSafeFreq = Math.max(1000, Math.min(20000, sampleRateHz * 0.45));
  return {
    ...band,
    frequencyHz: Math.max(20, Math.min(maxSafeFreq, Number.isFinite(band.frequencyHz) ? band.frequencyHz : 1000)),
    gainDb: Math.max(-18, Math.min(18, Number.isFinite(band.gainDb) ? band.gainDb : 0)),
    q: Math.max(0.1, Math.min(20, Number.isFinite(band.q) ? band.q : 1.0)),
  };
}

/**
 * Computes normalized RBJ Audio EQ Cookbook second-order IIR biquad coefficients (a0 = 1).
 */
export function computeBiquadCoefficients(
  type: ParametricFilterType,
  frequencyHz: number,
  qFactor: number,
  gainDb: number,
  sampleRateHz = 48000
): BiquadCoefficients {
  const fs = Math.max(8000, sampleRateHz);
  const f0 = Math.max(20, Math.min(fs * 0.45, Number.isFinite(frequencyHz) ? frequencyHz : 1000));
  const Q = Math.max(0.1, Math.min(20, Number.isFinite(qFactor) ? qFactor : 1.0));
  const gain = Math.max(-18, Math.min(18, Number.isFinite(gainDb) ? gainDb : 0));

  const A = Math.pow(10, gain / 40);
  const w0 = (2 * Math.PI * f0) / fs;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Q);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  switch (type) {
    case 'peaking': {
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
      break;
    }
    case 'lowshelf': {
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
      b2 = A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = -2 * (A - 1 + (A + 1) * cosW0);
      a2 = A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha;
      break;
    }
    case 'highshelf': {
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
      b2 = A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = 2 * (A - 1 - (A + 1) * cosW0);
      a2 = A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha;
      break;
    }
    case 'lowpass': {
      b0 = (1 - cosW0) / 2;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'highpass': {
      b0 = (1 + cosW0) / 2;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'notch': {
      b0 = 1;
      b1 = -2 * cosW0;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'bandpass': {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
  }

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

/**
 * Checks pole stability (|poles| < 1 via Jury criterion: a2 < 1 and |a1| < 1 + a2).
 */
export function isBiquadStable(c: BiquadCoefficients): boolean {
  if (
    !Number.isFinite(c.b0) ||
    !Number.isFinite(c.b1) ||
    !Number.isFinite(c.b2) ||
    !Number.isFinite(c.a1) ||
    !Number.isFinite(c.a2)
  ) {
    return false;
  }
  return c.a2 < 1 && Math.abs(c.a1) < 1 + c.a2;
}

/**
 * Evaluates exact complex transfer magnitude |H(e^{jw})| in decibels at frequencyHz.
 */
export function evaluateBiquadMagnitudeDb(
  coeffs: BiquadCoefficients,
  frequencyHz: number,
  sampleRateHz = 48000
): number {
  const w = (2 * Math.PI * frequencyHz) / Math.max(8000, sampleRateHz);
  const cos1 = Math.cos(w);
  const cos2 = Math.cos(2 * w);
  const sin1 = Math.sin(w);
  const sin2 = Math.sin(2 * w);

  const numRe = coeffs.b0 + coeffs.b1 * cos1 + coeffs.b2 * cos2;
  const numIm = -coeffs.b1 * sin1 - coeffs.b2 * sin2;
  const denRe = 1 + coeffs.a1 * cos1 + coeffs.a2 * cos2;
  const denIm = -coeffs.a1 * sin1 - coeffs.a2 * sin2;

  const numMagSq = numRe * numRe + numIm * numIm;
  const denMagSq = Math.max(1e-12, denRe * denRe + denIm * denIm);
  const mag = Math.sqrt(numMagSq / denMagSq);
  return Math.max(-48, Math.min(24, linearToDbfs(mag)));
}

export interface FrequencyResponsePoint {
  hz: number;
  db: number;
}

export function computeCombinedFrequencyResponse(params: {
  sampleRateHz?: number;
  graphicEnabled: boolean;
  graphicGainsDb: number[];
  parametricEnabled: boolean;
  parametricBands: ParametricBand[];
  preampDb: number;
  pointCount?: number;
}): FrequencyResponsePoint[] {
  const fs = params.sampleRateHz ?? 48000;
  const count = Math.max(16, params.pointCount ?? 64);

  const activeFilters: BiquadCoefficients[] = [];
  if (params.graphicEnabled) {
    EQ_BANDS.forEach((b, idx) => {
      const gain = params.graphicGainsDb[idx] ?? 0;
      if (Math.abs(gain) > 0.01) {
        const type: ParametricFilterType =
          idx === 0 ? 'lowshelf' : idx === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
        activeFilters.push(computeBiquadCoefficients(type, b.hz, 1.1, gain, fs));
      }
    });
  }

  if (params.parametricEnabled) {
    for (const band of params.parametricBands) {
      if (!band.enabled) continue;
      const safe = clampParametricBand(band, fs);
      activeFilters.push(
        computeBiquadCoefficients(safe.type, safe.frequencyHz, safe.q, safe.gainDb, fs)
      );
    }
  }

  const points: FrequencyResponsePoint[] = [];
  const minLog = Math.log10(20);
  const maxLog = Math.log10(20000);
  const baseDb = params.graphicEnabled || params.parametricEnabled ? params.preampDb : 0;

  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const hz = Math.pow(10, minLog + t * (maxLog - minLog));
    let db = baseDb;
    for (const coeff of activeFilters) {
      db += evaluateBiquadMagnitudeDb(coeff, hz, fs);
    }
    points.push({
      hz: Math.round(hz),
      db: Number(Math.max(-36, Math.min(24, db)).toFixed(2)),
    });
  }
  return points;
}
