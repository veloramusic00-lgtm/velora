import { describe, expect, it } from 'vitest';
import { validateAudioStreamHeaders } from './streamValidation';

describe('audio stream response validation', () => {
  it('accepts valid HTTP 200 and 206 audio responses with Range metadata', () => {
    const res206 = validateAudioStreamHeaders(
      206,
      new Headers({
        'content-type': 'audio/flac',
        'content-length': '1024',
        'accept-ranges': 'bytes',
        'content-range': 'bytes 0-1023/4096',
      })
    );
    expect(res206).toMatchObject({
      ok: true,
      status: 206,
      isPartialContent: true,
      seekableByRange: true,
      contentType: 'audio/flac',
      contentLengthBytes: 1024,
      reason: null,
    });

    const res200 = validateAudioStreamHeaders(
      200,
      new Headers({ 'content-type': 'audio/mpeg; charset=binary', 'content-length': '2048' })
    );
    expect(res200.ok).toBe(true);
    expect(res200.seekableByRange).toBe(false);
  });

  it('rejects HTML/JSON error bodies, zero-byte responses, non-200/206 status, and bad Content-Range', () => {
    expect(
      validateAudioStreamHeaders(200, new Headers({ 'content-type': 'text/html; charset=utf-8' })).ok
    ).toBe(false);
    expect(
      validateAudioStreamHeaders(200, new Headers({ 'content-type': 'application/json' })).ok
    ).toBe(false);
    expect(
      validateAudioStreamHeaders(200, new Headers({ 'content-type': 'audio/flac', 'content-length': '0' })).ok
    ).toBe(false);
    expect(
      validateAudioStreamHeaders(403, new Headers({ 'content-type': 'audio/flac' })).ok
    ).toBe(false);
    expect(
      validateAudioStreamHeaders(
        206,
        new Headers({ 'content-type': 'audio/flac', 'content-range': 'invalid-range' })
      ).ok
    ).toBe(false);
  });
});
