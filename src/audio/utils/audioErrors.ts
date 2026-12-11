import type { AudioErrorCode, AudioPlaybackError } from '../types/audio.types';

export function createAudioError(
  code: AudioErrorCode,
  message: string,
  recoverable = true,
  detail?: string
): AudioPlaybackError {
  return { code, message, recoverable, detail };
}

export function mapMediaElementError(mediaError: MediaError | null | undefined, sourceType: string): AudioPlaybackError {
  if (!mediaError) {
    return createAudioError(
      'UNKNOWN',
      'Unable to play this audio source.',
      true
    );
  }

  switch (mediaError.code) {
    case 1: // MEDIA_ERR_ABORTED
      return createAudioError(
        'NETWORK_ERROR',
        'Audio loading was interrupted before playback started.',
        true,
        mediaError.message || undefined
      );
    case 2: // MEDIA_ERR_NETWORK
      if (sourceType === 'supabase-storage') {
        return createAudioError(
          'NETWORK_ERROR',
          'Network error or expired authorization while streaming audio.',
          true,
          mediaError.message || undefined
        );
      }
      return createAudioError(
        'NETWORK_ERROR',
        'Network interruption prevented loading the audio stream.',
        true,
        mediaError.message || undefined
      );
    case 3: // MEDIA_ERR_DECODE
      return createAudioError(
        'DECODE_ERROR',
        'Failed to decode audio file. The stream may be corrupted or use an unsupported profile.',
        false,
        mediaError.message || undefined
      );
    case 4: // MEDIA_ERR_SRC_NOT_SUPPORTED
      return createAudioError(
        'UNSUPPORTED_CODEC',
        'This audio format or container is not supported by the current browser.',
        false,
        mediaError.message || undefined
      );
    default:
      return createAudioError(
        'UNKNOWN',
        'Playback encountered an unexpected audio error.',
        true,
        mediaError.message || undefined
      );
  }
}

export function mapPlaybackPromiseError(error: unknown): AudioPlaybackError {
  if (error && typeof error === 'object' && 'name' in error) {
    const name = String((error as { name?: unknown }).name ?? '');
    const msg = String((error as { message?: unknown }).message ?? '');
    if (name === 'NotAllowedError') {
      return createAudioError(
        'AUTOPLAY_BLOCKED',
        'Browser autoplay policy blocked playback. Tap Play to start listening.',
        true,
        msg
      );
    }
    if (name === 'NotSupportedError') {
      return createAudioError(
        'UNSUPPORTED_CODEC',
        'Browser does not support decoding this audio format or codec.',
        false,
        msg
      );
    }
    if (name === 'AbortError') {
      return createAudioError(
        'NETWORK_ERROR',
        'Playback request was aborted by a newer track load.',
        true,
        msg
      );
    }
  }
  return createAudioError(
    'UNKNOWN',
    error instanceof Error ? error.message : 'Playback failed to start cleanly.',
    true
  );
}
