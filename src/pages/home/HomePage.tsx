import { RefreshCw, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DiscoveryFilters, type DiscoveryFilterId } from '../../components/music/DiscoveryFilters';
import { FeaturedCollectionCard } from '../../components/music/FeaturedCollectionCard';
import { HomeHeader } from '../../components/music/HomeHeader';
import { AlbumCard, ArtistCard, GenreCard, PlaylistCard } from '../../components/music/MediaCard';
import { PlaylistRow } from '../../components/music/PlaylistRow';
import { HomeSkeleton } from '../../components/ui/Skeletons';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS, GENRES } from '../../data/catalog';

function SectionHeader({ title, to }: { title: string; to: string }) {
  return (
    <div className="v-section-head">
      <h2 className="v-section-head__title">{title}</h2>
      <Link to={to} className="v-section-head__link">
        See All
      </Link>
    </div>
  );
}

export function HomePage() {
  const { settings, updateSettings } = useAppState();
  const { playlists, history, getTrackById, allTracks } = usePlayer();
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

  const visibleTracksCount = allTracks.filter((t) => {
    if (filter === 'popular') return t.isPopular;
    if (filter === 'trending') return t.isTrending;
    if (filter === 'new-releases') return t.isNewRelease;
    return true;
  }).length;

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
            borderColor: 'rgba(240, 199, 121, 0.35)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--v-warning)' }}>
            <WifiOff size={16} />
            Offline mode active — streaming catalogue unavailable; local files and demo cache remain playable.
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
            Simulated error state for frontend verification. Retry to restore the local discovery catalogue.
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
          {/* Reference Primary Viewport Block 1: Top Trending */}
          <section aria-label="Top Trending">
            <SectionHeader title="Top Trending" to="/trending" />
            {featuredPlaylist && <FeaturedCollectionCard playlist={featuredPlaylist} />}
          </section>

          {/* Reference Primary Viewport Block 2: Top Playlists */}
          <section aria-label="Top Playlists">
            <SectionHeader title="Top Playlists" to="/library?tab=playlists" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {topPlaylists.map((pl) => (
                <PlaylistRow key={pl.id} playlist={pl} />
              ))}
            </div>
          </section>

          {/* 1. Recently Played */}
          <section aria-label="Recently Played">
            <SectionHeader title="Recently Played" to="/history" />
            {recentAlbums.length === 0 ? (
              <div className="v-card" style={{ padding: 16, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                No listening history yet — start any track above or explore Made for You below.
              </div>
            ) : (
              <div className="v-hscroll">
                {recentAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} compact />
                ))}
              </div>
            )}
          </section>

          {/* 2. Continue Listening */}
          <section aria-label="Continue Listening">
            <SectionHeader title="Continue Listening" to="/explore" />
            <div className="v-hscroll">
              {continueAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* 3. Made for You */}
          <section aria-label="Made for You">
            <SectionHeader title="Made for You" to="/explore" />
            <div className="v-hscroll">
              {madeForYouAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* 4. Popular Hindi Music */}
          <section aria-label="Popular Hindi Music">
            <SectionHeader title="Popular Hindi Music" to="/genre/genre-hindi-indie" />
            <div className="v-hscroll">
              {hindiAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* 5. Popular English Music */}
          <section aria-label="Popular English Music">
            <SectionHeader title="Popular English Music" to="/genre/genre-rock" />
            <div className="v-hscroll">
              {englishAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* 6. New Releases */}
          <section aria-label="New Releases">
            <SectionHeader title="New Releases" to="/new-releases" />
            <div className="v-hscroll">
              {newReleaseAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* 7. Trending Albums */}
          <section aria-label="Trending Albums">
            <SectionHeader title="Trending Albums" to="/trending" />
            <div className="v-hscroll">
              {trendingAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* 8. Popular Artists */}
          <section aria-label="Popular Artists">
            <SectionHeader title="Popular Artists" to="/library?tab=artists" />
            <div className="v-hscroll">
              {ARTISTS.map((art) => (
                <ArtistCard key={art.id} artist={art} compact />
              ))}
            </div>
          </section>

          {/* 9. Recommended Playlists */}
          <section aria-label="Recommended Playlists">
            <SectionHeader title="Recommended Playlists" to="/library?tab=playlists" />
            <div className="v-hscroll">
              {playlists.map((pl) => (
                <PlaylistCard key={pl.id} playlist={pl} compact />
              ))}
            </div>
          </section>

          {/* 10. Favourite Genres */}
          <section aria-label="Favourite Genres">
            <SectionHeader title="Favourite Genres" to="/genres" />
            <div className="v-media-grid">
              {GENRES.slice(0, 6).map((genre) => (
                <GenreCard key={genre.id} genre={genre} />
              ))}
            </div>
          </section>

          {/* 11. Recently Added */}
          <section aria-label="Recently Added">
            <SectionHeader title="Recently Added" to="/new-releases" />
            <div className="v-hscroll">
              {recentlyAddedAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* 12. Based on Your Listening */}
          <section aria-label="Based on Your Listening">
            <SectionHeader title="Based on Your Listening" to="/explore" />
            <div className="v-hscroll">
              {basedOnListeningAlbums.map((alb) => (
                <AlbumCard key={alb.id} album={alb} compact />
              ))}
            </div>
          </section>

          {/* Subtle Demonstration Note */}
          <footer style={{ fontSize: 12, color: 'var(--v-text-muted)', paddingTop: 8 }}>
            Showing {visibleTracksCount} demonstration tracks across {ALBUMS.length} albums • Filter: {filter}
          </footer>
        </>
      )}
    </div>
  );
}
