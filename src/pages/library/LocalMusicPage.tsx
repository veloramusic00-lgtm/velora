import {
  AlertTriangle,
  Check,
  CloudUpload,
  FileAudio,
  FolderOpen,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { TrackRow } from '../../components/music/TrackRow';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { trackIdentifier, type IdentificationOutcome } from '../../music/identification/TrackIdentifier';

export function LocalMusicSection({ searchQuery = '' }: { searchQuery?: string }) {
  const { notify } = useAppState();
  const { isAuthenticated } = useAuthContext();
  const {
    localTracks,
    localImportDetails,
    importLocalFiles,
    removeLocalTrack,
    applyVerifiedMetadataToLocalTrack,
    uploadLocalTrackToCloud,
  } = usePlayer();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [identifyingId, setIdentifyingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [reviewMap, setReviewMap] = useState<Record<string, IdentificationOutcome>>({});

  const handleIdentify = async (trackId: string, file?: File, artistHint?: string, titleHint?: string) => {
    if (!file) return;
    setIdentifyingId(trackId);
    try {
      const outcome = await trackIdentifier.identifyLocalFile({
        file,
        overrideTitle: titleHint,
        overrideArtist: artistHint === 'Local File' ? undefined : artistHint,
      });
      setReviewMap((prev) => ({ ...prev, [trackId]: outcome }));
    } catch {
      notify('Unable to identify track metadata right now.', 'warning');
    } finally {
      setIdentifyingId(null);
    }
  };

  const cleanQuery = searchQuery.trim().toLowerCase();
  const visibleLocalTracks = cleanQuery
    ? localTracks.filter(
        (t) =>
          t.title.toLowerCase().includes(cleanQuery) ||
          t.artistName.toLowerCase().includes(cleanQuery) ||
          t.albumTitle.toLowerCase().includes(cleanQuery)
      )
    : localTracks;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="v-card" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Browser Local Audio &amp; Folder Importer</h2>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4, lineHeight: 1.5 }}>
            Select individual files or folders in supported browsers (FLAC, WAV, AIFF, ALAC, MP3, AAC, M4A, OGG, Opus).
            Tags and artwork are extracted where supported; technical properties are shown only when inspected from file headers.
            Files stay on this device unless you explicitly save a copy to your private cloud vault.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.flac,.aiff,.aif,.m4a,.aac,.ogg,.opus,.alac"
            multiple
            className="visually-hidden"
            id="velora-local-audio-input"
            aria-label="Choose audio files from device"
            onChange={(e) => {
              if (e.target.files) {
                void importLocalFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="visually-hidden"
            id="velora-local-folder-input"
            aria-label="Choose audio folder from device"
            {...({ webkitdirectory: '' } as Record<string, string>)}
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
          <button type="button" className="v-btn v-btn--secondary" onClick={() => folderInputRef.current?.click()}>
            <FolderOpen size={16} /> Import Folder
          </button>
        </div>
      </div>

      {visibleLocalTracks.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <FileAudio size={30} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>
            {cleanQuery ? `No local audio files match "${searchQuery}"` : 'No local audio files loaded'}
          </div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 400 }}>
            Files you pick here play directly through VELORA's Web Audio 10-band equalizer in this session. You can
            optionally identify tags via MusicBrainz or save personal copies to your private cloud vault.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {visibleLocalTracks.map((track, idx) => {
            const pendingReview = reviewMap[track.id];
            const isIdentifying = identifyingId === track.id;
            const isUploading = uploadingId === track.id;
            const details = localImportDetails[track.id];

            return (
              <div key={track.id} className="v-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <TrackRow track={track} index={idx} queueIds={visibleLocalTracks.map((t) => t.id)} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {track.localFile && (
                      <button
                        type="button"
                        className="v-btn v-btn--secondary"
                        disabled={isIdentifying}
                        onClick={() => void handleIdentify(track.id, track.localFile, track.artistName, track.title)}
                        style={{ fontSize: 12, padding: '6px 10px' }}
                      >
                        <Sparkles size={14} />
                        {isIdentifying ? 'Identifying...' : 'Identify Metadata'}
                      </button>
                    )}
                    {isAuthenticated && track.localFile && !track.storagePath && (
                      <button
                        type="button"
                        className="v-btn v-btn--secondary"
                        disabled={isUploading}
                        onClick={async () => {
                          setUploadingId(track.id);
                          try {
                            await uploadLocalTrackToCloud(track.id);
                          } finally {
                            setUploadingId(null);
                          }
                        }}
                        style={{ fontSize: 12, padding: '6px 10px' }}
                      >
                        <CloudUpload size={14} />
                        {isUploading ? 'Saving...' : 'Save to Vault'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="v-icon-btn"
                      aria-label={`Unload ${track.title}`}
                      onClick={() => removeLocalTrack(track.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {details && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 8,
                      alignItems: 'center',
                      fontSize: 11,
                      color: 'var(--v-text-secondary)',
                      padding: '0 8px 4px',
                    }}
                  >
                    <span className="v-badge">{details.qualityReport.qualityLabel}</span>
                    <span className="v-badge">Mode: {details.qualityReport.bitrateMode}</span>
                    {details.sha256 && (
                      <span className="v-badge tabular-nums">
                        SHA-256: {details.sha256.slice(0, 12)}...
                      </span>
                    )}
                    {details.duplicateOutcome.relationship !== 'unique' && (
                      <span className="v-badge" style={{ color: 'var(--v-warning)' }}>
                        Duplicate check: {details.duplicateOutcome.relationship}
                      </span>
                    )}
                    {details.qualityReport.suspiciousUpsample && (
                      <span
                        className="v-badge"
                        style={{ color: 'var(--v-warning)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <AlertTriangle size={11} /> Upsample Alert:{' '}
                        {details.qualityReport.suspiciousReasons[0] ?? '24-bit padded LSBs'}
                      </span>
                    )}
                  </div>
                )}

                {pendingReview && (
                  <div
                    className="v-glass"
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    {pendingReview.bestMatch ? (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 220 }}>
                          {pendingReview.artwork && (
                            <img
                              src={pendingReview.artwork.thumbUrl}
                              alt={pendingReview.bestMatch.recording.title}
                              style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover' }}
                            />
                          )}
                          <div style={{ fontSize: 12 }}>
                            <strong>
                              {pendingReview.bestMatch.recording.title} — {pendingReview.bestMatch.recording.artistName}
                            </strong>
                            <div style={{ color: 'var(--v-text-secondary)', marginTop: 2 }}>
                              Status: {pendingReview.verificationStatus} ({Math.round(pendingReview.bestMatch.confidence * 100)}%)
                              {pendingReview.bestMatch.recording.primaryIsrc
                                ? ` • ISRC: ${pendingReview.bestMatch.recording.primaryIsrc}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="v-btn v-btn--primary"
                            style={{ fontSize: 12, padding: '6px 10px' }}
                            onClick={() => {
                              applyVerifiedMetadataToLocalTrack(track.id, pendingReview);
                              setReviewMap((prev) => {
                                const copy = { ...prev };
                                delete copy[track.id];
                                return copy;
                              });
                            }}
                          >
                            <Check size={14} /> Apply Match
                          </button>
                          <button
                            type="button"
                            className="v-icon-btn"
                            aria-label="Reject suggested match"
                            onClick={() =>
                              setReviewMap((prev) => {
                                const copy = { ...prev };
                                delete copy[track.id];
                                return copy;
                              })
                            }
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>No high-confidence MusicBrainz match found for "{pendingReview.hints.title}".</span>
                        <button
                          type="button"
                          className="v-icon-btn"
                          aria-label="Dismiss review"
                          onClick={() =>
                            setReviewMap((prev) => {
                              const copy = { ...prev };
                              delete copy[track.id];
                              return copy;
                            })
                          }
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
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
      <PrivateCloudAudioSection />
    </div>
  );
}

function PrivateCloudAudioSection() {
  const { privateAudioTracks, deletePrivateAudioTrack } = usePlayer();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (privateAudioTracks.length === 0) return null;

  return (
    <section aria-label="Private Cloud Audio" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <h2 style={{ fontSize: 18, fontWeight: 600 }}>Private Cloud Audio</h2>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          Owner-only files stream from signed URLs. Deleting a track removes its private storage object.
        </p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {privateAudioTracks.map((track, index) => {
          const isDeleting = deletingId === track.id;
          const isConfirming = confirmingId === track.id;
          return (
            <div key={track.id} className="v-card" style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <TrackRow track={track} index={index} queueIds={privateAudioTracks.map((item) => item.id)} />
              </div>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                disabled={isDeleting}
                onClick={async () => {
                  if (!isConfirming) {
                    setConfirmingId(track.id);
                    return;
                  }
                  setDeletingId(track.id);
                  try {
                    if (await deletePrivateAudioTrack(track.id)) setConfirmingId(null);
                  } finally {
                    setDeletingId(null);
                  }
                }}
                aria-label={isConfirming ? `Confirm deletion of ${track.title}` : `Delete ${track.title} from private cloud`}
                style={{ fontSize: 12, padding: '6px 10px' }}
              >
                <Trash2 size={14} />
                {isDeleting ? 'Deleting...' : isConfirming ? 'Confirm delete' : 'Delete'}
              </button>
              {isConfirming && !isDeleting && (
                <button type="button" className="v-btn v-btn--ghost" onClick={() => setConfirmingId(null)}>
                  Cancel
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
