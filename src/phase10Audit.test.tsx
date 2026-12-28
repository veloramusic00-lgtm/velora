import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { AudioProcessingGraph } from './audio/processing/AudioProcessingGraph';
import { QueueManager } from './audio/queue/QueueManager';
import { isSafeAudioUrl } from './audio/sources/AudioSourceManager';
import { inspectAudioFile } from './audio/utils/audioMetadata';
import { DEFAULT_APP_SETTINGS } from './context/AppStateContext';
import { signInWithGoogleOAuth } from './lib/supabase/auth';
import * as supabaseClient from './lib/supabase/client';
import { isSafeHttpImageOrApiUrl } from './music/metadata/utils/metadataValidator';
import { executeCatalogueSearch } from './music/search/MusicSearchEngine';
import { InternetArchiveAudioProvider } from './music/sources/providers/InternetArchiveAudioProvider';
import type { Track } from './types/velora';

function buildTrack(id: string, overrides: Partial<Track> = {}): Track {
  return {
    id,
    title: `Track ${id}`,
    artistId: 'art-1',
    artistName: 'Test Artist',
    albumId: 'alb-1',
    albumTitle: 'Test Album',
    durationSec: 180,
    artworkUrl: '/artwork/ambient-synth.jpg',
    genreIds: ['ambient'],
    language: 'English',
    releaseYear: 2025,
    waveformPeaks: [],
    sourceKind: 'remote-url',
    audioMetadata: {
      codec: 'FLAC',
      bitDepth: '16-bit',
      sampleRate: '44.1 kHz',
      bitrate: '900 kbps',
      fileSize: '20 MB',
      audioSource: 'Open Archive',
      playbackFormat: 'FLAC',
      isDemonstration: false,
      badges: ['FLAC', 'Lossless'],
    },
    ...overrides,
  };
}

describe('VELORA Phase 10 Production Engineering & Audit Suite', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps QueueManager shuffle peek and advanceNext deterministic and bypasses Repeat One on manual skip', () => {
    const q = new QueueManager();
    q.playTrack('t1', ['t1', 't2', 't3', 't4', 't5']);
    q.setShuffle(true);

    const peekA = q.peekNextTrackId();
    const peekB = q.peekNextTrackId();
    expect(peekA).toBeTruthy();
    expect(peekA).toBe(peekB);

    const stepped = q.advanceNext(false);
    expect(stepped.nextTrackId).toBe(peekA);

    q.setRepeat('one');
    const autoRepeat = q.advanceNext(false);
    expect(autoRepeat.nextTrackId).toBe(stepped.nextTrackId);

    const manualSkip = q.advanceNext(true);
    expect(manualSkip.nextTrackId).not.toBe(stepped.nextTrackId);
  });

  it('forces EQ bypass in browser-standard backend and restores EQ gains when returning to browser-webaudio', () => {
    const makeParam = (initial = 0) => ({
      value: initial,
      setValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      setValueCurveAtTime: vi.fn(),
    });
    const makeNode = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    class MockAudioContext {
      currentTime = 0;
      sampleRate = 48000;
      state = 'running';
      destination = makeNode();
      createGain = () => ({ ...makeNode(), gain: makeParam(1) });
      createBiquadFilter = () => ({
        ...makeNode(),
        type: 'peaking',
        frequency: makeParam(1000),
        Q: makeParam(1),
        gain: makeParam(0),
      });
      createDynamicsCompressor = () => ({
        ...makeNode(),
        threshold: makeParam(-1),
        knee: makeParam(0),
        ratio: makeParam(12),
        attack: makeParam(0.002),
        release: makeParam(0.1),
      });
      createAnalyser = () => ({
        ...makeNode(),
        fftSize: 2048,
        smoothingTimeConstant: 0.8,
        frequencyBinCount: 1024,
        getByteFrequencyData: vi.fn(),
        getFloatTimeDomainData: vi.fn(),
      });
      close = vi.fn().mockResolvedValue(undefined);
    }
    vi.stubGlobal('AudioContext', MockAudioContext);

    const graph = new AudioProcessingGraph();
    graph.applyEqualizer(true, [4, 2, 0, 0, 0, 0, 0, 0, 1, 3]);
    expect(graph.isEqEnabled()).toBe(true);

    graph.setBackendId('browser-standard');
    expect(graph.isEqEnabled()).toBe(false);

    graph.setBackendId('browser-webaudio');
    expect(graph.isEqEnabled()).toBe(true);
    graph.destroy();
  });

  it('rejects protocol-relative //evil.com URLs across audio, metadata, and OAuth helpers', async () => {
    expect(isSafeAudioUrl('//evil.example/audio.mp3')).toBe(false);
    expect(isSafeHttpImageOrApiUrl('//evil.example/art.jpg')).toBe(false);
    expect(isSafeHttpImageOrApiUrl('https://velora.veloramusic00.workers.dev/cover.jpg')).toBe(true);

    const oauthSpy = vi.fn().mockResolvedValue({ data: { url: 'https://accounts.google.com/o' }, error: null });
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue({
      auth: { signInWithOAuth: oauthSpy },
    } as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>);

    await signInWithGoogleOAuth('//evil.example/phish');
    expect(oauthSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo: `${window.location.origin}/auth/callback?next=%2Fhome`,
        }),
      })
    );
  });

  it('matches tracks by ISRC in MusicSearchEngine and escapes Lucene operators in InternetArchive queries', async () => {
    const trk = buildTrack('trk-isrc', { isrc: 'USRC17607839', title: 'Ambient Pulse' });
    const searchBundle = executeCatalogueSearch('USRC17607839', {
      tracks: [trk],
      artists: [],
      albums: [],
      genres: [],
      playlists: [],
    });
    expect(searchBundle.songs[0]?.track.id).toBe('trk-isrc');

    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ response: { docs: [] } }), { status: 200 })
    );

    const ia = new InternetArchiveAudioProvider({ fetchFn: mockFetch as unknown as typeof fetch });
    await ia.search('jazz + (live) "night"');
    const requestedUrl = decodeURIComponent(String((mockFetch.mock.calls[0] as unknown[] | undefined)?.[0] ?? ''));
    expect(requestedUrl).toContain('\\"night\\"');
    expect(requestedUrl).toContain('\\+');
  });

  it('verifies MP3 binary frame signatures beyond 256 KB ID3v2 artwork and detects WebM EBML containers', async () => {
    // ID3v2.3 header with syncsafe tag body size 270000 (> 262144 bytes)
    const id3Size = 270000;
    const totalSize = 10 + id3Size + 8;
    const mp3Buf = new Uint8Array(totalSize);
    mp3Buf[0] = 0x49; // I
    mp3Buf[1] = 0x44; // D
    mp3Buf[2] = 0x33; // 3
    mp3Buf[3] = 0x03;
    mp3Buf[4] = 0x00;
    mp3Buf[6] = (id3Size >>> 21) & 0x7f;
    mp3Buf[7] = (id3Size >>> 14) & 0x7f;
    mp3Buf[8] = (id3Size >>> 7) & 0x7f;
    mp3Buf[9] = id3Size & 0x7f;
    // MPEG-1 Layer III frame sync right after ID3v2 body
    const frameOffset = 10 + id3Size;
    mp3Buf[frameOffset] = 0xff;
    mp3Buf[frameOffset + 1] = 0xfb;
    mp3Buf[frameOffset + 2] = 0x90;

    const mp3File = new File([mp3Buf], 'big-cover.mp3', { type: 'audio/mpeg' });
    const mp3Props = await inspectAudioFile(mp3File);
    expect(mp3Props.codec).toBe('MP3');
    expect(mp3Props.verifiedBySignature).toBe(true);

    const webmBuf = new Uint8Array(32);
    webmBuf[0] = 0x1a;
    webmBuf[1] = 0x45;
    webmBuf[2] = 0xdf;
    webmBuf[3] = 0xa3;
    'webm'.split('').forEach((c, i) => {
      webmBuf[10 + i] = c.charCodeAt(0);
    });
    const webmFile = new File([webmBuf], 'stream.webm', { type: 'audio/webm' });
    const webmProps = await inspectAudioFile(webmFile);
    expect(webmProps.verifiedBySignature).toBe(true);
    expect(webmProps.container.toLowerCase()).toContain('webm');
  });

  it('filters HomePage sections when selecting DiscoveryFilters pills', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.localStorage.setItem(
      'velora_settings_v1',
      JSON.stringify({
        ...DEFAULT_APP_SETTINGS,
        general: { ...DEFAULT_APP_SETTINGS.general, demoOfflineMode: true },
      })
    );
    window.history.pushState({}, '', '/home');
    render(<App />);

    expect(await screen.findByText('Trending Open Music')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Playlists' }));

    await waitFor(() => {
      expect(screen.queryByText('Trending Open Music')).not.toBeInTheDocument();
    });
  });

  it('starts universal search automatically and displays its offline status inline', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.localStorage.setItem(
      'velora_settings_v1',
      JSON.stringify({
        ...DEFAULT_APP_SETTINGS,
        general: { ...DEFAULT_APP_SETTINGS.general, demoOfflineMode: true },
      })
    );
    window.history.pushState({}, '', '/search');
    render(<App />);

    const searchInput = await screen.findByRole('searchbox', { name: /What do you want to listen to/i });
    fireEvent.change(searchInput, { target: { value: 'nonexistentxyz999' } });

    expect(await screen.findByRole('alert')).toHaveTextContent(/Offline mode is enabled/i);
    expect(screen.queryByRole('button', { name: /Search MusicBrainz & Open Audio/i })).not.toBeInTheDocument();
  });

  it('requires confirmation before deleting a user playlist and hides edit controls for another user playlist', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.localStorage.setItem(
      'velora_playlists_v1',
      JSON.stringify([
        {
          id: 'pl-own',
          title: 'Owned Guest Playlist',
          description: 'Local',
          creatorName: 'Listener',
          category: 'User',
          artworkUrl: '/artwork/ambient-synth.jpg',
          trackIds: [],
          isSystem: false,
        },
        {
          id: 'pl-cloud-other',
          title: 'Other Owner Playlist',
          description: 'Cloud owned',
          creatorName: 'Someone Else',
          category: 'User',
          userId: 'user-other-123',
          artworkUrl: '/artwork/ambient-synth.jpg',
          trackIds: [],
          isSystem: false,
        },
      ])
    );

    window.history.pushState({}, '', '/playlist/pl-cloud-other');
    const viewA = render(<App />);
    expect(await screen.findByText('Other Owner Playlist')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    viewA.unmount();

    window.history.pushState({}, '', '/playlist/pl-own');
    render(<App />);
    expect(await screen.findByText('Owned Guest Playlist')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent(/Delete Owned Guest Playlist permanently/i);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Playlist' }));

    await waitFor(() => {
      expect(window.location.pathname).toBe('/library');
    });
  });

  it('requires confirmation dialog before clearing search history from SettingsPage', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.localStorage.setItem('velora_recent_searches_v1', JSON.stringify(['ambient']));
    window.history.pushState({}, '', '/settings');
    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: 'Privacy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear Search History' }));

    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent(/Remove all saved recent search queries/i);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Clear' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(JSON.parse(window.localStorage.getItem('velora_recent_searches_v1') || '[]')).toEqual([]);
    });
  });
});
