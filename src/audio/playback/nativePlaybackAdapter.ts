import {
  nativeGetState,
  nativeLoadTrack,
  nativeNext,
  nativePause,
  nativePlay,
  nativePrevious,
  nativeSeek,
  nativeSetVolume,
  nativeStop,
} from '../../platform/nativePlaybackBridge';
import type { NativeTrackPayload } from '../../platform/platform.types';
import { PlaybackOperationGuard } from './playbackStateMachine';
import {
  sanitizeNativeStateEvent,
  type SharedPlaybackEngine,
  type SharedPlaybackStateSnapshot,
} from './sharedPlaybackContract';

export interface NativePlaybackBridgeDeps {
  loadTrack: typeof nativeLoadTrack;
  play: typeof nativePlay;
  pause: typeof nativePause;
  stop: typeof nativeStop;
  seek: typeof nativeSeek;
  next: typeof nativeNext;
  previous: typeof nativePrevious;
  setVolume: typeof nativeSetVolume;
  getState: typeof nativeGetState;
}

const DEFAULT_DEPS: NativePlaybackBridgeDeps = {
  loadTrack: nativeLoadTrack,
  play: nativePlay,
  pause: nativePause,
  stop: nativeStop,
  seek: nativeSeek,
  next: nativeNext,
  previous: nativePrevious,
  setVolume: nativeSetVolume,
  getState: nativeGetState,
};

/**
 * SharedPlaybackEngine adapter for AndroidX Media3 over the Capacitor bridge.
 * Protects against bridge disconnection, invalid payloads, and stale async track loads.
 */
export class NativeMedia3PlaybackAdapter implements SharedPlaybackEngine {
  public readonly platform = 'android-media3' as const;
  private readonly deps: NativePlaybackBridgeDeps;
  private readonly guard = new PlaybackOperationGuard();
  private lastKnownState: SharedPlaybackStateSnapshot | null = null;

  constructor(deps: NativePlaybackBridgeDeps = DEFAULT_DEPS) {
    this.deps = deps;
  }

  public async loadTrack(
    track: NativeTrackPayload,
    options: { positionSec?: number; autoplay?: boolean } = {}
  ): Promise<boolean> {
    const token = this.guard.nextToken();
    try {
      const ok = await this.deps.loadTrack(track, options);
      if (!this.guard.isCurrent(token)) return false;
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  public async play(): Promise<boolean> {
    try {
      return Boolean(await this.deps.play());
    } catch {
      return false;
    }
  }

  public async pause(): Promise<boolean> {
    try {
      return Boolean(await this.deps.pause());
    } catch {
      return false;
    }
  }

  public async seek(positionSec: number): Promise<boolean> {
    if (!Number.isFinite(positionSec) || positionSec < 0) return false;
    try {
      return Boolean(await this.deps.seek(positionSec));
    } catch {
      return false;
    }
  }

  public async next(): Promise<boolean> {
    this.guard.nextToken();
    try {
      return Boolean(await this.deps.next());
    } catch {
      return false;
    }
  }

  public async previous(): Promise<boolean> {
    this.guard.nextToken();
    try {
      return Boolean(await this.deps.previous());
    } catch {
      return false;
    }
  }

  public async setVolume(volume: number): Promise<boolean> {
    if (!Number.isFinite(volume)) return false;
    const clamped = Math.min(1, Math.max(0, volume));
    try {
      return Boolean(await this.deps.setVolume(clamped));
    } catch {
      return false;
    }
  }

  public async getPlaybackState(): Promise<SharedPlaybackStateSnapshot | null> {
    try {
      const raw = await this.deps.getState();
      const clean = sanitizeNativeStateEvent(raw);
      if (clean) this.lastKnownState = clean;
      return clean;
    } catch {
      return null;
    }
  }

  public async getCurrentPosition(): Promise<number> {
    const state = await this.getPlaybackState();
    return state?.positionSec ?? this.lastKnownState?.positionSec ?? 0;
  }

  public async getDuration(): Promise<number> {
    const state = await this.getPlaybackState();
    return state?.durationSec ?? this.lastKnownState?.durationSec ?? 0;
  }

  public async release(): Promise<void> {
    this.guard.invalidate();
    this.lastKnownState = null;
    try {
      await this.deps.stop();
    } catch {
      // Bridge already disconnected.
    }
  }
}
