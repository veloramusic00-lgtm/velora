import { PHASE05_EQ_PRESETS } from '../audio/equalizer/EqPresets';
import type { EqualizerPreset } from '../types/velora';

export const EQUALIZER_PRESETS: EqualizerPreset[] = PHASE05_EQ_PRESETS;

export interface PreferenceQuestion {
  id: 'bassQuantity' | 'vocalPresentation' | 'treble' | 'soundstage' | 'instrumentSeparation';
  title: string;
  prompt: string;
  lowLabel: string;
  highLabel: string;
}

export const PREFERENCE_TEST_QUESTIONS: PreferenceQuestion[] = [
  {
    id: 'bassQuantity',
    title: 'Bass Quantity',
    prompt: 'How much low-end weight and sub-bass warmth do you prefer in rhythm and electronic passages?',
    lowLabel: 'Tight & Lean',
    highLabel: 'Deep & Physical',
  },
  {
    id: 'vocalPresentation',
    title: 'Vocal Presentation',
    prompt: 'Where should lead vocals sit relative to accompanying instruments?',
    lowLabel: 'Laid-Back & Blended',
    highLabel: 'Forward & Intimate',
  },
  {
    id: 'treble',
    title: 'Treble & Air',
    prompt: 'How crisp and shimmering do you enjoy cymbals, strings, and upper harmonics?',
    lowLabel: 'Smooth & Dark',
    highLabel: 'Crisp & Sparkling',
  },
  {
    id: 'soundstage',
    title: 'Soundstage Width',
    prompt: 'Do you favour close studio intimacy or expansive concert-hall ambience?',
    lowLabel: 'Close Studio Room',
    highLabel: 'Wide Concert Hall',
  },
  {
    id: 'instrumentSeparation',
    title: 'Instrument Separation',
    prompt: 'How pronounced should individual layers and micro-detail feel in dense arrangements?',
    lowLabel: 'Cohesive Tape Glue',
    highLabel: 'Surgical Separation',
  },
];
