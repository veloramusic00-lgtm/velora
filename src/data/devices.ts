import type { EqualizerPreset, OutputDevice } from '../types/velora';

export const EQUALIZER_PRESETS: EqualizerPreset[] = [
  { id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass-boost', name: 'Bass Boost', gains: [6, 5, 4, 2, 0, 0, 0, 1, 1, 0] },
  { id: 'bass-reducer', name: 'Bass Reducer', gains: [-6, -5, -4, -2, 0, 0, 0, 0, 0, 0] },
  { id: 'treble-boost', name: 'Treble Boost', gains: [0, 0, 0, 0, 1, 2, 3, 5, 6, 6] },
  { id: 'treble-reducer', name: 'Treble Reducer', gains: [0, 0, 0, 0, -1, -2, -3, -5, -6, -6] },
  { id: 'warm', name: 'Warm', gains: [3, 3, 2, 1, 0, -1, -1, -2, -2, -3] },
  { id: 'vocal-focus', name: 'Vocal Focus', gains: [-2, -2, -1, 1, 3, 4, 4, 2, 0, -1] },
  { id: 'bright', name: 'Bright', gains: [-1, 0, 0, 0, 1, 2, 3, 4, 5, 5] },
  { id: 'classical', name: 'Classical', gains: [2, 2, 1, 0, -1, 0, 1, 2, 3, 3] },
  { id: 'rock', name: 'Rock', gains: [4, 3, 2, 0, -1, 0, 2, 3, 4, 3] },
  { id: 'electronic', name: 'Electronic', gains: [5, 4, 2, 0, -2, 0, 1, 3, 4, 4] },
  { id: 'acoustic', name: 'Acoustic', gains: [2, 2, 1, 1, 2, 2, 2, 2, 1, 1] },
];

export const DEMONSTRATION_OUTPUT_DEVICES: OutputDevice[] = [
  {
    id: 'dev-speakers',
    name: 'Built-in Speakers (Demo Profile)',
    kind: 'speakers',
    connectionType: 'Internal Audio Bus',
    connectionStatus: 'Connected',
    outputFormat: 'Stereo PCM (Browser)',
    sampleRate: '48 kHz',
    bitDepth: 'Unknown',
    supportedRates: ['44.1 kHz', '48 kHz'],
    supportedBitDepths: ['Unknown (Browser Mixed)'],
    supportedFormats: ['AAC', 'Opus', 'MP3', 'Browser PCM'],
    isDemonstration: true,
  },
  {
    id: 'dev-wired',
    name: 'Wired Studio Headphones (Demo)',
    kind: 'wired',
    connectionType: '3.5mm Analog Jack',
    connectionStatus: 'Disconnected',
    outputFormat: 'Stereo PCM (Demo)',
    sampleRate: '48 kHz',
    bitDepth: '24-bit (Demo)',
    supportedRates: ['44.1 kHz', '48 kHz', '96 kHz'],
    supportedBitDepths: ['16-bit', '24-bit'],
    supportedFormats: ['FLAC', 'WAV', 'ALAC', 'AAC'],
    isDemonstration: true,
  },
  {
    id: 'dev-usb-dac',
    name: 'VELORA Reference USB-C DAC (Demo)',
    kind: 'usb-dac',
    connectionType: 'USB Audio Class 2.0 (Demo)',
    connectionStatus: 'Connecting',
    outputFormat: '24-bit / 96 kHz Demo Profile',
    sampleRate: '96 kHz',
    bitDepth: '24-bit',
    supportedRates: ['44.1 kHz', '48 kHz', '88.2 kHz', '96 kHz', '192 kHz'],
    supportedBitDepths: ['16-bit', '24-bit', '32-bit float'],
    supportedFormats: ['FLAC', 'ALAC', 'WAV', 'PCM'],
    isDemonstration: true,
  },
  {
    id: 'dev-bluetooth',
    name: 'Wireless Over-Ear Headphones (Demo)',
    kind: 'bluetooth',
    connectionType: 'Bluetooth A2DP (Demo)',
    connectionStatus: 'Unavailable',
    outputFormat: 'AAC / SBC Compressed',
    sampleRate: '44.1 kHz',
    bitDepth: 'Unknown',
    supportedRates: ['44.1 kHz', '48 kHz'],
    supportedBitDepths: ['Lossy Bluetooth Transport'],
    supportedFormats: ['AAC', 'SBC'],
    isDemonstration: true,
  },
];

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
