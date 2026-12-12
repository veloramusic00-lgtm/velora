import type { SyncedLyricLine } from './Lyrics.types';

const TIMESTAMP_PATTERN = /\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

export function parseLrc(lrc: string): SyncedLyricLine[] {
  const lines: SyncedLyricLine[] = [];

  for (const rawLine of lrc.split(/\r?\n/)) {
    const tagMatch = rawLine.match(/^\s*((?:\[[^\]]+\])+)(.*)$/);
    if (!tagMatch) continue;

    const tags = tagMatch[1];
    const text = tagMatch[2];
    TIMESTAMP_PATTERN.lastIndex = 0;
    for (const match of tags.matchAll(TIMESTAMP_PATTERN)) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = match[3] ?? '';
      if (!Number.isSafeInteger(minutes) || seconds >= 60) continue;

      const milliseconds = fraction
        ? Number(fraction.padEnd(3, '0'))
        : 0;
      const startTimeMs = minutes * 60_000 + seconds * 1_000 + milliseconds;
      if (!Number.isSafeInteger(startTimeMs)) continue;
      lines.push({ startTimeMs, text });
    }
  }

  return lines
    .map((line, index) => ({ line, index }))
    .sort((a, b) => a.line.startTimeMs - b.line.startTimeMs || a.index - b.index)
    .map(({ line }) => line);
}

export function getActiveSyncedLineIndex(
  lines: readonly SyncedLyricLine[],
  positionSec: number
): number {
  if (!Number.isFinite(positionSec) || positionSec < 0) return -1;
  const positionMs = positionSec * 1_000;
  let activeIndex = -1;

  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].startTimeMs > positionMs) break;
    activeIndex = index;
  }

  return activeIndex;
}
