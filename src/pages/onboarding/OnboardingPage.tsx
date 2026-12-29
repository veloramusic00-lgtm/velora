import { Check, Headphones, Sparkles, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { GENRES } from '../../data/catalog';
import { EQUALIZER_PRESETS } from '../../data/devices';
import { VeloraLogo } from '../../components/ui/VeloraLogo';
import { CurvedEditorialText } from '../../components/onboarding/CurvedEditorialText';
import { OnboardingArtwork } from '../../components/onboarding/OnboardingArtwork';
import { PrimaryAction } from '../../components/onboarding/PrimaryAction';

type OnboardingStage = 'welcome' | 'auth' | 'preferences' | 'audio';

const SLIDES = [
  {
    line1: 'Discover',
    line2: 'Music Made',
    line3: 'For You',
    subtitle: 'Enjoy personalized music every moment',
  },
  {
    line1: 'Audiophile',
    line2: 'Detail &',
    line3: 'Clarity',
    subtitle: '10-band EQ, local files & transparent metadata',
  },
  {
    line1: 'Curated',
    line2: 'Listening',
    line3: 'Rooms',
    subtitle: 'Hindi & English albums crafted for deep focus',
  },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const { completeOnboarding, profile, updateProfile, notify } = useAppState();
  const { signInWithGoogle, supabaseReady } = useAuthContext();
  const { applyEqPreset } = usePlayer();

  const [stage, setStage] = useState<OnboardingStage>('welcome');
  const [slideIndex, setSlideIndex] = useState(0);
  const [nameInput, setNameInput] = useState(profile.displayName);
  const [selectedGenres, setSelectedGenres] = useState<string[]>(profile.favouriteGenres);
  const [selectedPreset, setSelectedPreset] = useState('flat');
  const [authError, setAuthError] = useState('');

  const activeSlide = SLIDES[slideIndex];

  const finishOnboarding = () => {
    const cleanName = nameInput.trim();
    if (cleanName && cleanName !== profile.displayName) {
      updateProfile({ displayName: cleanName });
    }
    completeOnboarding();
    notify(`Welcome to VELORA, ${cleanName || profile.displayName}`, 'success');
    navigate('/home');
  };

  const handleStartClick = () => {
    setStage('auth');
  };

  const toggleGenre = (genreName: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genreName) ? prev.filter((g) => g !== genreName) : [...prev, genreName]
    );
  };

  const handleSaveAuth = (asGuest: boolean) => {
    const trimmed = nameInput.trim();
    const useGuest = asGuest || trimmed.length === 0;
    if (!useGuest && trimmed.length < 2) {
      setAuthError('Enter at least 2 characters for your local name, or leave it blank to continue as Guest.');
      return;
    }
    setAuthError('');
    updateProfile({
      displayName: useGuest ? 'Listener' : trimmed,
      accountMode: useGuest ? 'Local Guest' : 'Local Profile',
    });
    setStage('preferences');
  };

  const handleApplyInitialAudio = () => {
    applyEqPreset(selectedPreset);
    updateProfile({ favouriteGenres: selectedGenres.length > 0 ? selectedGenres : ['Alt Rock & Live'] });
    finishOnboarding();
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        position: 'relative',
        overflowX: 'hidden',
        background:
          'radial-gradient(circle at 82% 16%, rgba(62, 24, 23, 0.82) 0%, rgba(28, 11, 16, 0.92) 45%, #0e0709 100%)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top subtle bar: non-overlapping right-aligned VELORA + Skip Intro */}
      <header
        style={{
          position: 'relative',
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 12,
          padding: 'calc(14px + env(safe-area-inset-top, 0px)) 18px 4px',
          maxWidth: 1280,
          width: '100%',
          margin: '0 auto',
        }}
      >
        <span className={stage === 'welcome' ? 'v-hide-mobile' : undefined}>
          <VeloraLogo size="sm" />
        </span>
        <button
          type="button"
          className="v-btn v-btn--secondary"
          style={{ minHeight: 36, padding: '0 14px', fontSize: 12 }}
          onClick={finishOnboarding}
        >
          Skip Intro
        </button>
      </header>

      {stage === 'welcome' && (
        <main
          style={{
            flex: 1,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '100%',
            maxWidth: 1280,
            margin: '0 auto',
            paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          {/* Reference Mobile Wheel Composition */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 440,
              height: 'min(640px, 74dvh)',
              margin: '0 auto',
              flexShrink: 0,
            }}
          >
            <OnboardingArtwork activeSlide={slideIndex} />
            <CurvedEditorialText activeSlide={slideIndex} />

            {/* Editorial Copy Inside the Dark Semi-Circle */}
            <div
              style={{
                position: 'absolute',
                left: 18,
                top: '48%',
                transform: 'translateY(-50%)',
                width: 170,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                zIndex: 5,
              }}
            >
              {/* Small Coral Sound-Wave Resonance Icon */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 28 }} aria-hidden="true">
                {[10, 16, 12, 24, 18, 28, 16, 22, 14, 18, 10].map((h, i) => (
                  <span
                    key={i}
                    style={{
                      width: 2.5,
                      height: h,
                      borderRadius: 999,
                      background: i % 2 === 0 ? 'var(--v-accent-coral)' : 'var(--v-accent-soft)',
                      opacity: 0.9,
                    }}
                  />
                ))}
              </div>

              <h1
                style={{
                  fontSize: 'clamp(24px, 6.8vw, 30px)',
                  fontWeight: 700,
                  fontStyle: 'italic',
                  lineHeight: 1.12,
                  letterSpacing: '-0.02em',
                }}
              >
                <span style={{ display: 'block', color: '#ffffff' }}>{activeSlide.line1}</span>
                <span style={{ display: 'block', color: 'var(--v-accent-coral)' }}>{activeSlide.line2}</span>
                <span style={{ display: 'block', color: '#ffffff' }}>{activeSlide.line3}</span>
              </h1>

              <div
                style={{
                  width: 112,
                  height: 2,
                  background: 'linear-gradient(90deg, var(--v-accent-coral), transparent)',
                  borderRadius: 999,
                }}
                aria-hidden="true"
              />

              <p
                style={{
                  fontSize: 12,
                  lineHeight: 1.4,
                  color: 'var(--v-text-secondary)',
                }}
              >
                {activeSlide.subtitle}
              </p>

              {/* Slide Pagination Indicator */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 2 }} role="tablist" aria-label="Introduction slides">
                {SLIDES.map((s, idx) => {
                  const selected = idx === slideIndex;
                  return (
                    <button
                      key={s.line1}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-label={`Slide ${idx + 1}: ${s.line1} ${s.line2}`}
                      onClick={() => setSlideIndex(idx)}
                      style={{
                        minWidth: 28,
                        minHeight: 28,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 0,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: selected ? 18 : 6,
                          height: 6,
                          borderRadius: 999,
                          background: selected ? 'var(--v-accent-coral)' : 'rgba(255,255,255,0.75)',
                          transition: 'width 180ms var(--v-ease-standard)',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Floating Capsule CTA */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              padding: '8px 20px 0',
              zIndex: 10,
            }}
          >
            <PrimaryAction
              label="Start"
              canGoPrev={true}
              onPrev={() => setSlideIndex((prev) => (prev === 0 ? SLIDES.length - 1 : prev - 1))}
              onStart={handleStartClick}
            />
          </div>
        </main>
      )}

      {stage !== 'welcome' && (
        <main
          style={{
            flex: 1,
            display: 'grid',
            placeItems: 'center',
            padding: '20px 16px calc(32px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <section
            className="v-glass v-glass--strong"
            style={{
              width: 'min(480px, 100%)',
              borderRadius: 24,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
            }}
          >
            {stage === 'auth' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <UserCheck size={20} color="var(--v-accent-soft)" />
                  <h1 style={{ fontSize: 22, fontWeight: 600 }}>Get Started</h1>
                </div>
                <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
                  Sign in to sync your playlists and library across devices, or start listening right away as a guest on this device.
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="v-btn v-btn--primary"
                    style={{ flex: '1 1 160px' }}
                    onClick={() => navigate('/auth', { state: { mode: 'signin', from: '/home' } })}
                  >
                    Sign In / Create Account
                  </button>
                  {supabaseReady && (
                    <button
                      type="button"
                      className="v-btn v-btn--secondary"
                      style={{ flex: '1 1 160px' }}
                      onClick={() => {
                        void signInWithGoogle('/home').then((err) => {
                          if (err) setAuthError(err);
                        });
                      }}
                    >
                      Continue with Google
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label htmlFor="velora-listener-name" style={{ fontSize: 13, fontWeight: 500 }}>
                    Or set a local listener name
                  </label>
                  <input
                    id="velora-listener-name"
                    type="text"
                    className={`v-input ${authError ? 'v-input--invalid' : ''}`}
                    value={nameInput === 'Listener' ? '' : nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (authError) setAuthError('');
                    }}
                    placeholder="Your listener name"
                  />
                  {authError && (
                    <span role="alert" style={{ fontSize: 12, color: 'var(--v-error)' }}>
                      {authError}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className="v-btn v-btn--secondary"
                    onClick={() => setStage('welcome')}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="v-btn v-btn--secondary"
                    onClick={() => handleSaveAuth(true)}
                  >
                    Continue as Guest
                  </button>
                  <button
                    type="button"
                    className="v-btn v-btn--primary"
                    style={{ flex: 1 }}
                    onClick={() => handleSaveAuth(false)}
                  >
                    Continue
                  </button>
                </div>
              </>
            )}

            {stage === 'preferences' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Sparkles size={20} color="var(--v-accent-soft)" />
                  <h1 style={{ fontSize: 22, fontWeight: 600 }}>Listening Preferences</h1>
                </div>
                <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
                  Choose genres you gravitate toward so VELORA tailors your Home discovery rows.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {GENRES.map((genre) => {
                    const active = selectedGenres.includes(genre.name);
                    return (
                      <button
                        key={genre.id}
                        type="button"
                        aria-pressed={active}
                        className={`v-pill ${active ? 'v-pill--active' : ''}`}
                        onClick={() => toggleGenre(genre.name)}
                      >
                        {active && <Check size={14} />}
                        <span>{genre.name}</span>
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between' }}>
                  <button type="button" className="v-btn v-btn--secondary" onClick={() => setStage('auth')}>
                    Back
                  </button>
                  <button type="button" className="v-btn v-btn--primary" onClick={() => setStage('audio')}>
                    Audio Setup
                  </button>
                </div>
              </>
            )}

            {stage === 'audio' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Headphones size={20} color="var(--v-accent-soft)" />
                  <h1 style={{ fontSize: 22, fontWeight: 600 }}>Initial Audio Profile</h1>
                </div>
                <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
                  Start with Flat for unaltered playback, or pick a gentle preset. You can adjust the equalizer anytime in Settings or the Audio Centre.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                  {EQUALIZER_PRESETS.slice(0, 6).map((preset) => {
                    const active = selectedPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        className={`v-pill ${active ? 'v-pill--active' : ''}`}
                        style={{ justifyContent: 'flex-start', minHeight: 42 }}
                        onClick={() => setSelectedPreset(preset.id)}
                      >
                        {preset.id === 'flat' ? `${preset.name} (Recommended)` : preset.name}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    className="v-btn v-btn--secondary"
                    onClick={() => setStage('preferences')}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="v-btn v-btn--primary"
                    style={{ flex: 1 }}
                    onClick={handleApplyInitialAudio}
                  >
                    Enter VELORA
                  </button>
                </div>
              </>
            )}
          </section>
        </main>
      )}
    </div>
  );
}
