const MAX_WAVEFORM_CACHE_ENTRIES = 64;

export interface DecodedWaveformResult {
  peaks: number[];
  fromRealDecode: boolean;
}

class WaveformCacheManager {
  private readonly cache = new Map<string, number[]>();

  public get(cacheKey: string): number[] | null {
    return this.cache.get(cacheKey) ?? null;
  }

  public set(cacheKey: string, peaks: number[]): void {
    if (this.cache.size >= MAX_WAVEFORM_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(cacheKey, peaks);
  }

  public computePeaksFromBuffer(audioBuffer: AudioBuffer, bucketCount = 64): number[] {
    const channels = Math.max(1, audioBuffer.numberOfChannels);
    const length = audioBuffer.length;
    if (length === 0) return new Array(bucketCount).fill(0.2);

    const chanData = audioBuffer.getChannelData(0);
    const rightData = channels > 1 ? audioBuffer.getChannelData(1) : null;
    const step = Math.max(1, Math.floor(length / bucketCount));
    const sampleStride = Math.max(1, Math.floor(step / 48));
    const peaks: number[] = [];

    for (let i = 0; i < bucketCount; i += 1) {
      const start = i * step;
      const end = Math.min(length, start + step);
      let maxAmp = 0;
      for (let s = start; s < end; s += sampleStride) {
        const l = Math.abs(chanData[s] ?? 0);
        const r = rightData ? Math.abs(rightData[s] ?? 0) : l;
        const val = Math.max(l, r);
        if (val > maxAmp) maxAmp = val;
      }
      peaks.push(Number(Math.max(0.08, Math.min(1, maxAmp)).toFixed(3)));
    }
    return peaks;
  }

  public async extractWaveformForFile(
    cacheKey: string,
    fileOrBlob: Blob,
    bucketCount = 64
  ): Promise<DecodedWaveformResult | null> {
    const cached = this.get(cacheKey);
    if (cached) {
      return { peaks: cached, fromRealDecode: true };
    }

    // Avoid decoding massive >60MB raw WAV/FLAC blobs purely for preview bars
    if (fileOrBlob.size <= 0 || fileOrBlob.size > 60 * 1024 * 1024) {
      return null;
    }
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const OfflineCtx =
      typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null;

    try {
      const arrayBuf = await fileOrBlob.arrayBuffer();
      const ctx = OfflineCtx ? new OfflineCtx(1, 44100, 44100) : new AudioCtx();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const peaks = this.computePeaksFromBuffer(decoded, bucketCount);
      this.set(cacheKey, peaks);
      if ('close' in ctx && typeof ctx.close === 'function') {
        void ctx.close().catch(() => {});
      }
      return { peaks, fromRealDecode: true };
    } catch {
      return null;
    }
  }
}

export const waveformAnalyzer = new WaveformCacheManager();
