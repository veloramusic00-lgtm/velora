import type { NativeCapabilityStatus, PlatformRuntimeInfo, PlatformTarget } from './platform.types';

export interface CapacitorGlobalBridge {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    Share?: {
      share?: (options: { title?: string; text?: string; url?: string; dialogTitle?: string }) => Promise<unknown>;
    };
    App?: {
      addListener?: (
        eventName: 'backButton' | 'appUrlOpen',
        listener: (event: { canGoBack?: boolean; url?: string }) => void
      ) => Promise<{ remove: () => Promise<void> | void }> | { remove: () => void };
    };
  };
}

export function getCapacitorBridge(): CapacitorGlobalBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { Capacitor?: CapacitorGlobalBridge }).Capacitor;
  if (!candidate || typeof candidate !== 'object') return null;
  return candidate;
}

export function detectPlatformRuntime(): PlatformRuntimeInfo {
  const cap = getCapacitorBridge();
  const isNative = Boolean(cap?.isNativePlatform?.());
  const nativePlatform = cap?.getPlatform?.()?.toLowerCase();

  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
      Boolean((window.navigator as { standalone?: boolean } | undefined)?.standalone));

  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroidUserAgent = /android/i.test(userAgent);

  let target: PlatformTarget = 'web';
  if (isNative && nativePlatform === 'android') {
    target = 'capacitor-android';
  } else if (isNative && nativePlatform === 'ios') {
    target = 'capacitor-ios';
  } else if (isStandalonePwa) {
    target = 'pwa-standalone';
  }

  const hasMediaSession =
    typeof navigator !== 'undefined' && typeof navigator.mediaSession !== 'undefined';
  const hasWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const hasClipboard =
    typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function';

  const capabilities: NativeCapabilityStatus[] = [
    {
      key: 'mediaSession',
      label: 'MediaSession Lock-Screen Metadata & Controls',
      webStatus: hasMediaSession ? 'supported' : 'unsupported',
      androidTarget: 'AndroidX Media3 MediaSessionService + AVRCP',
      notes: hasMediaSession
        ? 'Browser MediaSession API active for OS notification & headset controls.'
        : 'Navigator MediaSession API unavailable in current runtime.',
    },
    {
      key: 'backgroundPlayback',
      label: 'Uninterrupted Background & Screen-Off Audio',
      webStatus: 'partial',
      androidTarget: 'Native Kotlin Foreground Service + ExoPlayer (Media3)',
      notes: 'Browser audio continues while tab/PWA stays alive; OS may suspend inactive WebViews without a native Foreground Service.',
    },
    {
      key: 'lockScreenControls',
      label: 'Notification Shade & Lock-Screen Transport Controls',
      webStatus: hasMediaSession ? 'supported' : 'unsupported',
      androidTarget: 'MediaStyle Notification + MediaSessionCompat',
      notes: 'Driven by VELORA mediaSessionBridge when browser audio is playing.',
    },
    {
      key: 'audioFocus',
      label: 'Audio Focus & Headset Unplug Handling',
      webStatus: 'partial',
      androidTarget: 'AudioManager AudioFocus + ACTION_AUDIO_BECOMING_NOISY',
      notes: 'Requires native Android audio focus & becoming-noisy BroadcastReceiver once packaged via Capacitor.',
    },
    {
      key: 'hardwareBack',
      label: 'Hardware Back & Overlay Stack Dismissal',
      webStatus: 'supported',
      androidTarget: '@capacitor/app backButton listener -> dispatchPlatformBack()',
      notes: 'VELORA navigationBridge routes modal/overlay back dismissal cleanly across Escape, history, and Capacitor.',
    },
    {
      key: 'nativeShare',
      label: 'System Share Sheet',
      webStatus: hasWebShare || hasClipboard ? 'supported' : 'unsupported',
      androidTarget: '@capacitor/share Android Intent Chooser',
      notes: hasWebShare
        ? 'Native Web Share API active with clipboard fallback.'
        : 'Clipboard share fallback active.',
    },
    {
      key: 'filesystemDownloads',
      label: 'Offline Audio Vault & File Storage',
      webStatus: 'supported',
      androidTarget: '@capacitor/filesystem App-Scoped Private Storage + SHA-256',
      notes: 'Browser IndexedDB vault active; Capacitor build adds native filesystem capacity outside browser quota limits.',
    },
    {
      key: 'deepLinks',
      label: 'Deep Links & OAuth Callback Routing',
      webStatus: 'supported',
      androidTarget: 'Android App Links (assetlinks.json) + Custom Scheme Callback',
      notes: 'Cloudflare Workers SPA handles HTTPS routes; Android App Links bind velora custom/domain routes.',
    },
  ];

  const platformVersionNote = isNative
    ? `Capacitor shell (${nativePlatform ?? 'native'})`
    : isStandalonePwa
      ? 'Standalone PWA shell'
      : isAndroidUserAgent
        ? 'Android Mobile Web browser'
        : 'Desktop / Standard Web browser';

  return {
    target,
    isNativeShell: isNative,
    isAndroidUserAgent,
    isStandalonePwa,
    hasMediaSession,
    hasWebShare,
    hasClipboard,
    capacitorAvailable: Boolean(cap),
    platformVersionNote,
    capabilities,
  };
}
