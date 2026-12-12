export * from './platform.types';
export { detectPlatformRuntime, getCapacitorBridge } from './platformRuntime';
export {
  syncMediaSessionMetadata,
  syncMediaSessionPlaybackState,
  registerMediaSessionHandlers,
  clearMediaSession,
} from './mediaSessionBridge';
export {
  registerOverlayBackInterceptor,
  dispatchPlatformBack,
  useOverlayBackInterceptor,
  useCapacitorHardwareBackListener,
} from './navigationBridge';
export { copyTextToClipboard, shareContent } from './shareBridge';
export {
  isNativeAndroidPlaybackAvailable,
  nativeLoadTrack,
  nativeSetQueue,
  nativeAppendQueue,
  nativePlay,
  nativePause,
  nativeStop,
  nativeSeek,
  nativeSetPlaybackRate,
  nativeSetVolume,
  nativeNext,
  nativePrevious,
  nativeGetState,
  nativeSetPuristMode,
  nativeGetAudioDiagnostics,
  addNativePlaybackListener,
} from './nativePlaybackBridge';
