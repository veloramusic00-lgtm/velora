import { Heart, RefreshCw, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DiscoveryFilters, type DiscoveryFilterId } from '../../components/music/DiscoveryFilters';
import { FeaturedCollectionCard } from '../../components/music/FeaturedCollectionCard';
import { HomeHeader } from '../../components/music/HomeHeader';
import { AlbumCard, ArtistCard, GenreCard, PlaylistCard } from '../../components/music/MediaCard';
import { PlaylistRow } from '../../components/music/PlaylistRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { HomeSkeleton } from '../../components/ui/Skeletons';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS, GENRES } from '../../data/catalog';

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
  const { settings, updateSettings } = useAppState();
  const { playlists, history, likedTrackIds, getTrackById, allTracks } = usePlayer();
  const [filter, setFilter] = useState<DiscoveryFilterId>('all');
  const [simulatedError, setSimulatedError] = useState(false);
  const [simulatedLoading, setSimulatedLoading] = useState(false);

  const featuredPlaylist =
    filter === 'popular'
      ? playlists.find((p) => p.id === 'pl-midnight-confessions') ?? playlists[0]
      : filter === 'new-releases'
      ? playlists.find((p) => p.id === 'pl-hindi-night-room') ?? playlists[0]
      : playlists.find((p) => p.isFeatured) ?? playlists[0];

  const topPlaylists = playlists.slice(1, 4);

  const recentAlbums = history
    .map((h) => {
      const trk = getTrackById(h.trackId);
      return trk ? ALBUMS.find((a) => a.id === trk.albumId) : undefined;
    })
    .filter((a, idx, arr): a is NonNullable<typeof a> => Boolean(a) && arr.findIndex((x) => x?.id === a?.id) === idx);

  const hindiAlbums = ALBUMS.filter((a) => a.language === 'Hindi');
  const englishAlbums = ALBUMS.filter(
    (a) => a.language === 'English' && a.id !== 'alb-fock-fest-2025'
  );
  const newReleaseAlbums = ALBUMS.filter(
    (a) => a.isNewRelease && !englishAlbums.slice(0, 3).some((e) => e.id === a.id)
  );
  const trendingAlbums = ALBUMS.filter(
    (a) => a.isTrending && !newReleaseAlbums.some((n) => n.id === a.id)
  );
  const continueAlbums = ALBUMS.filter(
    (a) => !trendingAlbums.some((t) => t.id === a.id) && a.id !== 'alb-fock-fest-2025'
  ).slice(0, 5);
  const madeForYouAlbums = [ALBUMS[2], ALBUMS[4], ALBUMS[5], ALBUMS[6], ALBUMS[8]].filter(Boolean);
  const recentlyAddedAlbums = [ALBUMS[10], ALBUMS[9], ALBUMS[7], ALBUMS[4], ALBUMS[1]].filter(Boolean);
  const basedOnListeningAlbums = [ALBUMS[3], ALBUMS[5], ALBUMS[6], ALBUMS[8], ALBUMS[2]].filter(Boolean);

  const quickGridItems = [
    ...playlists.slice(0, 3).map((p) => ({
      id: p.id,
      title: p.title,
      artworkUrl: p.artworkUrl,
      to: `/playlist/${p.id}`,
    })),
    ...ALBUMS.slice(0, 2).map((a) => ({
      id: a.id,
      title: a.title,
      artworkUrl: a.artworkUrl,
      to: `/album/${a.id}`,
    })),
  ];

  const visibleTracksCount = allTracks.filter((t) => {
    if (filter === 'popular') return t.isPopular;
    if (filter === 'trending') return t.isTrending;
    if (filter === 'new-releases') return t.isNewRelease;
    return true;
  }).length;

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
            Offline mode active — streaming catalogue unavailable; local files remain playable.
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

      {simulatedLoading ? (
        <HomeSkeleton />
      ) : simulatedError ? (
        <div className="v-card" style={{ padding: 28, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Unable to refresh discovery feed</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            Retry to restore the discovery catalogue.
          </p>
          <button
            type="button"
            className="v-btn v-btn--primary"
            onClick={() => {
              setSimulatedLoading(true);
              window.setTimeout(() => {
                setSimulatedLoading(false);
                setSimulatedError(false);
              }, 350);
            }}
          >
            <RefreshCw size={15} /> Retry
          </button>
        </div>
      ) : (
        <>
          {/* Spotify Android 2-Column Quick-Access Grid */}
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
                  onClick={() => navigate(item.to)}
                >
                  <div className="sp-quick-tile__art">
                    <ArtworkImage src={item.artworkUrl} alt={item.title} style={{ width: '100%', height: '100%' }} />
                  </div>
                  <span className="sp-quick-tile__title">{item.title}</span>
                </button>
              ))}
            </div>
          </section>

          {showPlaylists && (
            <section aria-label="Top Trending">
              <SectionHeader title="Top Trending" to="/trending" />
              {featuredPlaylist && <FeaturedCollectionCard playlist={featuredPlaylist} />}
            </section>
          )}

          {showPlaylists && (
            <section aria-label="Top Playlists">
              <SectionHeader title="Top Playlists" to="/library?tab=playlists" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {topPlaylists.map((pl) => (
                  <PlaylistRow key={pl.id} playlist={pl} />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="Recently Played">
              <SectionHeader title="Recently Played" to="/history" />
              {recentAlbums.length === 0 ? (
                <div className="v-card" style={{ padding: 16, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                  No listening history yet — play any track to populate your recent mixes.
                </div>
              ) : (
                <div className="sp-carousel">
                  {recentAlbums.map((alb) => (
                    <AlbumCard key={alb.id} album={alb} compact />
                  ))}
                </div>
              )}
            </section>
          )}

          {showAlbums && (
            <section aria-label="Made for You">
              <SectionHeader title="Made for You" to="/explore" />
              <div className="sp-carousel">
                {madeForYouAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="Continue Listening">
              <SectionHeader title="Continue Listening" to="/explore" />
              <div className="sp-carousel">
                {continueAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="Popular Hindi Music">
              <SectionHeader title="Popular Hindi Music" to="/genre/genre-hindi-indie" />
              <div className="sp-carousel">
                {hindiAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="Popular English Music">
              <SectionHeader title="Popular English Music" to="/genre/genre-rock" />
              <div className="sp-carousel">
                {englishAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="New Releases">
              <SectionHeader title="New Releases" to="/new-releases" />
              <div className="sp-carousel">
                {newReleaseAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="Trending Albums">
              <SectionHeader title="Trending Albums" to="/trending" />
              <div className="sp-carousel">
                {trendingAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showArtists && (
            <section aria-label="Popular Artists">
              <SectionHeader title="Popular Artists" to="/library?tab=artists" />
              <div className="sp-carousel">
                {ARTISTS.map((art) => (
                  <ArtistCard key={art.id} artist={art} compact />
                ))}
              </div>
            </section>
          )}

          {showPlaylists && (
            <section aria-label="Recommended Playlists">
              <SectionHeader title="Recommended Playlists" to="/library?tab=playlists" />
              <div className="sp-carousel">
                {playlists.map((pl) => (
                  <PlaylistCard key={pl.id} playlist={pl} compact />
                ))}
              </div>
            </section>
          )}

          {filter === 'all' && (
            <section aria-label="Favourite Genres">
              <SectionHeader title="Browse Genres" to="/genres" />
              <div className="sp-genre-grid">
                {GENRES.slice(0, 6).map((genre) => (
                  <GenreCard key={genre.id} genre={genre} />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="Recently Added">
              <SectionHeader title="Recently Added" to="/new-releases" />
              <div className="sp-carousel">
                {recentlyAddedAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          {showAlbums && (
            <section aria-label="Based on Your Listening">
              <SectionHeader title="Based on Your Listening" to="/explore" />
              <div className="sp-carousel">
                {basedOnListeningAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            </section>
          )}

          <footer style={{ fontSize: 12, color: 'var(--v-text-muted)', paddingTop: 4 }}>
            Showing {visibleTracksCount} catalogue tracks across {ALBUMS.length} releases • Filter: {filter}
          </footer>
        </>
      )}
    </div>
  );
}
