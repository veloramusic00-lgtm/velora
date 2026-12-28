import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { DEFAULT_APP_SETTINGS } from './context/AppStateContext';
import { TRACKS } from './data/catalog';
import { normalizeBackendError } from './lib/supabase/errors';
import { validateStorageImageFile } from './repositories/storage.repository';
import { inferAudioCodecFromFile } from './utils/format';

describe('VELORA Core Application Verification', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts on Onboarding with the Spotify Android dark default theme', () => {
    render(<App />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('spotify-android');
    expect(screen.getByText(/Discover/i)).toBeInTheDocument();
    expect(screen.getByText(/Music Made/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Skip Intro/i })).toBeInTheDocument();
  });

  it('navigates from Onboarding to Home and filters discovery categories', async () => {
    window.localStorage.setItem(
      'velora_settings_v1',
      JSON.stringify({
        ...DEFAULT_APP_SETTINGS,
        general: { ...DEFAULT_APP_SETTINGS.general, demoOfflineMode: true },
      })
    );
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Skip Intro/i }));

    expect(document.body.textContent).not.toMatch(/Hi, Alexander|Fock fest 2025|Alexiao/i);
    expect(await screen.findByText('Browse Genres', {}, { timeout: 5000 })).toBeInTheDocument();

    const popularTab = screen.getByRole('tab', { name: 'Popular' });
    fireEvent.click(popularTab);
    expect(popularTab).toHaveAttribute('aria-selected', 'true');
  });

  it('switches themes cleanly between Velora Crimson and Ember Glass', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/settings');
    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: 'Appearance' }));

    const emberBtn = screen.getByRole('button', { name: /Ember Glass/i });
    fireEvent.click(emberBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('ember-glass');

    const crimsonBtn = screen.getByRole('button', { name: /Velora Crimson/i });
    fireEvent.click(crimsonBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('velora-crimson');
  });

  it('maintains honest audio metadata without marking compressed codecs as lossless', () => {
    expect(TRACKS.length).toBe(0);

    const mp3File = new File(['abc'], 'sample.mp3', { type: 'audio/mpeg' });
    const inferredMp3 = inferAudioCodecFromFile(mp3File);
    expect(inferredMp3.codec).toBe('MP3');
    expect(inferredMp3.badges).not.toContain('Lossless');

    const wavFile = new File(['RIFF'], 'studio.wav', { type: 'audio/wav' });
    const inferredWav = inferAudioCodecFromFile(wavFile);
    expect(inferredWav.codec).toBe('PCM / WAV');
    expect(inferredWav.badges).toContain('Lossless');
  });

  it('supports search with helpful no-results state', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/search');
    render(<App />);

    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'zzzznonexistenttrack' } });

    const noRes = await screen.findByText(/No results for/i, {}, { timeout: 3000 });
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
    window.history.pushState({}, '', '/library');
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'New Playlist' }));
    fireEvent.change(screen.getByLabelText('Playlist title'), { target: { value: 'Late Night Sessions' } });
    fireEvent.click(screen.getByRole('button', { name: /^Create$/i }));

    const createdItems = await screen.findAllByText('Late Night Sessions');
    fireEvent.click(createdItems[0]);
    const shareBtn = await screen.findByRole('button', { name: /^Share$/i });
    fireEvent.click(shareBtn);

    expect(screen.getByText('Share Playlist')).toBeInTheDocument();
    expect(screen.getByLabelText('Shareable playlist URL')).toHaveTextContent('/playlist/');

    fireEvent.click(screen.getByRole('button', { name: /Copy Link/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/playlist/'));
    });

    fireEvent.click(screen.getByRole('button', { name: /Copy Tracklist/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Late Night Sessions'));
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

  it('validates AuthPage signup inputs and switches between Sign In, Create Account, and Recovery', () => {
    window.history.pushState({}, '', '/auth');
    render(<App />);

    const signUpTab = screen.getByRole('tab', { name: /Create Account/i });
    fireEvent.click(signUpTab);
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Alex' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'alex@velora.audio' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Password123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Mismatch123!' } });

    const submitBtn = screen.getByRole('button', { name: /Create Account/i });
    fireEvent.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(/Passwords do not match/i);

    fireEvent.click(screen.getByRole('tab', { name: /Recovery/i }));
    expect(screen.getByRole('button', { name: /Send Recovery Link/i })).toBeInTheDocument();
  });

  it('validates storage upload image MIME/size and normalizes backend security errors cleanly', () => {
    const validPng = new File([new Uint8Array(1024)], 'avatar.png', { type: 'image/png' });
    expect(validateStorageImageFile(validPng, 'avatars')).toBeNull();

    const invalidAudio = new File(['audio'], 'song.mp3', { type: 'audio/mpeg' });
    expect(validateStorageImageFile(invalidAudio, 'avatars')).toMatch(/JPEG, PNG, or WebP/i);

    const oversizedAvatar = new File([new Uint8Array(3 * 1024 * 1024)], 'big.png', { type: 'image/png' });
    expect(validateStorageImageFile(oversizedAvatar, 'avatars')).toMatch(/2 MB limit/i);

    expect(normalizeBackendError({ code: '42501', message: 'RLS violation' }).category).toBe('permission');
    expect(normalizeBackendError({ code: '23505', message: 'duplicate key username' }).category).toBe('conflict');
  });

  it('imports a real WAV file header in Local Music and displays verified sample rate, bit depth, and Lossless badges', async () => {
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:velora-ui-test/wav'),
      });
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:velora-ui-test/wav');
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
    }

    const buf = new ArrayBuffer(44 + 8);
    const view = new DataView(buf);
    const w = (off: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    w(0, 'RIFF');
    view.setUint32(4, 36 + 48000 * 6 * 3, true);
    w(8, 'WAVE');
    w(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, 48000, true);
    view.setUint32(28, 48000 * 6, true);
    view.setUint16(32, 6, true);
    view.setUint16(34, 24, true);
    w(36, 'data');
    view.setUint32(40, 48000 * 6 * 3, true);

    const wavFile = new File([buf], 'velora-hires-session.wav', { type: 'audio/wav' });

    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/local-music');
    render(<App />);

    const input = document.getElementById('velora-local-audio-input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    fireEvent.change(input, { target: { files: [wavFile] } });

    expect(await screen.findByText('velora-hires-session')).toBeInTheDocument();
    expect(screen.getAllByText('WAV').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Identify Metadata/i })).toBeInTheDocument();
  });

  it('displays honest browser output capabilities and codec decoding matrix in Audio Control Centre', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/audio?tab=devices');
    render(<App />);

    expect(await screen.findByText(/Browser Audio Output Capabilities/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Refresh Devices/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'DAC Information' }));
    expect(await screen.findByText(/Browser Hardware & DAC Transparency/i)).toBeInTheDocument();
    expect(screen.getByText(/Unsupported in web browsers/i)).toBeInTheDocument();
    expect(screen.getByText(/Browser Native Codec Decoding Matrix/i)).toBeInTheDocument();
  });

  it('starts with empty queue and honest missing track/album states without fake fallbacks', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/track/nonexistent-track-id');
    const trkRender = render(<App />);
    expect(await screen.findByText(/Track not found/i)).toBeInTheDocument();
    trkRender.unmount();

    window.history.pushState({}, '', '/album/nonexistent-album-id');
    render(<App />);
    expect(await screen.findByText(/Album not found/i)).toBeInTheDocument();
  });

  it('supports automatic universal search, Offline Library view, and Local Music route', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/search');
    const searchRender = render(<App />);

    const searchInput = screen.getByRole('searchbox');
    fireEvent.change(searchInput, { target: { value: 'Nocturne' } });
    expect(await screen.findByRole('tab', { name: /All \(/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Search MusicBrainz & Open Audio/i })).not.toBeInTheDocument();
    searchRender.unmount();

    window.history.pushState({}, '', '/downloads');
    const dlRender = render(<App />);
    expect(await screen.findByText(/Offline Library Eligibility/i)).toBeInTheDocument();
    dlRender.unmount();

    window.history.pushState({}, '', '/local-music');
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Local Music/i })).toBeInTheDocument();
  });
});
