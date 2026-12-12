import { describe, expect, it } from 'vitest';
import { inspectAudioFile } from '../utils/audioMetadata';
import { AudioQualityAnalyzer } from '../../music/quality/AudioQualityAnalyzer';
import { LocalImporterService } from '../../music/importer/LocalImporterService';

describe('conservative audio metadata evidence', () => {
  it('does not treat an MP4 ALAC marker as verified codec or lossless evidence', async () => {
    const bytes = new Uint8Array(96);
    bytes.set(new TextEncoder().encode('ftypM4A '), 4);
    bytes.set(new TextEncoder().encode('alac'), 48);
    const file = new File([bytes], 'claim.m4a', { type: 'audio/mp4' });

    const parsed = await inspectAudioFile(file);
    expect(parsed.container).toBe('MP4 / M4A');
    expect(parsed.codec).toBe('ALAC marker (unverified)');
    expect(parsed.verifiedBySignature).toBe(false);
    expect(parsed.sampleRateHz).toBeNull();
    expect(parsed.bitDepth).toBeNull();

    const report = await new AudioQualityAnalyzer().analyzeFile(file);
    expect(report.isLossless).toBe(false);
    expect(report.qualityTier).toBe('unknown');
  });

  it('keeps unavailable local metadata unknown instead of filling guessed values', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'unknown.webm', {
      type: 'audio/webm',
    });
    const { imported } = await new LocalImporterService().importFiles({
      files: [file],
      existingTracks: [],
    });

    expect(imported[0]?.track).toMatchObject({
      language: 'Unknown',
      releaseYear: 0,
      durationSec: 0,
    });
    expect(imported[0]?.track.audioMetadata).toMatchObject({
      codec: 'Unknown',
      sampleRate: 'Unknown',
      bitDepth: 'Unknown',
      bitrate: 'Unknown',
      verifiedBySignature: false,
    });
  });
});
