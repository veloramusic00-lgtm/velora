import { Camera, Check, KeyRound, LogIn, LogOut, Settings, Share2, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { DialogModal } from '../../components/ui/DialogModal';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { shareContent } from '../../platform';

export function ProfilePage() {
  const navigate = useNavigate();
  const { isAuthenticated, signOut, deleteAccount } = useAuthContext();
  const {
    profile,
    isProfileLoading,
    isUploadingAvatar,
    updateProfile,
    uploadProfileAvatar,
    notify,
  } = useAppState();
  const { history, likedTrackIds, playlists, getTrackById } = usePlayer();

  const [nameInput, setNameInput] = useState(profile.displayName);
  const [usernameInput, setUsernameInput] = useState(profile.username ?? '');
  const [bioInput, setBioInput] = useState(profile.bio ?? '');
  const [countryInput, setCountryInput] = useState(profile.countryCode ?? '');
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNameInput(profile.displayName);
    setUsernameInput(profile.username ?? '');
    setBioInput(profile.bio ?? '');
    setCountryInput(profile.countryCode ?? '');
  }, [profile.displayName, profile.username, profile.bio, profile.countryCode]);

  const recentTracks = history
    .slice(0, 4)
    .map((h) => getTrackById(h.trackId))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const handleSaveProfile = async () => {
    if (nameInput.trim().length < 2) {
      notify('Display name must be at least 2 characters.', 'warning');
      return;
    }
    const normalizedUsername = usernameInput.trim().toLowerCase();
    if (normalizedUsername && !/^[a-z0-9_.]{3,32}$/.test(normalizedUsername)) {
      notify('Username must be 3–32 characters using lowercase letters, numbers, underscores, or dots.', 'warning');
      return;
    }
    const normalizedCountry = countryInput.trim().toUpperCase();
    if (normalizedCountry && !/^[A-Z]{2}$/.test(normalizedCountry)) {
      notify('Country code must be a 2-letter ISO code (e.g. IN, US).', 'warning');
      return;
    }

    setSaving(true);
    const ok = await updateProfile({
      displayName: nameInput.trim(),
      username: normalizedUsername || null,
      bio: bioInput.trim(),
      countryCode: normalizedCountry || null,
    });
    setSaving(false);
    if (ok) notify('Profile updated', 'success');
  };

  const handleSignOut = async () => {
    const err = await signOut();
    if (err) {
      notify(err, 'error');
    } else {
      notify('Signed out of VELORA', 'info');
      navigate('/home');
    }
  };

  const handleDeleteAccount = async () => {
    if (deletePhrase.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    const err = await deleteAccount();
    setDeleting(false);
    if (err) {
      notify(err, 'error');
      return;
    }
    setDeleteConfirmOpen(false);
    notify('Your VELORA account and cloud data have been deleted.', 'info');
    navigate('/home');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      {!isAuthenticated && (
        <section
          className="v-card"
          style={{
            padding: 18,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            borderColor: 'var(--v-accent-border)',
            background: 'linear-gradient(135deg, rgba(239, 54, 70, 0.14), var(--v-surface-solid))',
          }}
        >
          <div style={{ flex: '1 1 240px' }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>Cloud Synchronization Inactive</div>
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
              Sign in or create a VELORA account to sync playlists, liked songs, listening history, and settings across devices.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link to="/auth" state={{ mode: 'signin', from: '/profile' }} className="v-btn v-btn--primary">
              <LogIn size={15} /> Sign In / Sign Up
            </Link>
          </div>
        </section>
      )}

      <header className="v-card" style={{ padding: 24, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
        <div style={{ position: 'relative', width: 96, height: 96, flexShrink: 0 }}>
          <div style={{ width: 96, height: 96, borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--v-border-strong)' }}>
            <ArtworkImage src={profile.avatarUrl} alt={profile.displayName} circular eager style={{ width: '100%', height: '100%' }} />
          </div>
          {isAuthenticated && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                aria-label="Upload profile avatar"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadProfileAvatar(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="v-icon-btn"
                disabled={isUploadingAvatar}
                aria-label="Change profile photo"
                onClick={() => fileInputRef.current?.click()}
                style={{ position: 'absolute', right: -4, bottom: -4, width: 34, height: 34, minWidth: 34, minHeight: 34 }}
              >
                <Camera size={15} />
              </button>
            </>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="v-badge" style={{ alignSelf: 'flex-start' }}>
            {isProfileLoading ? 'Syncing account...' : profile.accountMode}
          </span>
          <h1 style={{ fontSize: 28, fontWeight: 700 }}>{profile.displayName}</h1>
          <div style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            {profile.handle} • {profile.email ? `${profile.email} • ` : ''}Member since {profile.memberSince}
            {profile.countryCode ? ` • ${profile.countryCode}` : ''}
          </div>
          {profile.bio && (
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 2 }}>{profile.bio}</p>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
            <Link to="/settings" className="v-btn v-btn--secondary">
              <Settings size={15} /> Settings
            </Link>
            <Link to="/audio" className="v-btn v-btn--secondary">
              <SlidersHorizontal size={15} /> Audio Centre
            </Link>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => {
                void shareContent({
                  title: `${profile.displayName} (${profile.handle}) • VELORA`,
                  text: `Listening profile on VELORA (${likedTrackIds.length} liked tracks, ${playlists.length} playlists).`,
                  url: window.location.href,
                }).then((outcome) => {
                  if (outcome.cancelled) return;
                  if (outcome.ok && outcome.method === 'clipboard') {
                    notify('Profile link copied to clipboard', 'success');
                  } else if (!outcome.ok) {
                    notify('Unable to share profile right now', 'warning');
                  }
                });
              }}
            >
              <Share2 size={15} /> Share Profile
            </button>
            {isAuthenticated && (
              <>
                <Link to="/reset-password" className="v-btn v-btn--secondary">
                  <KeyRound size={15} /> Password
                </Link>
                <button type="button" className="v-btn v-btn--secondary" onClick={() => void handleSignOut()}>
                  <LogOut size={15} /> Sign Out
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Listening Stats */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        {[
          { label: 'Recently Played', value: history.length },
          { label: 'Liked Songs', value: likedTrackIds.length },
          { label: 'Playlists', value: playlists.length },
          { label: 'Favourite Genres', value: profile.favouriteGenres.length },
        ].map((stat) => (
          <div key={stat.label} className="v-card" style={{ padding: 16 }}>
            <div className="tabular-nums" style={{ fontSize: 24, fontWeight: 700 }}>{stat.value}</div>
            <div style={{ fontSize: 12, color: 'var(--v-text-muted)', marginTop: 2 }}>{stat.label}</div>
          </div>
        ))}
      </section>

      {/* Account Details */}
      <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Account Details</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label htmlFor="profile-display-name" style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
              Display name
            </label>
            <input
              id="profile-display-name"
              type="text"
              className="v-input"
              aria-label="Display name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
            />
          </div>

          {isAuthenticated && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label htmlFor="profile-username" style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                  Username
                </label>
                <input
                  id="profile-username"
                  type="text"
                  className="v-input"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="e.g. audiophile_listener"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label htmlFor="profile-country" style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                  Country code (ISO 2-letter)
                </label>
                <input
                  id="profile-country"
                  type="text"
                  maxLength={2}
                  className="v-input"
                  value={countryInput}
                  onChange={(e) => setCountryInput(e.target.value.toUpperCase())}
                  placeholder="IN"
                />
              </div>
            </>
          )}
        </div>

        {isAuthenticated && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label htmlFor="profile-bio" style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
              Listener bio
            </label>
            <input
              id="profile-bio"
              type="text"
              className="v-input"
              maxLength={500}
              value={bioInput}
              onChange={(e) => setBioInput(e.target.value)}
              placeholder="Audiophile preferences, setups, or favourite acoustic genres..."
            />
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <button
            type="button"
            className="v-btn v-btn--primary"
            disabled={saving}
            onClick={() => void handleSaveProfile()}
          >
            <Check size={15} /> {saving ? 'Saving...' : 'Save Profile'}
          </button>

          {isAuthenticated && (
            <button
              type="button"
              className="v-btn v-btn--ghost"
              style={{ color: 'var(--v-error)' }}
              onClick={() => {
                setDeletePhrase('');
                setDeleteConfirmOpen(true);
              }}
            >
              <Trash2 size={15} /> Delete Account
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
          {profile.favouriteGenres.map((g) => (
            <span key={g} className="v-pill">{g}</span>
          ))}
        </div>
      </section>

      {recentTracks.length > 0 && (
        <section>
          <div className="v-section-head">
            <h2 className="v-section-head__title">Recent Listening</h2>
            <Link to="/history" className="v-section-head__link">See All</Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recentTracks.map((t, i) => (
              <TrackRow key={`${t.id}-${i}`} track={t} />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Playlists</h2>
        {playlists.length === 0 ? (
          <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)' }}>
            No playlists saved yet. Visit <Link to="/library?tab=playlists" style={{ color: 'var(--v-accent-soft)' }}>Your Library</Link> to create one.
          </div>
        ) : (
          <div className="v-media-grid">
            {playlists.slice(0, 4).map((pl) => (
              <PlaylistCard key={pl.id} playlist={pl} />
            ))}
          </div>
        )}
      </section>

      <DialogModal
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete Account Permanently"
        maxWidth={440}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
            This permanently deletes your Supabase account, playlists, liked songs, listening history, settings, and uploaded images. Type <strong>DELETE</strong> to confirm.
          </p>
          <input
            type="text"
            className="v-input"
            aria-label="Type DELETE to confirm account deletion"
            value={deletePhrase}
            onChange={(e) => setDeletePhrase(e.target.value)}
            placeholder="DELETE"
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setDeleteConfirmOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="v-btn v-btn--primary"
              disabled={deleting || deletePhrase.trim().toUpperCase() !== 'DELETE'}
              style={{ backgroundColor: 'var(--v-error)' }}
              onClick={() => void handleDeleteAccount()}
            >
              {deleting ? 'Deleting...' : 'Permanently Delete'}
            </button>
          </div>
        </div>
      </DialogModal>
    </div>
  );
}
