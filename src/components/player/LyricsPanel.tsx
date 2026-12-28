import { Mic2, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { lookupLyrics } from '../../music/lyrics/LyricsService';
import { getActiveSyncedLineIndex } from '../../music/lyrics/parseLrc';
import type {
  LyricsLookupResult,
  LyricsUnavailableReason,
} from '../../music/lyrics/Lyrics.types';
import { ArtworkImage } from '../ui/ArtworkImage';
import { DialogModal } from '../ui/DialogModal';

function unavailableMessage(reason: LyricsUnavailableReason): string {
  if (reason === 'not-configured') return 'Lyrics are unavailable while the music service is offline.';
  if (reason === 'authentication') return 'Lyrics could not be accessed. Please sign in again.';
  if (reason === 'rate-limited') return 'Lyrics are temporarily unavailable. Please try again shortly.';
  if (reason === 'network') return 'Lyrics could not be loaded. Check your connection and try again.';
  return 'Lyrics could not be loaded right now. Please try again.';
}

export function LyricsPanel() {
  const {
    isLyricsOpen,
    setLyricsOpen,
    inspectedTrack,
    currentTrack,
    positionSec,
    seekTo,
  } = usePlayer();
  const [fontSize, setFontSize] = useState(17);
  const [lyricsResultsByTrack, setLyricsResultsByTrack] = useState<Map<string, LyricsLookupResult>>(
    () => new Map()
  );
  const [retryToken, setRetryToken] = useState(0);
  const lineRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const trackId = inspectedTrack?.id;
  const trackTitle = inspectedTrack?.title;
  const trackArtistName = inspectedTrack?.artistName;
  const trackAlbumTitle = inspectedTrack?.albumTitle;
  const trackDurationSec = inspectedTrack?.durationSec;
  const trackKey = [
    trackId,
    trackTitle,
    trackArtistName,
    trackAlbumTitle,
    trackDurationSec,
  ].join('\u0000');

  useEffect(() => {
    if (
      !isLyricsOpen ||
      !trackId ||
      !trackTitle ||
      !trackArtistName ||
      lyricsResultsByTrack.has(trackKey)
    ) return;
    let active = true;
    const controller = new AbortController();

    void lookupLyrics(
      {
        title: trackTitle,
        artistName: trackArtistName,
        albumTitle: trackAlbumTitle,
        durationSec: trackDurationSec,
      },
      controller.signal
    ).then(
      (result) => {
        if (!active || controller.signal.aborted) return;
        setLyricsResultsByTrack((previous) => new Map(previous).set(trackKey, result));
      },
      () => {
        if (!active || controller.signal.aborted) return;
        setLyricsResultsByTrack((previous) =>
          new Map(previous).set(trackKey, { status: 'unavailable', reason: 'network' })
        );
      }
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    isLyricsOpen,
    trackId,
    trackTitle,
    trackArtistName,
    trackAlbumTitle,
    trackDurationSec,
    trackKey,
    lyricsResultsByTrack,
    retryToken,
  ]);

  const lookupResult = lyricsResultsByTrack.get(trackKey);
  const isLoading =
    isLyricsOpen &&
    Boolean(trackId && trackTitle && trackArtistName) &&
    !lookupResult;
  const remoteLyrics = lookupResult?.status === 'found' ? lookupResult : null;
  const embeddedLyrics = inspectedTrack?.lyrics?.length ? inspectedTrack.lyrics : [];
  const useRemoteSync = remoteLyrics?.mode === 'synced';
  const useRemotePlain =
    remoteLyrics?.mode === 'plain' && Boolean(remoteLyrics.lyrics.plainLyrics?.trim());
  const displayLines = useRemoteSync
    ? remoteLyrics.syncedLines.map((line) => line.text)
    : useRemotePlain
      ? remoteLyrics.plainLines
      : embeddedLyrics;
  const hasLyrics = displayLines.length > 0;
  const activeLineIndex =
    useRemoteSync && inspectedTrack && currentTrack?.id === inspectedTrack.id
      ? getActiveSyncedLineIndex(remoteLyrics.syncedLines, positionSec)
      : -1;

  useEffect(() => {
    if (activeLineIndex < 0) return;
    const activeLine = lineRefs.current[activeLineIndex];
    if (activeLine && typeof activeLine.scrollIntoView === 'function') {
      activeLine.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIndex, inspectedTrack?.id]);

  if (!inspectedTrack) return null;

  const retryLyrics = () => {
    setLyricsResultsByTrack((previous) => {
      const next = new Map(previous);
      next.delete(trackKey);
      return next;
    });
    setRetryToken((token) => token + 1);
  };

  return (
    <DialogModal open={isLyricsOpen} onClose={() => setLyricsOpen(false)} title="Lyrics" maxWidth={560}>
      <div
        style={{
          position: 'relative',
          borderRadius: 18,
          overflow: 'hidden',
          padding: 20,
          background: 'var(--v-surface-solid)',
          border: '1px solid var(--v-border)',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0.2,
            filter: 'blur(24px)',
            pointerEvents: 'none',
          }}
        >
          <ArtworkImage src={inspectedTrack.artworkUrl} alt="" style={{ width: '100%', height: '100%' }} />
        </div>

        <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 600 }}>{inspectedTrack.title}</h2>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>{inspectedTrack.artistName}</p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="v-icon-btn"
                style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
                aria-label="Decrease lyrics font size"
                onClick={() => setFontSize((size) => Math.max(14, size - 2))}
              >
                <Minus size={14} />
              </button>
              <button
                type="button"
                className="v-icon-btn"
                style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
                aria-label="Increase lyrics font size"
                onClick={() => setFontSize((size) => Math.min(24, size + 2))}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {isLoading && !hasLyrics ? (
            <div role="status" aria-live="polite" style={{ padding: '22px 12px', textAlign: 'center', color: 'var(--v-text-secondary)', fontSize: 13 }}>
              Loading lyrics…
            </div>
          ) : lookupResult?.status === 'unavailable' && !hasLyrics ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <Mic2 size={28} color="var(--v-text-muted)" />
              <div style={{ fontSize: 15, fontWeight: 600 }}>Lyrics unavailable</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 340 }}>
                {unavailableMessage(lookupResult.reason)}
              </p>
              <button type="button" className="v-text-btn" onClick={retryLyrics}>Try again</button>
            </div>
          ) : lookupResult?.status === 'missing' && !hasLyrics ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <Mic2 size={28} color="var(--v-text-muted)" />
              <div style={{ fontSize: 15, fontWeight: 600 }}>Lyrics unavailable</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 340 }}>
                No lyrics were found for this recording.
              </p>
            </div>
          ) : remoteLyrics?.lyrics.instrumental && !hasLyrics ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--v-text-secondary)', fontSize: 14 }}>
              Instrumental track
            </div>
          ) : !hasLyrics ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <Mic2 size={28} color="var(--v-text-muted)" />
              <div style={{ fontSize: 15, fontWeight: 600 }}>Lyrics unavailable</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 340 }}>
                No embedded lyrics or online lyrics exist for this recording.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '48dvh', overflowY: 'auto', paddingRight: 4 }}>
              {isLoading && (
                <span role="status" aria-live="polite" style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                  Checking for synchronized lyrics…
                </span>
              )}
              <span style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                {useRemoteSync
                  ? 'Time-synced lyrics'
                  : useRemotePlain
                    ? 'Unsynchronised lyrics'
                    : inspectedTrack.hasVerifiedSync
                      ? 'Time-synced lyrics'
                      : 'Unsynchronised lyrics (verified timestamps not attached)'}
              </span>
              {displayLines.map((line, index) => {
                const isActive = index === activeLineIndex;
                const startTimeMs =
                  useRemoteSync && currentTrack?.id === inspectedTrack.id
                    ? remoteLyrics.syncedLines[index]?.startTimeMs
                    : undefined;
                const syncedTimeSec =
                  typeof startTimeMs === 'number' && Number.isFinite(startTimeMs)
                    ? startTimeMs / 1000
                    : undefined;
                const canSeekLine = typeof syncedTimeSec === 'number';
                return (
                  <p
                    key={`${index}-${line}`}
                    ref={(element) => { lineRefs.current[index] = element; }}
                    aria-current={isActive ? 'true' : undefined}
                    role={canSeekLine ? 'button' : undefined}
                    tabIndex={canSeekLine ? 0 : undefined}
                    onClick={canSeekLine ? () => seekTo(syncedTimeSec) : undefined}
                    onKeyDown={
                      canSeekLine
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              seekTo(syncedTimeSec);
                            }
                          }
                        : undefined
                    }
                    style={{
                      fontSize,
                      lineHeight: 1.55,
                      fontWeight: isActive ? 600 : 400,
                      color: isActive ? 'var(--v-text-primary)' : 'var(--v-text-secondary)',
                      opacity: activeLineIndex >= 0 && !isActive ? 0.65 : 1,
                      minHeight: line === '' ? 10 : undefined,
                      cursor: canSeekLine ? 'pointer' : undefined,
                      transition: 'color 180ms ease, opacity 180ms ease',
                    }}
                  >
                    {line || '\u00a0'}
                  </p>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DialogModal>
  );
}
