export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const rounded = Math.floor(totalSeconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatTotalCollectionDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0 min';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.round((totalSeconds % 3600) / 60);
  if (hrs > 0) return `${hrs} hr ${mins} min`;
  return `${Math.max(1, mins)} min`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getGreetingForTime(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function inferAudioCodecFromFile(file: File): {
  codec: string;
  playbackFormat: string;
  badges: Array<'MP3' | 'AAC' | 'Opus' | 'FLAC' | 'ALAC' | 'WAV' | 'Lossless'>;
} {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = file.type.toLowerCase();

  if (ext === 'flac' || mime.includes('flac')) {
    return { codec: 'FLAC', playbackFormat: 'Local Lossless Audio', badges: ['FLAC', 'Lossless'] };
  }
  if (ext === 'wav' || mime.includes('wav')) {
    return { codec: 'PCM / WAV', playbackFormat: 'Local Uncompressed Audio', badges: ['WAV', 'Lossless'] };
  }
  if (ext === 'alac') {
    return { codec: 'ALAC', playbackFormat: 'Local Lossless Audio', badges: ['ALAC', 'Lossless'] };
  }
  if (ext === 'opus' || mime.includes('opus')) {
    return { codec: 'Opus', playbackFormat: 'Local Compressed Audio', badges: ['Opus'] };
  }
  if (ext === 'm4a' || ext === 'aac' || mime.includes('aac') || mime.includes('mp4')) {
    return { codec: 'AAC', playbackFormat: 'Local Compressed Audio', badges: ['AAC'] };
  }
  if (ext === 'mp3' || mime.includes('mpeg')) {
    return { codec: 'MP3', playbackFormat: 'Local Compressed Audio', badges: ['MP3'] };
  }
  return {
    codec: mime ? mime.replace('audio/', '').toUpperCase() : 'Unknown',
    playbackFormat: 'Local Browser Audio',
    badges: [],
  };
}

export function deriveInitials(label: string): string {
  const words = label
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w));
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
