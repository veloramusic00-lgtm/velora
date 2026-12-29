import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { DEFAULT_APP_SETTINGS } from './context/AppStateContext';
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

describe('VELORA usability pass', () => {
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

  it('shows playable match actions honestly and provides Retry on external search failure', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    vi.spyOn(musicBrainzProvider, 'searchRecordings').mockResolvedValue([]);
    vi.spyOn(theAudioDBProvider, 'searchTracks').mockResolvedValue([]);

    const emptyMetrics = {
      cacheHit: false,
      totalLatencyMs: 1,
      firstResultLatencyMs: 1,
      providerStartLatencyMs: {},
      mergeLatencyMs: 0,
    };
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
        metrics: emptyMetrics,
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

    // Trigger tab filtering: Playable Matches should hide when viewing Albums tab
    fireEvent.click(screen.getByRole('tab', { name: /Albums/i }));
    expect(screen.queryByText('Downloadable Track')).not.toBeInTheDocument();

    // Switch back and verify Retry button appears on provider error
    fireEvent.click(screen.getByRole('tab', { name: /All/i }));
    searchSpy.mockRejectedValueOnce(new Error('Network down'));
    searchSpy.mockResolvedValueOnce({
      results: [],
      providerNotes: [],
      providerLatencyMs: {},
      metrics: emptyMetrics,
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
    expect(localNav).toBeInTheDocument();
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
    // Clicking Continue with blank local name proceeds smoothly as guest
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    expect(screen.getByRole('heading', { name: 'Listening Preferences' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Audio Setup/i }));
    expect(screen.getByRole('button', { name: /Flat \(Recommended\)/i })).toBeInTheDocument();
  });
});
