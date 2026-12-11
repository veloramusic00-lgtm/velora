import { CheckCircle2, Download, Heart, Info, ListPlus, Mic2, Play, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { QualityBadge } from '../../components/ui/QualityBadge';
import { usePlayer } from '../../context/PlayerContext';
import { metadataResolver } from '../../music/metadata/services/MetadataResolver';
import type { MetadataMatchCandidate } from '../../music/metadata/types/metadata.types';
import { evaluateOfflineEligibility } from '../../music/offline/OfflineEligibility';
import { formatDuration } from '../../utils/format';

export function TrackDetailPage() {
  const { id } = useParams<{ id: string }>();
  const {
    allTracks,
    localImportDetails,
    playTrack,
    addToQueue,
    isLiked,
    toggleLike,
    setLyricsOpen,
    setAudioInfoOpen,
    downloadTrackOffline,
    offlineAssets,
  } = usePlayer();
  const importDetails = localImportDetails[id ?? ''];

  const [checkingMb, setCheckingMb] = useState(false);
  const [mbCandidate, setMbCandidate] = useState<MetadataMatchCandidate | null>(null);
  const [mbStatusText, setMbStatusText] = useState<string | null>(null);

  const track = allTracks.find((t) => t.id === id) ?? allTracks[0];
  if (!track) return null;
  const liked = isLiked(track.id);
  const isOfflineSaved = offlineAssets.some((a) => a.trackId === track.id);

  const eligibility = evaluateOfflineEligibility({
    trackId: track.id,
    sourceUrl: track.audioUrl ?? track.localObjectUrl ?? null,
    ownershipClass: track.storagePath
      ? 'user-owned'
      : track.downloadEligible
        ? 'open-license'
        : 'licensed-stream',
    downloadEligible: Boolean(track.downloadEligible || track.storagePath),
    licenseName: track.licenseName,
    licenseUrl: track.licenseUrl,
  });

  const handleVerifyMusicBrainz = async () => {
    setCheckingMb(true);
    setMbStatusText(null);
    try {
      const outcome = await metadataResolver.identifyTrack({
        title: track.title,
        artist: track.artistName,
        album: track.albumTitle,
        isrc: track.isrc ?? undefined,
        recordingMbid: track.musicbrainzRecordingId ?? undefined,
        durationSec: track.durationSec,
      });
      setMbCandidate(outcome.bestMatch);
      if (!outcome.bestMatch) {
        setMbStatusText('No MusicBrainz match found for this track.');
      }
    } catch {
      setMbStatusText('MusicBrainz metadata provider is currently unavailable.');
    } finally {
      setCheckingMb(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header className="v-card" style={{ padding: 24, display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'center' }}>
        <div style={{ width: 172, borderRadius: 18, overflow: 'hidden', flexShrink: 0 }}>
          <ArtworkImage src={track.artworkUrl} alt={track.title} eager style={{ width: '100%' }} />
        </div>
        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--v-accent-soft)' }}>
            Track Details • {track.language}
            {track.editionTag ? ` • ${track.editionTag}` : ''}
          </span>
          <h1 style={{ fontSize: 30, fontWeight: 700 }}>{track.title}</h1>
          <div style={{ fontSize: 14, color: 'var(--v-text-secondary)' }}>
            <Link to={`/artist/${track.artistId}`} style={{ color: 'var(--v-text-primary)', fontWeight: 600 }}>
              {track.artistName}
            </Link>
            <span> • </span>
            <Link to={`/album/${track.albumId}`}>{track.albumTitle}</Link>
            <span> • </span>
            <span className="tabular-nums">{formatDuration(track.durationSec)}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {track.audioMetadata.badges.map((b) => (
              <QualityBadge key={b} badge={b} />
            ))}
            {track.audioMetadata.isDemonstration && <QualityBadge badge="Demo" />}
            {isOfflineSaved && (
              <span className="v-badge" style={{ color: 'var(--v-accent-soft)' }}>
                <CheckCircle2 size={12} style={{ marginRight: 4 }} /> Saved Offline
              </span>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            <button type="button" className="v-btn v-btn--primary" onClick={() => playTrack(track.id)}>
              <Play size={16} fill="currentColor" /> Play
            </button>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => addToQueue(track.id)}>
              <ListPlus size={16} /> Add to Queue
            </button>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => toggleLike(track.id)}>
              <Heart size={16} fill={liked ? 'var(--v-accent)' : 'none'} color={liked ? 'var(--v-accent)' : 'currentColor'} />
              <span>{liked ? 'Favourited' : 'Favourite'}</span>
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => {
                playTrack(track.id);
                setLyricsOpen(true);
              }}
            >
              <Mic2 size={16} /> Lyrics
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => {
                playTrack(track.id);
                setAudioInfoOpen(true);
              }}
            >
              <Info size={16} /> Technical Audio
            </button>
            {eligibility.eligible && !isOfflineSaved && (
              <button
                type="button"
                className="v-btn v-btn--secondary"
                onClick={() => void downloadTrackOffline(track)}
              >
                <Download size={16} /> Save Offline
              </button>
            )}
          </div>
        </div>
      </header>

      <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Metadata Inspector &amp; Source Provenance</h2>
          <button
            type="button"
            className="v-btn v-btn--secondary"
            disabled={checkingMb}
            onClick={() => void handleVerifyMusicBrainz()}
          >
            <Sparkles size={15} />
            {checkingMb ? 'Querying MusicBrainz...' : 'Verify Metadata via MusicBrainz'}
          </button>
        </div>

        <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Verification Status</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>
              {mbCandidate?.status ?? track.metadataStatus ?? 'unmatched'}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>ISRC</dt>
            <dd className="tabular-nums" style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>
              {mbCandidate?.recording.primaryIsrc ?? track.isrc ?? 'Not assigned'}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>MusicBrainz Recording ID</dt>
            <dd className="tabular-nums" style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500, wordBreak: 'break-all' }}>
              {mbCandidate?.recording.mbid ?? track.musicbrainzRecordingId ?? 'Unlinked'}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Audio Source &amp; Licence</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>
              {track.licenseName ?? track.audioMetadata.audioSource ?? 'Catalogue Metadata Only'}
            </dd>
          </div>
        </dl>

        {mbCandidate && (
          <div className="v-glass" style={{ padding: 12, borderRadius: 12, fontSize: 12, color: 'var(--v-text-secondary)' }}>
            <strong style={{ color: 'var(--v-text-primary)' }}>
              MusicBrainz Match ({Math.round(mbCandidate.confidence * 100)}%):
            </strong>{' '}
            {mbCandidate.recording.title} by {mbCandidate.recording.artistName}
            {mbCandidate.matchReasons.length > 0 ? ` — ${mbCandidate.matchReasons.join(', ')}` : ''}
          </div>
        )}
        {mbStatusText && (
          <div style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>{mbStatusText}</div>
        )}
      </section>

      <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 17, fontWeight: 600 }}>Audio Technical Report (Reported vs Verified)</h2>
        <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Codec &amp; Container</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>
              {track.audioMetadata.codec} ({track.audioMetadata.playbackFormat})
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Sample Rate &amp; Bit Depth</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>
              {track.audioMetadata.sampleRate} • {track.audioMetadata.bitDepth}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Signature Verification</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>
              {track.audioMetadata.verifiedBySignature
                ? 'Verified Binary Header'
                : 'Metadata / Stream Header Only'}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Quality Classification</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>
              {importDetails?.qualityReport.qualityLabel ??
                (track.audioMetadata.badges.includes('High Resolution')
                  ? 'Hi-Res Lossless'
                  : track.audioMetadata.badges.includes('Lossless')
                    ? 'Lossless'
                    : track.audioMetadata.codec)}
            </dd>
          </div>
        </dl>
        {importDetails?.qualityReport.suspiciousUpsample && (
          <div style={{ fontSize: 12, color: 'var(--v-warning)' }}>
            Upsample Check: {importDetails.qualityReport.suspiciousReasons.join(' ')}
          </div>
        )}
      </section>
    </div>
  );
}
