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
  nativeSetShuffle,
  nativeSetRepeat,
  nativeNext,
  nativePrevious,
  nativeGetState,
  nativeSetPuristMode,
  nativeGetAudioDiagnostics,
  addNativePlaybackListener,
} from './nativePlaybackBridge';
export {
  isNativeAndroidDownloadsAvailable,
  nativeEnqueueDownload,
  nativeGetDownloadTasks,
  nativeRetryDownload,
  nativeCancelDownload,
  nativeRemoveDownload,
  addNativeDownloadListener,
} from './nativeDownloadBridge';
export {
  isNativeAndroidDevicesAvailable,
  nativeGetAudioDevices,
  nativeRequestBluetoothPermission,
} from './nativeDeviceBridge';
