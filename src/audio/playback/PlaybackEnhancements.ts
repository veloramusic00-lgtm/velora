import type { AbRepeatLoop } from '../types/dsp.types';

export const PLAYBACK_SPEED_STEPS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0] as const;

export const CROSSFADE_DURATION_OPTIONS = [0, 2, 4, 6, 8, 10, 12] as const;

export function clampCrossfadeDurationSec(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.max(0, Math.min(12, Math.round(seconds)));
}

/**
 * Computes equal-power fade-out & fade-in curves using cos(t*pi/2) and sin(t*pi/2),
 * preserving perceived energy (fadeOut^2 + fadeIn^2 = 1.0) across the overlap.
 */
export function buildEqualPowerCrossfadeCurves(steps = 32): {
  fadeOut: Float32Array;
  fadeIn: Float32Array;
} {
  const count = Math.max(4, steps);
  const fadeOut = new Float32Array(count);
  const fadeIn = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const angle = t * (Math.PI / 2);
    fadeOut[i] = Math.cos(angle);
    fadeIn[i] = Math.sin(angle);
  }
  return { fadeOut, fadeIn };
}

export function setAbPointA(
  loop: AbRepeatLoop,
  currentTimeSec: number,
  durationSec: number
): AbRepeatLoop {
  const safeA = Math.max(0, Math.min(Math.max(0, durationSec - 0.5), currentTimeSec));
  const validExistingB =
    loop.pointBSec !== null && loop.pointBSec > safeA + 0.5 ? loop.pointBSec : null;
  return {
    pointASec: Number(safeA.toFixed(2)),
    pointBSec: validExistingB,
    active: validExistingB !== null,
  };
}

export function setAbPointB(
  loop: AbRepeatLoop,
  currentTimeSec: number,
  durationSec: number
): AbRepeatLoop | null {
  const safeA = loop.pointASec ?? 0;
  const safeB = Math.min(durationSec, currentTimeSec);
  if (safeB <= safeA + 0.25) {
    return null; // Enforce B strictly after A
  }
  return {
    pointASec: Number(safeA.toFixed(2)),
    pointBSec: Number(safeB.toFixed(2)),
    active: true,
  };
}

export function clearAbLoop(): AbRepeatLoop {
  return {
    pointASec: null,
    pointBSec: null,
    active: false,
  };
}

export function shouldTriggerAbLoop(loop: AbRepeatLoop, currentTimeSec: number): boolean {
  return Boolean(
    loop.active &&
      loop.pointASec !== null &&
      loop.pointBSec !== null &&
      loop.pointBSec > loop.pointASec &&
      currentTimeSec >= loop.pointBSec
  );
}
