import type { EqualizerPreset } from '../../types/velora';

/**
 * 10-band graphic EQ preset bank targeting standard frequencies:
 * [31Hz, 62Hz, 125Hz, 250Hz, 500Hz, 1kHz, 2kHz, 4kHz, 8kHz, 16kHz]
 */
export const PHASE05_EQ_PRESETS: EqualizerPreset[] = [
  { id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass-boost', name: 'Bass Boost', gains: [6, 5, 4, 2, 0, 0, 0, 1, 1, 0] },
  { id: 'bass-reducer', name: 'Bass Reducer', gains: [-6, -5, -4, -2, 0, 0, 0, 0, 0, 0] },
  { id: 'treble-boost', name: 'Treble Boost', gains: [0, 0, 0, 0, 1, 2, 3, 5, 6, 6] },
  { id: 'treble-reducer', name: 'Treble Reducer', gains: [0, 0, 0, 0, -1, -2, -3, -5, -6, -6] },
  { id: 'vocal', name: 'Vocal', gains: [-2, -2, -1, 1, 3, 4, 4, 2, 0, -1] },
  { id: 'acoustic', name: 'Acoustic', gains: [2, 2, 1, 1, 2, 2, 2, 2, 1, 1] },
  { id: 'classical', name: 'Classical', gains: [2, 2, 1, 0, -1, 0, 1, 2, 3, 3] },
  { id: 'electronic', name: 'Electronic', gains: [5, 4, 2, 0, -2, 0, 1, 3, 4, 4] },
  { id: 'jazz', name: 'Jazz', gains: [3, 2, 1, 2, -1, -1, 0, 2, 3, 3] },
  { id: 'rock', name: 'Rock', gains: [4, 3, 2, 0, -1, 0, 2, 3, 4, 3] },
  { id: 'pop', name: 'Pop', gains: [-1, 1, 3, 4, 2, 0, -1, 1, 2, 2] },
  { id: 'hip-hop', name: 'Hip Hop', gains: [6, 5, 3, 1, -1, -1, 1, 2, 2, 1] },
  { id: 'hindi-vocal', name: 'Hindi Vocal', gains: [-1, 0, 1, 2, 3.5, 4, 3, 2, 1, 0] },
  { id: 'warm', name: 'Warm', gains: [3, 3, 2, 1, 0, -1, -1, -2, -2, -3] },
];
