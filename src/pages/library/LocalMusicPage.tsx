import {
  AlertTriangle,
  Check,
  CloudUpload,
  FileAudio,
  FolderOpen,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { TrackRow } from '../../components/music/TrackRow';
import { AddMusicNav } from '../../components/library/AddMusicNav';
import { ConversionPanel } from '../../components/library/ConversionPanel';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { trackIdentifier, type IdentificationOutcome } from '../../music/identification/TrackIdentifier';
import { isNativeAndroidPlaybackAvailable } from '../../platform/nativePlaybackBridge';

export function LocalMusicSection({ searchQuery = '' }: { searchQuery?: string }) {
  const { notify } = useAppState();
  const { isAuthenticated } = useAuthContext();
  const {
    localTracks,
    localImportDetails,
    importLocalFiles,
    importAndroidLocalFiles,
    importAndroidLocalFolder,
    rescanAndroidLocalLibrary,
    androidLibraryError,
    removeLocalTrack,
    applyVerifiedMetadataToLocalTrack,
    uploadLocalTrackToCloud,
  } = usePlayer();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [identifyingId, setIdentifyingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [reviewMap, setReviewMap] = useState<Record<string, IdentificationOutcome>>({});
  const [androidLibraryBusy, setAndroidLibraryBusy] = useState(false);
  const [androidLibraryActionError, setAndroidLibraryActionError] = useState<string | null>(null);
  const [groupBy, setGroupBy] = useState<'tracks' | 'albums' | 'artists' | 'genres'>('tracks');
  const isAndroid = isNativeAndroidPlaybackAvailable();

  const runAndroidLibraryAction = async (action: () => Promise<number>) => {
    setAndroidLibraryBusy(true);
    setAndroidLibraryActionError(null);
    try {
      await action();
    } catch (error) {
      setAndroidLibraryActionError(
        error instanceof Error ? error.message : 'Android local library operation failed.'
      );
    } finally {
      setAndroidLibraryBusy(false);
    }
  };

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
  const localTrackGroups = (() => {
    if (groupBy === 'tracks') {
      return [{ key: 'all', title: '', tracks: visibleLocalTracks }];
    }

    const groups = new Map<string, { title: string; tracks: typeof visibleLocalTracks }>();
    for (const track of visibleLocalTracks) {
      const key =
        groupBy === 'albums'
          ? `${track.artistId}:${track.albumId}`
          : groupBy === 'artists'
            ? track.artistId
            : track.genreIds[0] ?? 'unknown-genre';
      const title =
        groupBy === 'albums'
          ? `${track.albumTitle} — ${track.artistName}`
          : groupBy === 'artists'
            ? track.artistName
            : track.genreIds[0] ?? 'Unknown Genre';
      const group = groups.get(key) ?? { title, tracks: [] };
      group.tracks.push(track);
      groups.set(key, group);
    }
    return Array.from(groups, ([key, group]) => ({ key, ...group }));
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="v-card" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>
            {isAndroid ? 'Android Local Music Library' : 'Browser Local Audio & Folder Importer'}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4, lineHeight: 1.5 }}>
            {isAndroid
              ? 'Choose audio files or a folder with Android’s system picker. VELORA stores read access and rebuilds your index after restart. Your original files are never deleted or overwritten.'
              : 'Select files or folders (FLAC, WAV, AIFF, ALAC, MP3, AAC, M4A, OGG, Opus). VELORA never deletes or overwrites your original files. They stay on this device unless you choose to save a copy to your private cloud library.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!isAndroid && (
            <>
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
            </>
          )}
          {isAndroid && (
            <>
              <button
                type="button"
                className="v-btn v-btn--primary"
                disabled={androidLibraryBusy}
                onClick={() => void runAndroidLibraryAction(importAndroidLocalFiles)}
              >
                <Upload size={16} /> Choose Audio Files
              </button>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                disabled={androidLibraryBusy}
                onClick={() => void runAndroidLibraryAction(importAndroidLocalFolder)}
              >
                <FolderOpen size={16} /> Import Folder
              </button>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                disabled={androidLibraryBusy}
                onClick={() => void runAndroidLibraryAction(rescanAndroidLocalLibrary)}
              >
                <RefreshCw size={16} /> Rescan
              </button>
            </>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--v-text-secondary)' }}>
            Organize
            <select
              aria-label="Organize local music"
              className="v-input"
              style={{ width: 'auto', minHeight: 36, padding: '4px 10px', fontSize: 12.5 }}
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value as typeof groupBy)}
            >
              <option value="tracks">Tracks</option>
              <option value="albums">Albums</option>
              <option value="artists">Artists</option>
              <option value="genres">Genres</option>
            </select>
          </label>
        </div>
      </div>

      {(androidLibraryError || androidLibraryActionError) && (
        <div className="v-card" role="alert" style={{ padding: 12, color: 'var(--v-warning)' }}>
          {androidLibraryActionError ?? androidLibraryError}
        </div>
      )}

      {visibleLocalTracks.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <FileAudio size={30} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>
            {cleanQuery ? `No local audio files match "${searchQuery}"` : 'No local audio files loaded'}
          </div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 400 }}>
            {isAndroid
              ? 'Import a file or folder to build your persistent Android library. Files remain on their original storage provider.'
              : "Files you pick here play directly through VELORA's Web Audio 10-band equalizer in this session. You can optionally identify tags or save personal copies to your private cloud vault."}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {localTrackGroups.map((group) => (
            <section key={group.key} aria-label={group.title || 'Local tracks'}>
              {group.title && <h3 style={{ margin: '4px 4px 10px', fontSize: 15 }}>{group.title}</h3>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {group.tracks.map((track, idx) => {
            const pendingReview = reviewMap[track.id];
            const isIdentifying = identifyingId === track.id;
            const isUploading = uploadingId === track.id;
            const details = localImportDetails[track.id];

            return (
              <div key={track.id} className="v-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <TrackRow track={track} index={idx} queueIds={visibleLocalTracks.map((t) => t.id)} />
                    {track.externalIdentifiers?.accessStatus &&
                      track.externalIdentifiers.accessStatus !== 'available' && (
                        <div role="status" style={{ padding: '4px 12px', fontSize: 11, color: 'var(--v-warning)' }}>
                          {track.externalIdentifiers.accessStatus === 'permission-revoked'
                            ? 'Android file permission was revoked. Re-import the file or folder to restore access.'
                            : track.externalIdentifiers.accessStatus === 'missing'
                              ? 'File is missing from its indexed location.'
                              : 'Android could not identify a supported audio stream in this file.'}
                        </div>
                      )}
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
                        <span>No confident metadata match found for "{pendingReview.hints.title}".</span>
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
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export function LocalMusicPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <div>
        <h1 style={{ fontSize: 28, fontWeight: 600 }}>Local Music</h1>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          Play audio directly from your device without altering or deleting original files.
        </p>
      </div>
      <AddMusicNav active="local" />
      <LocalMusicSection />
      <ConversionPanel />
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
