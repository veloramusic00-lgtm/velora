import { afterEach, describe, expect, it, vi } from 'vitest';
import wranglerRaw from '../../../wrangler.jsonc?raw';
import {
  clearMediaSession,
  detectPlatformRuntime,
  dispatchPlatformBack,
  registerMediaSessionHandlers,
  registerOverlayBackInterceptor,
  shareContent,
  syncMediaSessionMetadata,
  syncMediaSessionPlaybackState,
} from '../index';

const originalMediaSessionDescriptor = Object.getOwnPropertyDescriptor(
  globalThis.navigator,
  'mediaSession'
);
const originalShareDescriptor = Object.getOwnPropertyDescriptor(
  globalThis.navigator,
  'share'
);
const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(
  globalThis.navigator,
  'clipboard'
);
const originalMediaMetadata = (globalThis as { MediaMetadata?: unknown }).MediaMetadata;

function restoreGlobals() {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  if (originalMediaSessionDescriptor) {
    Object.defineProperty(globalThis.navigator, 'mediaSession', originalMediaSessionDescriptor);
  } else {
    delete (globalThis.navigator as unknown as { mediaSession?: unknown }).mediaSession;
  }
  if (originalShareDescriptor) {
    Object.defineProperty(globalThis.navigator, 'share', originalShareDescriptor);
  } else {
    delete (globalThis.navigator as unknown as { share?: unknown }).share;
  }
  if (originalClipboardDescriptor) {
    Object.defineProperty(globalThis.navigator, 'clipboard', originalClipboardDescriptor);
  } else {
    delete (globalThis.navigator as unknown as { clipboard?: unknown }).clipboard;
  }
  if (originalMediaMetadata === undefined) {
    delete (globalThis as { MediaMetadata?: unknown }).MediaMetadata;
  } else {
    (globalThis as { MediaMetadata?: unknown }).MediaMetadata = originalMediaMetadata;
  }
}

describe('Phase 08 Platform & Android Readiness Architecture', () => {
  afterEach(() => {
    restoreGlobals();
    vi.restoreAllMocks();
  });

  it('reports browser runtime vs simulated Capacitor Android runtime honestly', () => {
    const webRuntime = detectPlatformRuntime();
    expect(webRuntime.target).toBe('web');
    expect(webRuntime.isNativeShell).toBe(false);
    const bgCap = webRuntime.capabilities.find((c) => c.key === 'backgroundPlayback');
    const audioFocusCap = webRuntime.capabilities.find((c) => c.key === 'audioFocus');
    expect(bgCap?.webStatus).toBe('partial');
    expect(audioFocusCap?.webStatus).toBe('partial');

    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
    const capRuntime = detectPlatformRuntime();
    expect(capRuntime.target).toBe('capacitor-android');
    expect(capRuntime.isNativeShell).toBe(true);
    expect(capRuntime.capacitorAvailable).toBe(true);
  });

  it('synchronizes MediaSession metadata, position bounds, and action handlers cleanly', () => {
    const handlers = new Map<string, MediaSessionActionHandler | null>();
    const setPositionState = vi.fn();
    const fakeSession = {
      metadata: null as unknown,
      playbackState: 'none' as MediaSessionPlaybackState,
      setActionHandler: vi.fn((action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
        handlers.set(action, fn);
      }),
      setPositionState,
    };

    Object.defineProperty(globalThis.navigator, 'mediaSession', {
      configurable: true,
      value: fakeSession,
    });
    (globalThis as { MediaMetadata?: unknown }).MediaMetadata = class FakeMediaMetadata {
      title: string;
      artist: string;
      album: string;
      artwork: MediaImage[];
      constructor(init: MediaMetadataInit) {
        this.title = init.title ?? '';
        this.artist = init.artist ?? '';
        this.album = init.album ?? '';
        this.artwork = [...(init.artwork ?? [])];
      }
    };

    syncMediaSessionMetadata({
      id: 'trk-1',
      title: 'Midnight Confessions',
      artist: 'Aarav Rao',
      album: 'Nocturne',
      artworkUrl: '/artwork/Midnight_Confessions.svg',
    });

    const meta = fakeSession.metadata as { title: string; artwork: Array<{ src: string }> };
    expect(meta.title).toBe('Midnight Confessions');
    expect(meta.artwork[0]?.src).toMatch(/^http:\/\/localhost(:\d+)?\/artwork\/Midnight_Confessions\.svg$/);

    // Zero duration should not call setPositionState (avoids RangeError)
    syncMediaSessionPlaybackState({
      isPlaying: true,
      playbackStatus: 'playing',
      durationSec: 0,
      positionSec: 5,
      playbackRate: 1,
    });
    expect(fakeSession.playbackState).toBe('playing');
    expect(setPositionState).not.toHaveBeenCalled();

    // Positive duration clamps position safely
    syncMediaSessionPlaybackState({
      isPlaying: false,
      playbackStatus: 'paused',
      durationSec: 180,
      positionSec: 210,
      playbackRate: 1.25,
    });
    expect(fakeSession.playbackState).toBe('paused');
    expect(setPositionState).toHaveBeenCalledWith({
      duration: 180,
      playbackRate: 1.25,
      position: 180,
    });

    const onPlay = vi.fn();
    const onNext = vi.fn();
    const onSeekTo = vi.fn();
    const onSeekForward = vi.fn();
    const unregister = registerMediaSessionHandlers({
      onPlay,
      onNextTrack: onNext,
      onSeekTo,
      onSeekForward,
    });

    handlers.get('play')?.({ action: 'play' });
    handlers.get('nexttrack')?.({ action: 'nexttrack' });
    handlers.get('seekto')?.({ action: 'seekto', seekTime: 42 });
    handlers.get('seekforward')?.({ action: 'seekforward', seekOffset: 15 });
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onSeekTo).toHaveBeenCalledWith(42);
    expect(onSeekForward).toHaveBeenCalledWith(15);

    unregister();
    expect(handlers.get('play')).toBeNull();
    clearMediaSession();
    expect(fakeSession.metadata).toBeNull();
    expect(fakeSession.playbackState).toBe('none');
  });

  it('closes the highest-priority open overlay on platform back dispatch', () => {
    let npOpen = true;
    let menuOpen = true;
    const offNp = registerOverlayBackInterceptor({
      id: 'test-np',
      priority: 10,
      isOpen: () => npOpen,
      close: () => {
        npOpen = false;
      },
    });
    const offMenu = registerOverlayBackInterceptor({
      id: 'test-menu',
      priority: 50,
      isOpen: () => menuOpen,
      close: () => {
        menuOpen = false;
      },
    });

    expect(dispatchPlatformBack()).toBe(true);
    expect(menuOpen).toBe(false);
    expect(npOpen).toBe(true);

    expect(dispatchPlatformBack()).toBe(true);
    expect(npOpen).toBe(false);
    expect(dispatchPlatformBack()).toBe(false);

    offMenu();
    offNp();
  });

  it('routes shareContent across Capacitor native share, Web Share API, and clipboard fallback', async () => {
    const capShare = vi.fn().mockResolvedValue(undefined);
    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        Share: { share: capShare },
      },
    };

    const nativeOutcome = await shareContent({
      title: 'VELORA',
      text: 'Check this track',
      url: 'https://velora.indians.workers.dev/track/1',
    });
    expect(nativeOutcome).toEqual({ method: 'capacitor-share', ok: true });
    expect(capShare).toHaveBeenCalledTimes(1);

    restoreGlobals();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const clipboardOutcome = await shareContent({
      title: 'VELORA',
      url: 'https://velora.indians.workers.dev/album/1',
    });
    expect(clipboardOutcome).toEqual({ method: 'clipboard', ok: true });
    expect(writeText).toHaveBeenCalledWith('https://velora.indians.workers.dev/album/1');
  });

  it('validates Cloudflare Workers Static Assets configuration in wrangler.jsonc', () => {
    const wranglerJson = JSON.parse(wranglerRaw.replace(/^\s*\/\/.*$/gm, ''));
    expect(wranglerJson.name).toBe('velora');
    expect(wranglerJson.assets?.directory).toBe('./dist');
    expect(wranglerJson.assets?.not_found_handling).toBe('single-page-application');
    expect(wranglerJson.observability?.enabled).toBe(true);
    expect(wranglerJson.observability?.traces?.enabled).toBe(true);
  });
});
