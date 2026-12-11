import { FileAudio, Trash2, Upload } from 'lucide-react';
import { useRef } from 'react';
import { TrackRow } from '../../components/music/TrackRow';
import { usePlayer } from '../../context/PlayerContext';

export function LocalMusicSection() {
  const { localTracks, importLocalFiles, removeLocalTrack } = usePlayer();
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="v-card" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Browser Local Audio Picker</h2>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4, lineHeight: 1.5 }}>
            Select FLAC, WAV, ALAC, MP3, AAC, M4A, OGG, or Opus files from your device. VELORA inspects binary headers
            for format, sample rate, and bit depth and plays them locally via your browser without uploading files.
          </p>
        </div>
        <div>
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus,.alac"
            multiple
            className="visually-hidden"
            id="velora-local-audio-input"
            onChange={(e) => {
              if (e.target.files) {
                void importLocalFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <button type="button" className="v-btn v-btn--primary" onClick={() => inputRef.current?.click()}>
            <Upload size={16} /> Choose Audio Files
          </button>
        </div>
      </div>

      {localTracks.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <FileAudio size={30} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>No local audio files loaded</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 380 }}>
            Files you pick here play directly through VELORA's Web Audio 10-band equalizer in this session.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {localTracks.map((track, idx) => (
            <div key={track.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <TrackRow track={track} index={idx} queueIds={localTracks.map((t) => t.id)} />
              </div>
              <button
                type="button"
                className="v-icon-btn"
                aria-label={`Unload ${track.title}`}
                onClick={() => removeLocalTrack(track.id)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function LocalMusicPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>Local Music</h1>
      <LocalMusicSection />
    </div>
  );
}
