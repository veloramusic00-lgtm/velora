import { describe, expect, it, vi } from 'vitest';
import { AudiusAudioProvider } from './AudiusAudioProvider';
import { InternetArchiveAudioProvider } from './InternetArchiveAudioProvider';
import { JamendoAudioProvider } from './JamendoAudioProvider';

describe('Phase 4 open music catalogue hardening', () => {
  it('Audius respects is_streamable=false and is_downloadable=false and preserves attribution', async () => {
    const provider = new AudiusAudioProvider({
      appName: 'VELORA',
      fetchFn: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: [
                {
                  id: 'aud-unstreamable',
                  title: 'Restricted Track',
                  is_streamable: false,
                  is_downloadable: false,
                  user: { name: 'Indie Creator' },
                },
                {
                  id: 'aud-stream-only',
                  title: 'Stream Only Track',
                  is_streamable: true,
                  is_downloadable: false,
                  user: { name: 'Open Creator' },
                },
              ],
            }),
            { status: 200 }
          )
      ) as typeof fetch,
    });

    const [restricted, streamOnly] = await provider.search('creator', 5);
    expect(restricted.available).toBe(false);
    expect(restricted.streamUrl).toBeNull();
    expect(restricted.downloadUrl).toBeNull();

    expect(streamOnly.available).toBe(true);
    expect(streamOnly.streamUrl).toMatch(/^https:\/\/api\.audius\.co\/v1\/tracks\/aud-stream-only\/stream/);
    expect(streamOnly.downloadUrl).toBeNull();
    expect(streamOnly.quality?.isLossless).toBe(false);
    expect(streamOnly.license.attribution).toBe('Open Creator on Audius');
  });

  it('Internet Archive classifies files using provider format metadata, not extension alone', async () => {
    const provider = new InternetArchiveAudioProvider({
      minIntervalMs: 1,
      fetchFn: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              metadata: {
                identifier: 'ia-misnamed-test',
                title: 'Misnamed Archive Item',
                creator: 'Archive Artist',
                licenseurl: 'https://creativecommons.org/licenses/by/4.0/',
              },
              files: [
                { name: 'actually-mp3.flac', format: 'VBR MP3', size: '3000000', length: '180' },
              ],
            }),
            { status: 200 }
          )
      ) as typeof fetch,
    });

    const item = await provider.resolveIdentifier('ia-misnamed-test');
    expect(item).not.toBeNull();
    expect(item?.quality?.format).toBe('MP3');
    expect(item?.quality?.isLossless).toBe(false);
    expect(item?.availableVersions?.[0]).toMatchObject({
      codec: 'MP3',
      isLossless: false,
      tier: 'lossy',
    });
  });

  it('Jamendo rejects HTTP/unsafe URLs and requires a valid license URL for downloads', async () => {
    const provider = new JamendoAudioProvider({
      fetchFn: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              results: [
                {
                  id: 'jam-http',
                  name: 'Insecure Stream',
                  audio: 'http://insecure.example/stream.mp3',
                  audiodownload_allowed: true,
                  license_ccurl: 'https://creativecommons.org/licenses/by/4.0/',
                },
                {
                  id: 'jam-no-license',
                  name: 'Missing License',
                  audio: 'https://audio.example/stream?format=mp32',
                  audiodownload: 'https://audio.example/dl?format=mp32',
                  audiodownload_allowed: true,
                  _veloraAudioFormat: 'mp32',
                  _veloraDownloadFormat: 'mp32',
                },
              ],
            }),
            { status: 200 }
          )
      ) as typeof fetch,
    });

    const results = await provider.search('test');
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe('jamendo:jam-no-license');
    expect(results[0].downloadUrl).toBeNull();
    expect(results[0].license.downloadEligible).toBe(false);
    expect(results[0].quality?.isLossless).toBe(false);
  });
});
