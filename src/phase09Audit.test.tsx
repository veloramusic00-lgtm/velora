import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { DEFAULT_APP_SETTINGS } from './context/AppStateContext';
import { ALBUMS, ARTISTS, GENRES, INITIAL_PLAYLISTS, TRACKS } from './data/catalog';
import * as supabaseClient from './lib/supabase/client';
import { MusicBrainzProvider } from './music/metadata/providers/MusicBrainzProvider';
import { AudiusAudioProvider } from './music/sources/providers/AudiusAudioProvider';
import type { Track } from './types/velora';

describe('VELORA Phase 09 Zero-Demo & Functional Repair Suite', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('ships zero fabricated demo catalog items, playlists, or fake user defaults', async () => {
    expect(ARTISTS).toEqual([]);
    expect(ALBUMS).toEqual([]);
    expect(TRACKS).toEqual([]);
    expect(INITIAL_PLAYLISTS).toEqual([]);
    expect(GENRES.length).toBe(7);

    expect(DEFAULT_APP_SETTINGS.appearance.theme).toBe('spotify-android');

    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/profile');
    render(<App />);
    expect(await screen.findByText('Listener')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Alexander|alexiao|Budiarti|Fock fest/i);
  });

  it('defaults SettingsPage to General with zero demo labels and persists Offline Mode toggle', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/settings');
    render(<App />);

    const generalTab = screen.getByRole('tab', { name: 'General' });
    expect(generalTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Offline Mode/i)).toBeInTheDocument();

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/Demo Account|Demonstration Only|Frontend prototype|Alexiao|Fock fest/i);

    const offlineCheckbox = screen.getByRole('checkbox', { name: /Offline Mode/i }) as HTMLInputElement;
    expect(offlineCheckbox.checked).toBe(false);
    fireEvent.click(offlineCheckbox);
    await waitFor(() => {
      expect(offlineCheckbox.checked).toBe(true);
    });
  });

  it('merges Audio Control Centre EQ/Presets tabs and highlights Active only on the selected backend', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/audio');
    render(<App />);

    const tabs = screen.getAllByRole('tab').map((el) => el.textContent);
    expect(tabs).toEqual([
      'Equalizer & Presets',
      'Parametric EQ',
      'Visualizer',
      'Playback & DSP',
      'Output Devices',
      'DAC Information',
      'Preference Test',
    ]);

    fireEvent.click(screen.getByRole('tab', { name: 'Playback & DSP' }));
    const activeBadges = screen.getAllByText('Active');
    expect(activeBadges.length).toBe(1);
  });

  it('renders clean Not Found states on missing Artist, Album, and Track IDs instead of index [0] fallbacks', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');

    window.history.pushState({}, '', '/artist/missing-artist');
    const aView = render(<App />);
    expect(await screen.findByText(/Artist Profile Not Found/i)).toBeInTheDocument();
    aView.unmount();

    window.history.pushState({}, '', '/album/missing-album');
    const alView = render(<App />);
    expect(await screen.findByText(/Album Not Found/i)).toBeInTheDocument();
    alView.unmount();

    window.history.pushState({}, '', '/track/missing-track');
    render(<App />);
    expect(await screen.findByText(/Track Not Found/i)).toBeInTheDocument();
  });

  it('highlights only the exact matching DesktopSidebar destination when query parameters differ', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/library?tab=albums');
    render(<App />);

    const sidebar = screen.getByRole('complementary', { name: /Primary sidebar/i });
    const links = Array.from(sidebar.querySelectorAll('a[aria-current="page"]')).map((el) => el.textContent?.trim());
    expect(links).toEqual(['Albums']);
  });

  it('opens HomeHeader Activity & Notifications dialog cleanly with zero fake notifications', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/home');
    render(<App />);

    const notifBtn = await screen.findByRole('button', { name: 'Activity and notifications' });
    fireEvent.click(notifBtn);

    expect(await screen.findByText('Activity & Notifications')).toBeInTheDocument();
    expect(screen.getByText(/No recent activity yet/i)).toBeInTheDocument();
  });

  it('routes MusicBrainz requests through Supabase metadata-proxy when configured without custom fetch override', async () => {
    const invokeSpy = vi.fn().mockResolvedValue({
      data: {
        recordings: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            title: 'Real Open Recording',
            length: 185000,
            'artist-credit': [{ name: 'Open Artist' }],
          },
        ],
      },
      error: null,
    });
    vi.spyOn(supabaseClient, 'getOptionalSupabaseClient').mockReturnValue({
      functions: { invoke: invokeSpy },
    } as unknown as ReturnType<typeof supabaseClient.getOptionalSupabaseClient>);

    const provider = new MusicBrainzProvider({ minIntervalMs: 1 });
    const results = await provider.searchRecordings({ title: 'Real Open Recording' });

    expect(invokeSpy).toHaveBeenCalledWith('metadata-proxy', {
      body: {
        provider: 'musicbrainz',
        path: expect.stringContaining('/recording?query='),
      },
    });
    expect(results[0]?.title).toBe('Real Open Recording');
  });

  it('strips audius- prefix from externalIdentifier when resolving Audius streams', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            id: 'ZRRBr6',
            title: 'Open Protocol Track',
            duration: 190,
            is_streamable: true,
            user: { name: 'Open Artist' },
          },
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    const provider = new AudiusAudioProvider({ fetchFn: fetchSpy });
    const mockTrack: Track = {
      id: 'audius-ZRRBr6',
      title: 'Open Protocol Track',
      artistId: 'art-open',
      artistName: 'Open Artist',
      albumId: 'alb-open',
      albumTitle: 'Audius Open Protocol Discovery',
      durationSec: 190,
      artworkUrl: '',
      genreIds: [],
      language: 'English',
      releaseYear: 2026,
      waveformPeaks: [],
      sourceKind: 'remote-url',
      externalIdentifier: 'audius-ZRRBr6',
      audioMetadata: {
        codec: 'MP3',
        bitDepth: '16-bit',
        sampleRate: '44.1 kHz',
        bitrate: '320 kbps',
        fileSize: 'Streaming',
        audioSource: 'Audius Open Protocol',
        playbackFormat: 'MP3 Stream',
        channels: 2,
        isDemonstration: false,
        badges: ['MP3'],
      },
    };

    const resolved = await provider.resolveForTrack(mockTrack);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/v1/tracks/ZRRBr6?'),
      expect.any(Object)
    );
    expect(resolved?.trackId).toBe('audius-ZRRBr6');
  });
});
