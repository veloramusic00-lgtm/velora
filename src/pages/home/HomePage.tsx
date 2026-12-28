import { FileAudio, Heart, Play, RefreshCw, Search, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DiscoveryFilters, type DiscoveryFilterId } from '../../components/music/DiscoveryFilters';
import { HomeHeader } from '../../components/music/HomeHeader';
import { AlbumCard, ArtistCard, GenreCard, PlaylistCard } from '../../components/music/MediaCard';
import { PlaylistRow } from '../../components/music/PlaylistRow';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { HomeSkeleton } from '../../components/ui/Skeletons';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { GENRES } from '../../data/catalog';
import {
  deriveSkippedTrackIdsFromHistory,
  getPersonalizedRecommendations,
} from '../../music/discovery/PersonalizedRecommendations';

function SectionHeader({ title, to }: { title: string; to: string }) {
  return (
    <div className="sp-section-head">
      <h2 className="sp-section-head__title">{title}</h2>
      <Link to={to} className="sp-section-head__link">
        See All
      </Link>
    </div>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const { catalogBundle } = useAuthContext();
  const { settings, updateSettings, followedArtistIds } = useAppState();
  const {
    playlists,
    history,
    likedTrackIds,
    getTrackById,
    allTracks,
    discoveredTracks,
    isLoadingDiscovery,
    discoveryError,
    refreshDiscoveryFeed,
    localTracks,
    playTrack,
  } = usePlayer();
  const [filter, setFilter] = useState<DiscoveryFilterId>('all');

  const catalogAlbums = catalogBundle?.albums ?? [];
  const catalogArtists = catalogBundle?.artists ?? [];
  const catalogGenres = catalogBundle?.genres && catalogBundle.genres.length > 0 ? catalogBundle.genres : GENRES;

  const recentTracks = history
    .map((h) => getTrackById(h.trackId))
    .filter((t, idx, arr): t is NonNullable<typeof t> => Boolean(t) && arr.findIndex((x) => x?.id === t?.id) === idx)
    .slice(0, 8);
  const personalizedTracks = getPersonalizedRecommendations({
    tracks: allTracks,
    history: settings.privacy.saveListeningHistory ? history : [],
    likedTrackIds,
    followedArtistIds,
    skippedTrackIds: settings.privacy.saveListeningHistory
      ? deriveSkippedTrackIdsFromHistory(history)
      : [],
    playlistTrackIds: playlists.flatMap((playlist) => playlist.trackIds),
  });

  const visibleTracks = allTracks.filter((t) => {
    if (filter === 'popular') return t.isPopular || t.sourceKind === 'remote-url';
    if (filter === 'trending') return t.isTrending || t.sourceKind === 'remote-url';
    if (filter === 'new-releases') return t.isNewRelease || t.sourceKind === 'local-file';
    return true;
  });

  // Build unique Quick Picks grid (playlists + real recent/open tracks)
  const quickSeen = new Set<string>();
  const quickGridItems: Array<{ id: string; title: string; artworkUrl: string; to?: string; trackId?: string }> = [];

  for (const pl of playlists.slice(0, 3)) {
    if (!quickSeen.has(pl.id)) {
      quickSeen.add(pl.id);
      quickGridItems.push({
        id: pl.id,
        title: pl.title,
        artworkUrl: pl.artworkUrl,
        to: `/playlist/${pl.id}`,
      });
    }
  }
  for (const trk of [...recentTracks, ...discoveredTracks, ...localTracks]) {
    if (quickGridItems.length >= 5) break;
    if (!quickSeen.has(trk.id)) {
      quickSeen.add(trk.id);
      quickGridItems.push({
        id: trk.id,
        title: trk.title,
        artworkUrl: trk.artworkUrl,
        trackId: trk.id,
      });
    }
  }

  const showTracks = filter === 'all' || filter === 'popular' || filter === 'trending' || filter === 'new-releases';
  const filteredDiscovered = discoveredTracks.filter((t) => {
    if (filter === 'popular') return t.isPopular || t.sourceKind === 'remote-url';
    if (filter === 'trending') return t.isTrending || t.sourceKind === 'remote-url';
    if (filter === 'new-releases') return t.isNewRelease || t.sourceKind === 'local-file';
    return true;
  });
  const orderedDiscovered =
    filter === 'new-releases' ? [...localTracks, ...filteredDiscovered] : filteredDiscovered;
  const showPlaylists = filter === 'all' || filter === 'playlists' || filter === 'popular' || filter === 'trending' || filter === 'new-releases';
  const showAlbums = filter === 'all' || filter === 'albums' || filter === 'popular' || filter === 'trending' || filter === 'new-releases';
  const showArtists = filter === 'all' || filter === 'artists' || filter === 'popular';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <HomeHeader />

      {settings.general.demoOfflineMode && (
        <div
          role="status"
          className="v-card"
          style={{
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            borderColor: 'rgba(255, 164, 43, 0.35)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--v-warning)' }}>
            <WifiOff size={16} />
            Offline mode active — online discovery paused; local and offline saved files remain playable.
          </span>
          <button
            type="button"
            className="v-btn v-btn--secondary"
            style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
            onClick={() => updateSettings('general', { demoOfflineMode: false })}
          >
            Reconnect
          </button>
        </div>
      )}

      <DiscoveryFilters selected={filter} onSelect={setFilter} />

      {isLoadingDiscovery && discoveredTracks.length === 0 && allTracks.length === 0 ? (
        <HomeSkeleton />
      ) : (
        <>
          {/* Quick Picks */}
          <section aria-label="Quick picks">
            <div className="sp-quick-grid">
              <button
                type="button"
                className="sp-quick-tile"
                onClick={() => navigate('/library/liked')}
              >
                <div
                  className="sp-quick-tile__art"
                  style={{
                    background: 'linear-gradient(135deg, #450af5 0%, #8e8ee5 100%)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Heart size={20} fill="#ffffff" color="#ffffff" />
                </div>
                <span className="sp-quick-tile__title">
                  Liked Songs ({likedTrackIds.length})
                </span>
              </button>

              {quickGridItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="sp-quick-tile"
                  onClick={() => {
                    if (item.to) navigate(item.to);
                    else if (item.trackId) playTrack(item.trackId, discoveredTracks.map((t) => t.id));
                  }}
                >
                  <div className="sp-quick-tile__art">
                    <ArtworkImage src={item.artworkUrl} alt={item.title} style={{ width: '100%', height: '100%' }} />
                  </div>
                  <span className="sp-quick-tile__title">{item.title}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Live open-license discovery */}
          {showTracks && (
          <section aria-label="Trending Open Music">
            <SectionHeader
              title={filter === 'new-releases' ? 'New Releases & Local Imports' : 'Trending Open Music'}
              to={filter === 'new-releases' ? '/new-releases' : '/trending'}
            />
            {discoveryError && discoveredTracks.length === 0 ? (
              <div className="v-card" style={{ padding: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>Open Discovery Unavailable</div>
                  <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                    {discoveryError}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="v-btn v-btn--primary"
                    onClick={() => void refreshDiscoveryFeed()}
                  >
                    <RefreshCw size={14} /> Retry Feed
                  </button>
                  <Link to="/local-music" className="v-btn v-btn--secondary">
                    <FileAudio size={14} /> Local Music
                  </Link>
                </div>
              </div>
            ) : orderedDiscovered.length === 0 ? (
              <div className="v-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ fontSize: 16, fontWeight: 600 }}>
                  {discoveredTracks.length > 0 ? `No matches for "${filter}" filter` : 'Start Listening with Real Audio'}
                </div>
                <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 520 }}>
                  Import audio files from your device or browse eligible open-license streams.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Link to="/search" className="v-btn v-btn--primary">
                    <Search size={15} /> Find Music
                  </Link>
                  <Link to="/local-music" className="v-btn v-btn--secondary">
                    <FileAudio size={15} /> Import Local Files
                  </Link>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {orderedDiscovered.slice(0, 6).map((trk, i) => (
                  <TrackRow
                    key={trk.id}
                    track={trk}
                    index={i}
                    queueIds={orderedDiscovered.map((x) => x.id)}
                  />
                ))}
              </div>
            )}
          </section>
          )}

          {filter === 'artists' && catalogArtists.length === 0 && (
            <section aria-label="Artists empty state">
              <SectionHeader title="Artists" to="/search" />
              <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                No saved artists yet. Search for any artist in <Link to="/search" style={{ color: 'var(--v-accent-soft)' }}>Search</Link> or <Link to="/explore" style={{ color: 'var(--v-accent-soft)' }}>Explore</Link>.
              </div>
            </section>
          )}

          {filter === 'albums' && catalogAlbums.length === 0 && recentTracks.length === 0 && (
            <section aria-label="Albums empty state">
              <SectionHeader title="Albums" to="/explore" />
              <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                No saved albums yet. Explore releases or import local albums under <Link to="/local-music" style={{ color: 'var(--v-accent-soft)' }}>Local Music</Link>.
              </div>
            </section>
          )}

          {filter === 'playlists' && playlists.length === 0 && (
            <section aria-label="Playlists empty state">
              <SectionHeader title="Your Playlists" to="/library?tab=playlists" />
              <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                No playlists yet. Create your first playlist inside <Link to="/library?tab=playlists" style={{ color: 'var(--v-accent-soft)' }}>Your Library</Link>.
              </div>
            </section>
          )}

          {/* Local Imported Files */}
          {localTracks.length > 0 && (
            <section aria-label="Your Imported Local Audio">
              <SectionHeader title="Your Local Audio" to="/local-music" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {localTracks.slice(0, 5).map((trk, i) => (
                  <TrackRow key={trk.id} track={trk} index={i} queueIds={localTracks.map((x) => x.id)} />
                ))}
              </div>
            </section>
          )}

          {/* User Playlists */}
          {showPlaylists && playlists.length > 0 && (
            <section aria-label="Your Playlists">
              <SectionHeader title="Your Playlists" to="/library?tab=playlists" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {playlists.slice(0, 4).map((pl) => (
                  <PlaylistRow key={pl.id} playlist={pl} />
                ))}
              </div>
            </section>
          )}

          {/* Recently Played */}
          {showAlbums && (
            <section aria-label="Recently Played">
              <SectionHeader title="Recently Played" to="/history" />
              {recentTracks.length === 0 ? (
                <div className="v-card" style={{ padding: 16, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                  No listening history yet — play any track to populate your recent sessions.
                </div>
              ) : (
                <div className="sp-carousel">
                  {recentTracks.map((trk) => (
                    <button
                      key={trk.id}
                      type="button"
                      className="v-card v-card--interactive"
                      onClick={() => playTrack(trk.id, recentTracks.map((x) => x.id))}
                      style={{
                        width: 152,
                        flexShrink: 0,
                        padding: 10,
                        textAlign: 'left',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', aspectRatio: '1 / 1' }}>
                        <ArtworkImage src={trk.artworkUrl} alt={trk.title} style={{ width: '100%', height: '100%' }} />
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            right: 6,
                            bottom: 6,
                            width: 30,
                            height: 30,
                            borderRadius: '50%',
                            background: 'var(--v-accent)',
                            color: '#000',
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                        </span>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {trk.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--v-text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {trk.artistName}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {filter === 'all' && (
            <section aria-label="Based on your listening">
              <SectionHeader title="Based on Your Listening" to="/explore" />
              {personalizedTracks.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {personalizedTracks.slice(0, 6).map((track, index) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      index={index}
                      queueIds={personalizedTracks.map((item) => item.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="v-card" style={{ padding: 16, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                  Play or like a few tracks, or follow an artist, to build recommendations from your activity.
                  <Link to="/explore" style={{ color: 'var(--v-accent-soft)', marginLeft: 4 }}>
                    Explore music
                  </Link>
                </div>
              )}
            </section>
          )}

          {/* Cloud Catalogue Albums & Artists (only shown if populated by real backend releases) */}
          {showAlbums && catalogAlbums.length > 0 && (
            <section aria-label="Catalogue Albums">
              <SectionHeader title="Catalogue Albums" to="/explore" />
              <div className="sp-carousel">
                {catalogAlbums.slice(0, 8).map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showArtists && catalogArtists.length > 0 && (
            <section aria-label="Catalogue Artists">
              <SectionHeader title="Artists" to="/library?tab=artists" />
              <div className="sp-carousel">
                {catalogArtists.slice(0, 8).map((art) => (
                  <ArtistCard key={art.id} artist={art} compact />
                ))}
              </div>
            </section>
          )}

          {showPlaylists && playlists.length > 0 && (
            <section aria-label="Saved Playlists">
              <SectionHeader title="Saved Playlists" to="/library?tab=playlists" />
              <div className="sp-carousel">
                {playlists.map((pl) => (
                  <PlaylistCard key={pl.id} playlist={pl} compact />
                ))}
              </div>
            </section>
          )}

          {filter === 'all' && (
            <section aria-label="Browse Genres">
              <SectionHeader title="Browse Genres" to="/genres" />
              <div className="sp-genre-grid">
                {catalogGenres.slice(0, 6).map((genre) => (
                  <GenreCard key={genre.id} genre={genre} />
                ))}
              </div>
            </section>
          )}

          <footer style={{ fontSize: 12, color: 'var(--v-text-muted)', paddingTop: 4 }}>
            Showing {visibleTracks.length} available tracks across open discovery, local library &amp; cloud storage • Filter: {filter}
          </footer>
        </>
      )}
    </div>
  );
}
