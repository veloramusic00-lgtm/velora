import { Bell, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { ArtworkImage } from '../ui/ArtworkImage';
import { DialogModal } from '../ui/DialogModal';

export function HomeHeader() {
  const navigate = useNavigate();
  const { profile, settings, updateSettings } = useAppState();
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
        marginBottom: 16,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <button
          type="button"
          onClick={() => navigate('/profile')}
          aria-label={`Open ${profile.displayName}'s profile`}
          style={{
            width: 42,
            height: 42,
            borderRadius: '50%',
            overflow: 'hidden',
            border: '1.5px solid var(--v-border-strong)',
            flexShrink: 0,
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
              fontSize: 18,
              fontWeight: 500,
              letterSpacing: '-0.015em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            Hi, {profile.displayName}
          </h1>
          {settings.general.demoOfflineMode && (
            <span style={{ fontSize: 11, color: 'var(--v-warning)' }}>Offline demonstration mode</span>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          className="v-icon-btn v-hide-mobile"
          aria-label="Search music"
          onClick={() => navigate('/search')}
          style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
        >
          <Search size={18} />
        </button>
        <button
          type="button"
          className="v-icon-btn"
          aria-label="Activity and notifications"
          onClick={() => setNotifOpen(true)}
          style={{ width: 42, height: 42, minWidth: 42, minHeight: 42, position: 'relative' }}
        >
          <Bell size={18} />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 10,
              right: 11,
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: 'var(--v-accent)',
            }}
          />
        </button>
      </div>

      <DialogModal open={notifOpen} onClose={() => setNotifOpen(false)} title="Listening Activity">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="v-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>New Audiophile Demo Release</div>
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
              Kabir Mehta — Analog Voltage (24-bit / 96 kHz demo profile) is available in New Releases.
            </p>
          </div>
          <div className="v-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Local Music Browser Access</div>
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
              You can load MP3, FLAC, WAV, AAC, or Opus files from your device in Library → Local Music.
            </p>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 6 }}>
            <span style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>Simulate Offline Mode</span>
            <input
              type="checkbox"
              checked={settings.general.demoOfflineMode}
              onChange={(e) => updateSettings('general', { demoOfflineMode: e.target.checked })}
            />
          </label>
        </div>
      </DialogModal>
    </header>
  );
}
