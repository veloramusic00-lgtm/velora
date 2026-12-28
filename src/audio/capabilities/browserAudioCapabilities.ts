export type BrowserCodecSupportLevel = 'supported' | 'maybe' | 'unsupported' | 'unknown';

export interface BrowserCodecQuery {
  contentType: string;
  channels?: number | null;
  bitrateKbps?: number | null;
  sampleRateHz?: number | null;
}

export interface BrowserCodecCapabilityResult {
  contentType: string;
  support: BrowserCodecSupportLevel;
  method: 'media-capabilities' | 'can-play-type' | 'unavailable';
  smooth?: boolean;
  powerEfficient?: boolean;
  note: string;
}

/**
 * Checks browser audio decoding capability using MediaCapabilities.decodingInfo()
 * with HTMLMediaElement.canPlayType() fallback.
 * Reported support never guarantees playback success (CORS, auth, network, or corrupt data can fail).
 */
export async function checkBrowserAudioCapability(
  query: BrowserCodecQuery,
  env: {
    mediaCapabilities?: {
      decodingInfo?: (config: MediaDecodingConfiguration) => Promise<MediaCapabilitiesDecodingInfo>;
    };
    createAudioElement?: () => { canPlayType?: (type: string) => CanPlayTypeResult };
  } = {}
): Promise<BrowserCodecCapabilityResult> {
  const contentType = query.contentType.trim();
  if (!contentType) {
    return {
      contentType: '',
      support: 'unknown',
      method: 'unavailable',
      note: 'No MIME content type provided for capability check.',
    };
  }

  const mediaCapabilities =
    env.mediaCapabilities ??
    (typeof navigator !== 'undefined' ? navigator.mediaCapabilities : undefined);

  if (mediaCapabilities && typeof mediaCapabilities.decodingInfo === 'function') {
    try {
      const audioConfig: AudioConfiguration = {
        contentType,
        ...(query.channels && query.channels > 0 ? { channels: String(query.channels) } : {}),
        ...(query.bitrateKbps && query.bitrateKbps > 0
          ? { bitrate: Math.round(query.bitrateKbps * 1000) }
          : {}),
        ...(query.sampleRateHz && query.sampleRateHz > 0
          ? { samplerate: Math.round(query.sampleRateHz) }
          : {}),
      };
      const info = await mediaCapabilities.decodingInfo({
        type: 'file',
        audio: audioConfig,
      });
      return {
        contentType,
        support: info.supported ? 'supported' : 'unsupported',
        method: 'media-capabilities',
        smooth: info.smooth,
        powerEfficient: info.powerEfficient,
        note: info.supported
          ? 'Browser reports decoding support via MediaCapabilities (does not guarantee network/CORS/stream validity).'
          : 'Browser reports this codec configuration is unsupported via MediaCapabilities.',
      };
    } catch {
      // Fall through to HTMLMediaElement.canPlayType().
    }
  }

  const createAudio =
    env.createAudioElement ??
    (typeof document !== 'undefined'
      ? () => document.createElement('audio')
      : undefined);

  if (createAudio) {
    try {
      const el = createAudio();
      if (typeof el.canPlayType === 'function') {
        const result = el.canPlayType(contentType);
        const support: BrowserCodecSupportLevel =
          result === 'probably'
            ? 'supported'
            : result === 'maybe'
              ? 'maybe'
              : 'unsupported';
        return {
          contentType,
          support,
          method: 'can-play-type',
          note:
            support === 'supported'
              ? 'Browser reports "probably" via canPlayType (fallback; actual decode still required).'
              : support === 'maybe'
                ? 'Browser reports "maybe" via canPlayType; playback verification is required.'
                : 'Browser reports this MIME type is unsupported via canPlayType.',
        };
      }
    } catch {
      // Fall through to unavailable.
    }
  }

  return {
    contentType,
    support: 'unknown',
    method: 'unavailable',
    note: 'Neither MediaCapabilities nor HTMLMediaElement.canPlayType() is available in this environment.',
  };
}
