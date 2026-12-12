import { Check, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { PREFERENCE_TEST_QUESTIONS } from '../../data/devices';
import type { PreferenceTestAnswers } from '../../types/velora';
import { readStorage, writeStorage } from '../../utils/format';

const DEFAULT_ANSWERS: PreferenceTestAnswers = {
  bassQuantity: 3,
  vocalPresentation: 4,
  treble: 3,
  soundstage: 4,
  instrumentSeparation: 4,
  overallStyle: 'Warm & Musical',
};

function computeRecommendedPreset(ans: PreferenceTestAnswers): {
  profileName: string;
  presetId: string;
  summary: string;
} {
  if (ans.bassQuantity >= 4 && ans.overallStyle === 'Energetic & Detailed') {
    return {
      profileName: 'Dynamic Punch & Sub-Extension',
      presetId: 'electronic',
      summary: 'Prioritises deep low-end extension with crisp upper presence.',
    };
  }
  if (ans.vocalPresentation >= 4 && ans.overallStyle === 'Vocal Intimate') {
    return {
      profileName: 'Intimate Vocal Clarity',
      presetId: 'vocal',
      summary: 'Lifts midrange vocal presence (500 Hz – 2 kHz) while keeping treble smooth.',
    };
  }
  if (ans.treble >= 4 && ans.instrumentSeparation >= 4) {
    return {
      profileName: 'Airy Studio Reference',
      presetId: 'treble-boost',
      summary: 'Highlights micro-detail, cymbals, and spatial hall harmonics.',
    };
  }
  if (ans.overallStyle === 'Warm & Musical') {
    return {
      profileName: 'Velvet Listening Room',
      presetId: 'warm',
      summary: 'Rich low-mid warmth with relaxed upper-frequency fatigue.',
    };
  }
  return {
    profileName: 'Balanced Acoustic Neutral',
    presetId: 'acoustic',
    summary: 'Natural midrange tonal balance suited to both Hindi acoustic and jazz sessions.',
  };
}

export function ListeningTestPanel() {
  const { applyEqPreset } = usePlayer();
  const [savedState] = useState(() =>
    readStorage<{ step?: number; answers?: PreferenceTestAnswers; completed?: boolean }>(
      'velora_pref_test_v1',
      {}
    )
  );
  const [step, setStep] = useState(savedState.step ?? 0);
  const [answers, setAnswers] = useState<PreferenceTestAnswers>(savedState.answers ?? DEFAULT_ANSWERS);
  const [completed, setCompleted] = useState(Boolean(savedState.completed));

  useEffect(() => {
    writeStorage('velora_pref_test_v1', { step, answers, completed });
  }, [step, answers, completed]);

  const totalSteps = PREFERENCE_TEST_QUESTIONS.length + 1;
  const pct = Math.round(((completed ? totalSteps : step + 1) / totalSteps) * 100);
  const currentQuestion = PREFERENCE_TEST_QUESTIONS[step];
  const recommendation = computeRecommendedPreset(answers);

  return (
    <div className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 600 }}>Listening Preference Test</h2>
          <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
            Listening preference guide — not a medically calibrated hearing or audiometry test.
          </p>
        </div>
        <span className="v-badge v-badge--accent tabular-nums">{pct}%</span>
      </div>

      {/* Progress Bar */}
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            background: 'var(--v-accent)',
            transition: 'width 200ms var(--v-ease-standard)',
          }}
        />
      </div>

      {!completed ? (
        <>
          {step < PREFERENCE_TEST_QUESTIONS.length && currentQuestion ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <span style={{ fontSize: 11, color: 'var(--v-accent-soft)' }}>
                  Step {step + 1} of {totalSteps}
                </span>
                <h3 style={{ fontSize: 17, fontWeight: 600, marginTop: 4 }}>{currentQuestion.title}</h3>
                <p style={{ fontSize: 14, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                  {currentQuestion.prompt}
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
                {[1, 2, 3, 4, 5].map((val) => {
                  const selected = answers[currentQuestion.id] === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={selected}
                      className={`v-pill ${selected ? 'v-pill--active' : ''}`}
                      style={{ minHeight: 44 }}
                      onClick={() => setAnswers((prev) => ({ ...prev, [currentQuestion.id]: val }))}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--v-text-muted)' }}>
                <span>{currentQuestion.lowLabel}</span>
                <span>{currentQuestion.highLabel}</span>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span style={{ fontSize: 11, color: 'var(--v-accent-soft)' }}>Final Step</span>
              <h3 style={{ fontSize: 17, fontWeight: 600 }}>Overall Listening Presentation</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
                {(
                  ['Warm & Musical', 'Neutral Reference', 'Energetic & Detailed', 'Vocal Intimate'] as const
                ).map((style) => {
                  const active = answers.overallStyle === style;
                  return (
                    <button
                      key={style}
                      type="button"
                      aria-pressed={active}
                      className={`v-pill ${active ? 'v-pill--active' : ''}`}
                      style={{ minHeight: 44 }}
                      onClick={() => setAnswers((prev) => ({ ...prev, overallStyle: style }))}
                    >
                      {style}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, paddingTop: 6 }}>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              Previous
            </button>
            {step < totalSteps - 1 ? (
              <button type="button" className="v-btn v-btn--primary" onClick={() => setStep((s) => s + 1)}>
                Next Question
              </button>
            ) : (
              <button type="button" className="v-btn v-btn--primary" onClick={() => setCompleted(true)}>
                View Result Profile
              </button>
            )}
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={20} color="var(--v-accent-soft)" />
            <h3 style={{ fontSize: 18, fontWeight: 600 }}>{recommendation.profileName}</h3>
          </div>
          <p style={{ fontSize: 14, color: 'var(--v-text-secondary)' }}>{recommendation.summary}</p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="v-btn v-btn--primary"
              onClick={() => applyEqPreset(recommendation.presetId)}
            >
              <Check size={16} /> Apply Suggested EQ Preset
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => {
                setCompleted(false);
                setStep(0);
              }}
            >
              Retake Test
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
