import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { TRACKS } from './data/catalog';
import { inferAudioCodecFromFile } from './utils/format';

describe('VELORA Core Application Verification', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts on Onboarding with the crimson-burgundy default theme', () => {
    render(<App />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('velora-crimson');
    expect(screen.getByText(/Discover/i)).toBeInTheDocument();
    expect(screen.getByText(/Music Made/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Skip Intro/i })).toBeInTheDocument();
  });

  it('navigates from Onboarding to Home and filters discovery categories', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Skip Intro/i }));

    expect(screen.getByText(/Hi, Alexander/i)).toBeInTheDocument();
    expect(screen.getByText('Top Trending')).toBeInTheDocument();
    expect(screen.getAllByText('Fock fest 2025').length).toBeGreaterThan(0);
    expect(screen.getByText('Top Playlists')).toBeInTheDocument();
    expect(screen.getByText('Popular Hindi Music')).toBeInTheDocument();
    expect(screen.getByText('Popular English Music')).toBeInTheDocument();

    const popularTab = screen.getByRole('tab', { name: 'Popular' });
    fireEvent.click(popularTab);
    expect(popularTab).toHaveAttribute('aria-selected', 'true');
  });

  it('switches themes cleanly between Velora Crimson and Ember Glass', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/settings');
    render(<App />);

    const emberBtn = screen.getByRole('button', { name: /Ember Glass/i });
    fireEvent.click(emberBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('ember-glass');

    const crimsonBtn = screen.getByRole('button', { name: /Velora Crimson/i });
    fireEvent.click(crimsonBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('velora-crimson');
  });

  it('maintains honest audio metadata without marking compressed codecs as lossless', () => {
    const compressed = TRACKS.filter((t) =>
      ['MP3', 'AAC', 'Opus'].includes(t.audioMetadata.codec)
    );
    expect(compressed.length).toBeGreaterThan(0);
    for (const track of compressed) {
      expect(track.audioMetadata.badges).not.toContain('Lossless');
    }

    const fakeMp3 = new File(['abc'], 'demo.mp3', { type: 'audio/mpeg' });
    const inferred = inferAudioCodecFromFile(fakeMp3);
    expect(inferred.codec).toBe('MP3');
    expect(inferred.badges).not.toContain('Lossless');
  });

  it('supports search with helpful no-results state', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/search');
    render(<App />);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'zzzznonexistenttrack' } });

    const noRes = await screen.findByText(/No results for/i);
    expect(noRes).toBeInTheDocument();
  });

  it('supports 10-band equalizer adjustment and preset switching', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/audio');
    render(<App />);

    expect(screen.getByText('Ten-Band Graphic Equalizer')).toBeInTheDocument();
    const bassBoostBtn = screen.getByRole('button', { name: 'Bass Boost' });
    fireEvent.click(bassBoostBtn);
    expect(bassBoostBtn).toHaveAttribute('aria-pressed', 'true');

    const band31 = screen.getByLabelText('31 Hz gain in decibels') as HTMLInputElement;
    expect(Number(band31.value)).toBe(6);
  });

  it('opens the Share Playlist modal and copies link and tracklist summary', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/playlist/pl-fock-fest-2025');
    render(<App />);

    const shareBtn = screen.getByRole('button', { name: /^Share$/i });
    fireEvent.click(shareBtn);

    expect(screen.getByText('Share Playlist')).toBeInTheDocument();
    expect(screen.getByLabelText('Shareable playlist URL')).toHaveTextContent('/playlist/pl-fock-fest-2025');

    fireEvent.click(screen.getByRole('button', { name: /Copy Link/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/playlist/pl-fock-fest-2025'));
    });

    fireEvent.click(screen.getByRole('button', { name: /Copy Tracklist/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Fock fest 2025'));
    });
  });

  it('triggers ColorOS 7 touch glow class and glow origin coordinates on pill pointerdown', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/home');
    render(<App />);

    const popularTab = screen.getByRole('tab', { name: 'Popular' });
    vi.spyOn(popularTab, 'getBoundingClientRect').mockReturnValue({
      x: 100,
      y: 200,
      width: 120,
      height: 36,
      top: 200,
      right: 220,
      bottom: 236,
      left: 100,
      toJSON: () => ({}),
    });

    fireEvent.pointerDown(popularTab, { clientX: 150, clientY: 218, pointerType: 'touch' });

    expect(popularTab.style.getPropertyValue('--gx')).toBe('50px');
    expect(popularTab.style.getPropertyValue('--gy')).toBe('18px');
    await waitFor(() => {
      expect(popularTab).toHaveClass('v-touch-glow');
    });
  });
});
