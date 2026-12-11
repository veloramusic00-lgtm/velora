import type { CodecCapabilityInfo, PriorityAudioFormat } from '../types/audio.types';

const PRIORITY_CODEC_PROBES: Array<{
  format: PriorityAudioFormat;
  mime: string;
  altMimes?: string[];
  isLossless: boolean;
}> = [
  { format: 'FLAC', mime: 'audio/flac', altMimes: ['audio/x-flac'], isLossless: true },
  { format: 'WAV', mime: 'audio/wav; codecs="1"', altMimes: ['audio/wav', 'audio/wave'], isLossless: true },
  { format: 'ALAC', mime: 'audio/mp4; codecs="alac"', isLossless: true },
  { format: 'MP3', mime: 'audio/mpeg', isLossless: false },
  { format: 'AAC', mime: 'audio/aac', altMimes: ['audio/mp4; codecs="mp4a.40.2"'], isLossless: false },
  { format: 'M4A', mime: 'audio/mp4; codecs="mp4a.40.2"', altMimes: ['audio/x-m4a'], isLossless: false },
  { format: 'OGG', mime: 'audio/ogg; codecs="vorbis"', altMimes: ['audio/ogg'], isLossless: false },
  { format: 'Opus', mime: 'audio/ogg; codecs="opus"', altMimes: ['audio/webm; codecs="opus"'], isLossless: false },
];

export function probeCodecCapabilities(): CodecCapabilityInfo[] {
  if (typeof document === 'undefined') {
    return PRIORITY_CODEC_PROBES.map((item) => ({
      format: item.format,
      mime: item.mime,
      nativeSupport: 'unsupported',
      isLossless: item.isLossless,
    }));
  }

  const audio = document.createElement('audio');
  const canPlay = typeof audio.canPlayType === 'function';

  return PRIORITY_CODEC_PROBES.map((item) => {
    if (!canPlay) {
      return {
        format: item.format,
        mime: item.mime,
        nativeSupport: 'unsupported',
        isLossless: item.isLossless,
      };
    }

    const candidates = [item.mime, ...(item.altMimes ?? [])];
    let best: 'probably' | 'maybe' | 'unsupported' = 'unsupported';

    for (const mime of candidates) {
      const res = audio.canPlayType(mime);
      if (res === 'probably') {
        best = 'probably';
        break;
      }
      if (res === 'maybe' && best === 'unsupported') {
        best = 'maybe';
      }
    }

    return {
      format: item.format,
      mime: item.mime,
      nativeSupport: best,
      isLossless: item.isLossless,
    };
  });
}

export function isCodecLikelyPlayable(format: string, codecs: CodecCapabilityInfo[]): boolean {
  const upper = format.toUpperCase();
  const matched = codecs.find((c) => c.format.toUpperCase() === upper);
  if (!matched) return true; // Defer unfamiliar formats to media element attempt
  return matched.nativeSupport !== 'unsupported';
}
