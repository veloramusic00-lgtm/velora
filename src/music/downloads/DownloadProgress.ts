export class DownloadSpeedEstimator {
  private lastTimeMs = 0;
  private lastBytes = 0;
  private emaBytesPerSec = 0;

  public sample(bytesReceived: number, totalBytes: number | null, nowMs = Date.now()): {
    speedBytesPerSec: number;
    etaSeconds: number | null;
    progressPct: number;
  } {
    if (this.lastTimeMs === 0) {
      this.lastTimeMs = nowMs;
      this.lastBytes = bytesReceived;
    } else {
      const dtSec = Math.max(0.05, (nowMs - this.lastTimeMs) / 1000);
      const deltaBytes = Math.max(0, bytesReceived - this.lastBytes);
      const instant = deltaBytes / dtSec;
      this.emaBytesPerSec =
        this.emaBytesPerSec === 0 ? instant : 0.35 * instant + 0.65 * this.emaBytesPerSec;
      this.lastTimeMs = nowMs;
      this.lastBytes = bytesReceived;
    }

    const speed = Math.round(this.emaBytesPerSec);
    const remainingBytes = totalBytes && totalBytes > bytesReceived ? totalBytes - bytesReceived : null;
    const etaSeconds =
      remainingBytes !== null && speed > 0 ? Math.max(1, Math.round(remainingBytes / speed)) : null;

    const progressPct =
      totalBytes && totalBytes > 0
        ? Math.min(99, Math.round((bytesReceived / totalBytes) * 100))
        : bytesReceived > 0
          ? 50
          : 0;

    return { speedBytesPerSec: speed, etaSeconds, progressPct };
  }
}

export function formatTransferSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  if (bytesPerSec < 1024) return `${bytesPerSec} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function formatEta(etaSeconds: number | null): string {
  if (etaSeconds === null || !Number.isFinite(etaSeconds) || etaSeconds <= 0) return '—';
  if (etaSeconds < 60) return `${etaSeconds}s`;
  const mins = Math.floor(etaSeconds / 60);
  const secs = etaSeconds % 60;
  return `${mins}m ${secs}s`;
}
