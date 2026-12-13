export type ConversionOutputFormat =
  | 'flac'
  | 'wav'
  | 'mp3'
  | 'aac'
  | 'm4a'
  | 'opus';

export interface ConversionJob {
  id: string;
  fileName: string;
  outputFormat: ConversionOutputFormat;
  state: 'queued' | 'running' | 'paused' | 'interrupted' | 'completed' | 'cancelled' | 'failed';
  progressPct: number;
  outputSizeBytes: number | null;
  convertedLossy: boolean;
  sourceCodec: string;
  error: string | null;
  createdAtIso: string;
  completedAtIso: string | null;
}
