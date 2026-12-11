import { Minus, Mic2, Plus } from 'lucide-react';
import { useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { ArtworkImage } from '../ui/ArtworkImage';
import { DialogModal } from '../ui/DialogModal';

export function LyricsPanel() {
  const { isLyricsOpen, setLyricsOpen, currentTrack } = usePlayer();
  const [fontSize, setFontSize] = useState(17);

  if (!currentTrack) return null;

  const hasLyrics = Boolean(currentTrack.lyrics && currentTrack.lyrics.length > 0);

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
        {/* Subtle blurred artwork atmosphere */}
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
          <ArtworkImage src={currentTrack.artworkUrl} alt="" style={{ width: '100%', height: '100%' }} />
        </div>

        <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 600 }}>{currentTrack.title}</h2>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>{currentTrack.artistName}</p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="v-icon-btn"
                style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
                aria-label="Decrease lyrics font size"
                onClick={() => setFontSize((s) => Math.max(14, s - 2))}
              >
                <Minus size={14} />
              </button>
              <button
                type="button"
                className="v-icon-btn"
                style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
                aria-label="Increase lyrics font size"
                onClick={() => setFontSize((s) => Math.min(24, s + 2))}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {!hasLyrics ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <Mic2 size={28} color="var(--v-text-muted)" />
              <div style={{ fontSize: 15, fontWeight: 600 }}>Lyrics unavailable</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 340 }}>
                No lyrics or verified timecodes exist for this instrumental or demonstration track. VELORA never fabricates synchronised lyrics.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '48dvh', overflowY: 'auto', paddingRight: 4 }}>
              <span style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                {currentTrack.hasVerifiedSync
                  ? 'Time-synced lyrics'
                  : 'Demonstration lyrics (unsynchronised — verified timestamps not attached)'}
              </span>
              {currentTrack.lyrics!.map((line, i) => (
                <p
                  key={i}
                  style={{
                    fontSize,
                    lineHeight: 1.55,
                    fontWeight: i === 0 ? 600 : 400,
                    color: i === 0 ? 'var(--v-text-primary)' : 'var(--v-text-secondary)',
                    minHeight: line === '' ? 10 : undefined,
                  }}
                >
                  {line}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </DialogModal>
  );
}
