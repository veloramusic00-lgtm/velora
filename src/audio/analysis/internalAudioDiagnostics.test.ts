import { describe, expect, it } from 'vitest';
import {
  buildInternalAudioDiagnosticsReport,
  redactSensitiveDiagnosticFields,
  sanitizeDiagnosticUrl,
} from './internalAudioDiagnostics';

describe('internalAudioDiagnostics privacy', () => {
  it('strips tokens, query strings, and credentials from URLs and nested objects', () => {
    expect(
      sanitizeDiagnosticUrl('https://storage.example/private/song.flac?token=SECRET&sig=XYZ')
    ).toBe('https://storage.example/private/song.flac');
    expect(sanitizeDiagnosticUrl('blob:https://app.example/12345')).toBe('blob:[redacted]');

    const redacted = redactSensitiveDiagnosticFields({
      provider: 'navidrome',
      authorization: 'Bearer abc123',
      nested: { apiKey: 'secret-key', password: 'pw', safe: 'ok' },
    });
    expect(redacted.authorization).toBe('[redacted]');
    expect(redacted.nested.apiKey).toBe('[redacted]');
    expect(redacted.nested.password).toBe('[redacted]');
    expect(redacted.nested.safe).toBe('ok');
  });

  it('builds a sanitized report with bitPerfectOutput honestly false', () => {
    const report = buildInternalAudioDiagnosticsReport({
      selectedCandidate: {
        id: 'c1',
        trackId: 't1',
        providerId: 'internet-archive',
        providerLabel: 'Internet Archive',
        sourceType: 'remote-url',
        streamUrl: 'https://archive.org/download/item/song.flac?token=SUPERSECRET',
        requiresCors: true,
        title: 'Song',
        artistName: 'Artist',
        license: {
          ownershipClass: 'public-domain',
          licenseName: 'CC0',
          downloadEligible: true,
        },
        available: true,
      },
      fallbackHistory: [
        {
          type: 'source-failure',
          trackId: 't1',
          detail: 'Failed Bearer SECRET123 at https://private.example/track?sig=HIDDEN',
          recordedAtMs: Date.now(),
        },
      ],
      providerHealth: [],
    });

    expect(report.bitPerfectOutput).toBe(false);
    expect(report.selectedSource?.sanitizedOrigin).toBe('https://archive.org/download/item/song.flac');
    expect(JSON.stringify(report)).not.toContain('SUPERSECRET');
    expect(JSON.stringify(report)).not.toContain('SECRET123');
    expect(JSON.stringify(report)).not.toContain('HIDDEN');
  });
});
