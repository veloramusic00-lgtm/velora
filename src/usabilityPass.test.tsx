import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { audioEngine } from './audio/core/AudioEngine';
import { ArtworkImage } from './components/ui/ArtworkImage';
import { deriveInitials } from './utils/format';
import { DEFAULT_APP_SETTINGS } from './context/AppStateContext';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { AppStateProvider } from './context/AppStateContext';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ArtworkResolver } from './music/artwork/services/ArtworkResolver';
import { musicBrainzProvider } from './music/metadata/providers/MusicBrainzProvider';
import { theAudioDBProvider } from './music/metadata/providers/TheAudioDBProvider';
import { audioSourceResolver } from './music/sources/services/AudioSourceResolver';
import type { AudioSourceCandidate } from './music/sources/types/source.types';

function makeCandidate(overrides: Partial<AudioSourceCandidate>): AudioSourceCandidate {
  return {
    id: overrides.id ?? 'cand-1',
    trackId: overrides.trackId ?? 'ext-cand-1',
    providerId: overrides.providerId ?? 'audius',
    providerLabel: overrides.providerLabel ?? 'Audius',
    sourceType: 'remote-url',
    streamUrl: overrides.streamUrl ?? 'https://example.com/audio.mp3',
    requiresCors: true,
    title: overrides.title ?? 'Open Horizon',
    artistName: overrides.artistName ?? 'Open Artist',
    durationSec: overrides.durationSec ?? 180,
    license: overrides.license ?? {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      downloadEligible: true,
      offlinePermitted: true,
    },
    available: true,
    ...overrides,
  };
}

const EMPTY_METRICS = {
  cacheHit: false,
  totalLatencyMs: 1,
  firstResultLatencyMs: 1,
  providerStartLatencyMs: {},
  mergeLatencyMs: 0,
};

describe('VELORA usability & one-tap playback pass', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('redirects /acquire to /search preserving query and shows dismissible acquire guide', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.localStorage.setItem(
      'velora_settings_v1',
      JSON.stringify({
        ...DEFAULT_APP_SETTINGS,
        general: { ...DEFAULT_APP_SETTINGS.general, demoOfflineMode: true },
      })
    );
    window.history.pushState({}, '', '/acquire?q=ambient');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Search' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: /What do you want to listen to/i })).toHaveValue('ambient');
    expect(window.location.search).toContain('intent=acquire');

    const guide = screen.getByRole('region', { name: /Find, play, and save music/i });
    expect(guide).toBeInTheDocument();
    expect(guide).toHaveTextContent(/Find, play & save music in one place/i);

    fireEvent.click(screen.getByRole('button', { name: /Dismiss guide/i }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: /Find, play, and save music/i })).not.toBeInTheDocument();
    });
    expect(window.location.search).not.toContain('intent=acquire');
    expect(window.location.search).toContain('q=ambient');
  });

  it('starts playback on the very first Play tap without provider labels or second resolution', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    vi.spyOn(musicBrainzProvider, 'searchRecordings').mockResolvedValue([
      {
        mbid: 'mb-rec-1',
        title: 'Midnight Echo',
        normalizedTitle: 'midnight echo',
        artistName: 'Real Artist',
        primaryArtist: 'Real Artist',
        featuredArtists: [],
        artistCredits: [{ name: 'Real Artist', role: 'primary' }],
        albumTitle: 'Verified Album',
        durationSec: 210,
        isrcs: ['USRC17607839'],
        primaryIsrc: 'USRC17607839',
        genres: [],
        releases: [],
        provider: 'musicbrainz',
        retrievedAtIso: new Date().toISOString(),
        provenance: {},
      },
      {
        mbid: 'mb-rec-unavail',
        title: 'Metadata Only Song',
        normalizedTitle: 'metadata only song',
        artistName: 'Archive Artist',
        primaryArtist: 'Archive Artist',
        featuredArtists: [],
        artistCredits: [{ name: 'Archive Artist', role: 'primary' }],
        durationSec: 190,
        isrcs: [],
        genres: [],
        releases: [],
        provider: 'musicbrainz',
        retrievedAtIso: new Date().toISOString(),
        provenance: {},
      },
    ]);
    vi.spyOn(theAudioDBProvider, 'searchTracks').mockResolvedValue([]);

    const matchedPrimary = makeCandidate({
      id: 'cand-primary',
      trackId: 'ext-primary',
      providerId: 'audius',
      providerLabel: 'Audius',
      title: 'Midnight Echo',
      artistName: 'Real Artist',
      isrc: 'USRC17607839',
      streamUrl: 'https://cdn.example.com/midnight-echo.mp3',
    });
    const matchedAlt = makeCandidate({
      id: 'cand-alt',
      trackId: 'ext-alt',
      providerId: 'internet-archive',
      providerLabel: 'Internet Archive',
      title: 'Midnight Echo',
      artistName: 'Real Artist',
      isrc: 'USRC17607839',
      streamUrl: 'https://archive.example.com/midnight-echo.flac',
    });

    vi.spyOn(audioSourceResolver, 'searchExternalOpenAudio').mockResolvedValue({
      results: [matchedPrimary, matchedAlt],
      providerNotes: [],
      providerLatencyMs: {},
      metrics: EMPTY_METRICS,
    });
    const resolveSpy = vi.spyOn(audioSourceResolver, 'resolveTrack');
    const prepareSpy = vi.spyOn(audioEngine, 'preparePlaybackForUserGesture').mockImplementation(() => {});
    const loadSpy = vi.spyOn(audioEngine, 'loadTrack').mockResolvedValue(true);

    window.history.pushState({}, '', '/search?q=midnight');
    render(<App />);

    expect(await screen.findByText('Midnight Echo')).toBeInTheDocument();
    // Provider names and technical matching badges must stay hidden on ordinary search cards
    expect(screen.queryByText('Audius')).not.toBeInTheDocument();
    expect(screen.queryByText('Internet Archive')).not.toBeInTheDocument();
    expect(screen.queryByText(/Play Stream/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Play Match/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Matched Source/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Internet Archive/i })).not.toBeInTheDocument();

    // Metadata-only item is clearly marked unavailable with no Play button
    expect(screen.getByText('Metadata Only Song')).toBeInTheDocument();
    expect(screen.getByText('No authorized stream')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Play Metadata Only Song/i })).not.toBeInTheDocument();

    // One tap immediately primes user gesture and passes direct candidate URL to AudioEngine
    fireEvent.click(screen.getByRole('button', { name: /Play Midnight Echo by Real Artist/i }));

    expect(prepareSpy).toHaveBeenCalledTimes(1);
    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(loadSpy.mock.calls[0][1]?.directCandidate?.url).toBe('https://cdn.example.com/midnight-echo.mp3');
    expect(loadSpy.mock.calls[0][1]?.autoplay).toBe(true);
    expect(resolveSpy).not.toHaveBeenCalled();

    // Player immediately reflects the selected track after the single tap
    const nowPlayingButtons = await screen.findAllByRole('button', { name: /Open Now Playing for Midnight Echo/i });
    expect(nowPlayingButtons.length).toBeGreaterThan(0);
  });

  it('prevents the stale closure two-tap bug when registerExternalTrack and playTrack are called together', async () => {
    const loadSpy = vi.spyOn(audioEngine, 'loadTrack').mockResolvedValue(true);
    const prepareSpy = vi.spyOn(audioEngine, 'preparePlaybackForUserGesture').mockImplementation(() => {});
    const cand = makeCandidate({
      id: 'cand-sync',
      trackId: 'ext-sync-track',
      title: 'Instant Start',
      streamUrl: 'https://cdn.example.com/instant.mp3',
    });

    function Trigger() {
      const { registerExternalTrack, playTrack, currentTrack } = usePlayer();
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              const trk = registerExternalTrack(cand);
              playTrack(trk.id);
            }}
          >
            Trigger Play
          </button>
          <span data-testid="current-id">{currentTrack?.id ?? 'none'}</span>
        </div>
      );
    }

    render(
      <ThemeProvider>
        <AuthProvider>
          <AppStateProvider>
            <PlayerProvider>
              <Trigger />
            </PlayerProvider>
          </AppStateProvider>
        </AuthProvider>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Play' }));
    expect(screen.getByTestId('current-id')).toHaveTextContent('ext-sync-track');
    expect(prepareSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(loadSpy).toHaveBeenCalledTimes(1));
  });

  it('shows honest download eligibility, tab filtering, and Retry on external search failure', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    vi.spyOn(musicBrainzProvider, 'searchRecordings').mockResolvedValue([]);
    vi.spyOn(theAudioDBProvider, 'searchTracks').mockResolvedValue([]);

    const searchSpy = vi
      .spyOn(audioSourceResolver, 'searchExternalOpenAudio')
      .mockResolvedValueOnce({
        results: [
          makeCandidate({
            id: 'cand-dl',
            trackId: 'ext-dl',
            title: 'Downloadable Track',
            license: {
              ownershipClass: 'open-license',
              licenseName: 'CC BY 4.0',
              downloadEligible: true,
              offlinePermitted: true,
            },
          }),
          makeCandidate({
            id: 'cand-stream',
            trackId: 'ext-stream',
            title: 'Stream Only Track',
            license: {
              ownershipClass: 'licensed-stream',
              licenseName: 'Stream Only',
              downloadEligible: false,
              offlinePermitted: false,
            },
          }),
        ],
        providerNotes: [],
        providerLatencyMs: {},
        metrics: EMPTY_METRICS,
      });

    window.history.pushState({}, '', '/search?q=horizon');
    render(<App />);

    expect(await screen.findByText('Downloadable Track')).toBeInTheDocument();
    expect(screen.getByText('Stream Only Track')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Save Downloadable Track offline/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Stream Only Track offline/i })).not.toBeInTheDocument();
    expect(screen.getByText('Stream only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Downloadable Track to liked songs/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Downloadable Track to playlist/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Track info and rights for Downloadable Track/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Albums/i }));
    expect(screen.queryByText('Downloadable Track')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /All/i }));
    searchSpy.mockRejectedValueOnce(new Error('Network down'));
    searchSpy.mockResolvedValueOnce({
      results: [],
      providerNotes: [],
      providerLatencyMs: {},
      metrics: EMPTY_METRICS,
    });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'retryme' } });

    const retryBtn = await screen.findByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);
    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(3));
  });

  it('connects Local Music, Downloads, and My Cloud Music with AddMusicNav and plain copy', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');

    window.history.pushState({}, '', '/local-music');
    const localRender = render(<App />);
    const localNav = screen.getByRole('navigation', { name: /Add and manage music/i });
    expect(within(localNav).getByRole('link', { name: /Local Files/i })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: 'Browser Local Audio & Folder Importer' })).toBeInTheDocument();
    expect(screen.queryByText(/&amp;/)).not.toBeInTheDocument();
    expect(screen.getByText(/never deletes or overwrites your original files/i)).toBeInTheDocument();
    localRender.unmount();

    window.history.pushState({}, '', '/downloads');
    const dlRender = render(<App />);
    const dlNav = screen.getByRole('navigation', { name: /Add and manage music/i });
    expect(within(dlNav).getByRole('link', { name: /^Downloads$/i })).toHaveAttribute('aria-current', 'page');
    dlRender.unmount();

    window.history.pushState({}, '', '/library?tab=music');
    const libRender = render(<App />);
    const libNav = screen.getByRole('navigation', { name: /Add and manage music/i });
    expect(within(libNav).getByRole('link', { name: /My Cloud Music/i })).toHaveAttribute('aria-current', 'page');
    libRender.unmount();
  });

  it('uses clean neutral placeholders instead of stock fallback artwork and lazy-loads real images', () => {
    const resolver = new ArtworkResolver();
    const fallback = resolver.buildFallbackRecord({ releaseMbid: 'missing-rel' });
    expect(fallback.primaryUrl).toBe('');
    expect(fallback.thumbUrl).toBe('');
    expect(fallback.isFallback).toBe(true);

    expect(deriveInitials('Midnight Echo')).toBe('ME');
    const { rerender } = render(<ArtworkImage src="" alt="Midnight Echo" initials="ME" />);
    expect(screen.getByRole('img', { name: 'Midnight Echo' })).toHaveTextContent('ME');

    rerender(<ArtworkImage src="https://coverartarchive.org/release/abc/front-250" alt="Real Cover" />);
    expect(screen.getByRole('img', { name: 'Real Cover' })).toHaveAttribute('loading', 'lazy');
  });

  it('provides actionable empty states on Library and smooth guest continuation on Onboarding', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/library?tab=songs');
    const libRender = render(<App />);
    expect(screen.getByRole('link', { name: /Find Open Music/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Import Local Files/i })).toBeInTheDocument();
    libRender.unmount();

    window.localStorage.clear();
    window.history.pushState({}, '', '/onboarding');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^Start$/i }));
    expect(screen.getByRole('heading', { name: 'Get Started' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    expect(screen.getByRole('heading', { name: 'Listening Preferences' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Audio Setup/i }));
    expect(screen.getByRole('button', { name: /Flat \(Recommended\)/i })).toBeInTheDocument();
  });
});
