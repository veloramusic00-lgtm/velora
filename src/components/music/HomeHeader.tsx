import { Bell, Search, Settings, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { ArtworkImage } from '../ui/ArtworkImage';
import { DialogModal } from '../ui/DialogModal';

export function HomeHeader() {
  const navigate = useNavigate();
  const {
    profile,
    settings,
    updateSettings,
    activityNotices,
    unreadActivityCount,
    markAllActivitiesRead,
    clearActivities,
  } = useAppState();
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))',
        marginBottom: 4,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <button
          type="button"
          onClick={() => navigate('/profile')}
          aria-label={`Open ${profile.displayName}'s profile`}
          style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            overflow: 'hidden',
            flexShrink: 0,
            backgroundColor: '#282828',
          }}
        >
          <ArtworkImage
            src={profile.avatarUrl}
            alt={`${profile.displayName} avatar`}
            circular
            eager
            style={{ width: '100%', height: '100%' }}
          />
        </button>
        <div style={{ minWidth: 0 }}>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: '-0.025em',
              lineHeight: 1.15,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            Hi, {profile.displayName}
          </h1>
          {settings.general.demoOfflineMode && (
            <span style={{ fontSize: 11, color: 'var(--v-warning)' }}>Offline mode active</span>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain v-hide-mobile"
          aria-label="Search music"
          onClick={() => navigate('/search')}
          style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
        >
          <Search size={19} />
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          aria-label="Audio Centre and Equalizer"
          onClick={() => navigate('/audio')}
          style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
        >
          <SlidersHorizontal size={19} />
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          aria-label="Activity and notifications"
          onClick={() => {
            setNotifOpen(true);
            markAllActivitiesRead();
          }}
          style={{ width: 40, height: 40, minWidth: 40, minHeight: 40, position: 'relative' }}
        >
          <Bell size={19} />
          {unreadActivityCount > 0 && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 9,
                right: 10,
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--v-accent)',
              }}
            />
          )}
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          aria-label="Open Settings"
          onClick={() => navigate('/settings')}
          style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
        >
          <Settings size={19} />
        </button>
      </div>

      <DialogModal open={notifOpen} onClose={() => setNotifOpen(false)} title="Activity & Notifications">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {activityNotices.length === 0 ? (
            <div className="v-card" style={{ padding: 16, fontSize: 13, color: 'var(--v-text-secondary)' }}>
              No recent activity yet. Import local files, download open-licensed music, or create playlists to see updates here.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="v-btn v-btn--ghost"
                  style={{ minHeight: 30, fontSize: 12, padding: '0 8px' }}
                  onClick={clearActivities}
                >
                  Clear All
                </button>
              </div>
              {activityNotices.map((item) => (
                <div key={item.id} className="v-card" style={{ padding: 12 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{item.title}</div>
                  <p style={{ fontSize: 12.5, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                    {item.body}
                  </p>
                </div>
              ))}
            </>
          )}
          {settings.general.demoOfflineMode && (
            <button
              type="button"
              className="v-btn v-btn--primary"
              onClick={() => {
                updateSettings('general', { demoOfflineMode: false });
                setNotifOpen(false);
              }}
            >
              Reconnect Online Providers
            </button>
          )}
        </div>
      </DialogModal>
    </header>
  );
}
