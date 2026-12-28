export type OutputPathStatus = 'reported' | 'unknown';

export interface PlaybackVerificationStages {
  urlReachable: boolean;
  httpResponseValid: boolean;
  metadataLoaded: boolean;
  browserCodecAccepted: boolean;
  playbackInitiated: boolean;
  decodingSuccessful: boolean;
  playbackProgressing: boolean;
  outputPathStatus: OutputPathStatus;
}

export interface MediaElementEventSnapshot {
  event:
    | 'loadedmetadata'
    | 'loadeddata'
    | 'canplay'
    | 'play'
    | 'playing'
    | 'pause'
    | 'waiting'
    | 'stalled'
    | 'timeupdate'
    | 'seeking'
    | 'seeked'
    | 'ended'
    | 'error';
  currentTimeSec: number;
  recordedAtMs: number;
}

export function createInitialVerificationStages(
  overrides: Partial<PlaybackVerificationStages> = {}
): PlaybackVerificationStages {
  return {
    urlReachable: false,
    httpResponseValid: false,
    metadataLoaded: false,
    browserCodecAccepted: false,
    playbackInitiated: false,
    decodingSuccessful: false,
    playbackProgressing: false,
    outputPathStatus: 'unknown',
    ...overrides,
  };
}

/**
 * Advances the 8-stage real playback verification model strictly from observed events.
 * HTTP 200/206 alone never sets `playbackInitiated`, `decodingSuccessful`, or `playbackProgressing`.
 */
export function applyMediaVerificationEvent(
  stages: PlaybackVerificationStages,
  snapshot: MediaElementEventSnapshot,
  previousTimeSec = 0
): PlaybackVerificationStages {
  switch (snapshot.event) {
    case 'loadedmetadata':
      return { ...stages, metadataLoaded: true };
    case 'loadeddata':
    case 'canplay':
      return { ...stages, metadataLoaded: true, browserCodecAccepted: true };
    case 'play':
      return { ...stages, playbackInitiated: true };
    case 'playing':
      return { ...stages, playbackInitiated: true, decodingSuccessful: true };
    case 'timeupdate':
      if (snapshot.currentTimeSec > previousTimeSec + 0.05) {
        return {
          ...stages,
          playbackInitiated: true,
          decodingSuccessful: true,
          playbackProgressing: true,
        };
      }
      return stages;
    default:
      return stages;
  }
}

export function isFullPlaybackVerified(stages: PlaybackVerificationStages): boolean {
  return (
    stages.metadataLoaded &&
    stages.browserCodecAccepted &&
    stages.playbackInitiated &&
    stages.decodingSuccessful &&
    stages.playbackProgressing
  );
}

/**
 * Detects real playback stalls by tracking whether `currentTime` advances while playing.
 * Event-driven; callers feed media `timeupdate` timestamps without aggressive polling.
 */
export class PlaybackStallMonitor {
  private lastTimeSec = 0;
  private lastProgressMs = 0;
  private readonly stallThresholdMs: number;

  constructor(stallThresholdMs = 8_000) {
    this.stallThresholdMs = Math.max(1_000, stallThresholdMs);
  }

  public reset(currentTimeSec = 0, nowMs = Date.now()): void {
    this.lastTimeSec = Math.max(0, currentTimeSec);
    this.lastProgressMs = nowMs;
  }

  public recordTick(currentTimeSec: number, isPlaying: boolean, nowMs = Date.now()): { stalled: boolean; elapsedSinceProgressMs: number } {
    if (!isPlaying) {
      this.lastTimeSec = Math.max(0, currentTimeSec);
      this.lastProgressMs = nowMs;
      return { stalled: false, elapsedSinceProgressMs: 0 };
    }
    if (currentTimeSec > this.lastTimeSec + 0.05) {
      this.lastTimeSec = currentTimeSec;
      this.lastProgressMs = nowMs;
      return { stalled: false, elapsedSinceProgressMs: 0 };
    }
    const elapsed = Math.max(0, nowMs - this.lastProgressMs);
    return { stalled: elapsed >= this.stallThresholdMs, elapsedSinceProgressMs: elapsed };
  }
}
