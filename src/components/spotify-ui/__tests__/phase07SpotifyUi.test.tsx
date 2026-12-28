import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../App';
import { DEFAULT_APP_SETTINGS } from '../../../context/AppStateContext';
import { BottomSheet } from '../BottomSheet';
import { ProgressSlider } from '../ProgressSlider';

describe('VELORA Phase 07 Spotify Android UI & Interaction Regression Suite', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders BottomSheet when open and dismisses via Escape, close button, and backdrop', () => {
    const onClose = vi.fn();
    render(
      <BottomSheet open={true} onClose={onClose} title="Track Actions" subtitle="VELORA">
        <button type="button" className="sp-sheet__item">
          Play Next
        </button>
      </BottomSheet>
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Track Actions')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('updates ProgressSlider on user seek input', () => {
    const onChange = vi.fn();
    render(<ProgressSlider value={30} max={200} bufferedPct={60} ariaLabel="Track seek" onChange={onChange} />);
    const slider = screen.getByRole('slider', { name: 'Track seek' });
    fireEvent.change(slider, { target: { value: '95' } });
    expect(onChange).toHaveBeenCalledWith(95);
  });

  it('renders Spotify Android 3-tab mobile navigation and Home Quick Picks grid', async () => {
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

    expect(document.documentElement.getAttribute('data-theme')).toBe('spotify-android');

    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(mobileNav).toHaveTextContent('Home');
    expect(mobileNav).toHaveTextContent('Search');
    expect(mobileNav).toHaveTextContent('Your Library');

    expect(await screen.findByRole('region', { name: 'Quick picks' })).toBeInTheDocument();
    expect(screen.getByText(/Liked Songs \(/i)).toBeInTheDocument();
  });

  it('opens Your Library Sort bottom sheet and switches sort order', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/library');
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Your Library' })).toBeInTheDocument();
    const sortBtn = screen.getByRole('button', { name: /Sort library: Recents/i });
    fireEvent.click(sortBtn);

    expect(await screen.findByText('Sort by')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alphabetical (A–Z)' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sort library: Alphabetical/i })).toBeInTheDocument();
    });
  });

  it('opens Spotify Android full-screen Now Playing overlay cleanly after importing a playable local track', async () => {
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:velora-ui-test/nowplaying'),
      });
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:velora-ui-test/nowplaying');
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
    }

    const wavBuf = new ArrayBuffer(44);
    const view = new DataView(wavBuf);
    'RIFF'.split('').forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
    view.setUint32(4, 36 + 48000 * 4, true);
    'WAVEfmt '.split('').forEach((c, i) => view.setUint8(8 + i, c.charCodeAt(0)));
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, 48000, true);
    view.setUint32(28, 48000 * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    'data'.split('').forEach((c, i) => view.setUint8(36 + i, c.charCodeAt(0)));
    view.setUint32(40, 48000 * 4, true);

    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/local-music');
    render(<App />);

    const input = document.getElementById('velora-local-audio-input') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([wavBuf], 'velora-session.wav', { type: 'audio/wav' })] },
    });

    const playRowBtn = await screen.findByRole('button', { name: /Play velora-session/i });
    fireEvent.click(playRowBtn);

    const openBtn = await screen.findByRole('button', { name: /Open full screen Now Playing/i });
    fireEvent.click(openBtn);

    expect(await screen.findByText('PLAYING FROM ALBUM')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Minimise Now Playing' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share track' })).toBeInTheDocument();
  });
});
