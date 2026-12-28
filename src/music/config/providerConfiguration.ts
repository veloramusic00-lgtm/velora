import { getOptionalSupabaseClient } from '../../lib/supabase';

export type ProviderCredentialState =
  | 'public'
  | 'missing'
  | 'configured'
  | 'invalid'
  | 'authenticated'
  | 'connected'
  | 'checking'
  | 'rate-limited'
  | 'unavailable'
  | 'error';

export interface ProviderConfigurationStatus {
  id: string;
  name: string;
  state: ProviderCredentialState;
  credentialRequired: boolean;
  message: string;
  registrationUrl?: string;
  configuredVariables: string[];
  authType: 'none' | 'api-key' | 'oauth' | 'server-account' | 'proxy' | 'supabase';
}

export interface PublicProviderConfiguration {
  supabaseUrl: string | null;
  supabaseAnonKeyConfigured: boolean;
  audiusAppName: string;
  bandcampProxyUrl: string | null;
  qobuzProxyUrl: string | null;
  spotifyRedirectUri: string | null;
  appleMusicStorefront: string;
  audioNativeBridge: string | null;
}

export type ProviderStatusLabel =
  | 'Connected'
  | 'Authenticated'
  | 'Configured'
  | 'Checking…'
  | 'Public (Unverified)'
  | 'Not Configured'
  | 'Authentication Failed'
  | 'Rate Limited'
  | 'Unavailable'
  | 'API Error'
  | 'Metadata Working'
  | 'Playback Working';

export function formatProviderStatusLabel(
  provider: Pick<ProviderConfigurationStatus, 'state' | 'credentialRequired'>
): ProviderStatusLabel {
  if (provider.state === 'connected') {
    return provider.credentialRequired ? 'Connected' : 'Metadata Working';
  }
  if (provider.state === 'authenticated') return 'Authenticated';
  if (provider.state === 'configured') return 'Configured';
  if (provider.state === 'checking') return 'Checking…';
  if (provider.state === 'public') return 'Public (Unverified)';
  if (provider.state === 'missing') return 'Not Configured';
  if (provider.state === 'invalid') return 'Authentication Failed';
  if (provider.state === 'rate-limited') return 'Rate Limited';
  if (provider.state === 'unavailable') return 'Unavailable';
  if (provider.state === 'error') return 'API Error';
  return 'Not Configured';
}

export const providerDefinitions: ProviderConfigurationStatus[] = [
  { id: 'supabase-storage', name: 'VELORA Cloud Storage', state: 'checking', credentialRequired: true, message: 'Checking Supabase configuration.', configuredVariables: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'], authType: 'supabase', registrationUrl: 'https://supabase.com/dashboard' },
  { id: 'musicbrainz', name: 'MusicBrainz', state: 'public', credentialRequired: false, message: 'Public metadata API; no private credential required.', configuredVariables: [], authType: 'none', registrationUrl: 'https://musicbrainz.org/doc/MusicBrainz_API' },
  { id: 'coverartarchive', name: 'Cover Art Archive', state: 'public', credentialRequired: false, message: 'Public artwork API; no private credential required.', configuredVariables: [], authType: 'none', registrationUrl: 'https://musicbrainz.org/doc/Cover_Art_Archive/API' },
  { id: 'acoustid', name: 'AcoustID', state: 'checking', credentialRequired: true, message: 'Checking AcoustID server secret.', configuredVariables: ['ACOUSTID_CLIENT_KEY'], authType: 'api-key', registrationUrl: 'https://acoustid.org/new-client' },
  { id: 'theaudiodb', name: 'TheAudioDB', state: 'checking', credentialRequired: true, message: 'Checking TheAudioDB server secret.', configuredVariables: ['THEAUDIODB_API_KEY'], authType: 'api-key', registrationUrl: 'https://www.theaudiodb.com/api_guide.php' },
  { id: 'lastfm', name: 'Last.fm', state: 'checking', credentialRequired: true, message: 'Checking Last.fm server secret.', configuredVariables: ['LASTFM_API_KEY'], authType: 'api-key', registrationUrl: 'https://www.last.fm/api/account/create' },
  { id: 'discogs', name: 'Discogs', state: 'checking', credentialRequired: true, message: 'Checking Discogs server secret.', configuredVariables: ['DISCOGS_TOKEN'], authType: 'api-key', registrationUrl: 'https://www.discogs.com/settings/developers' },
  { id: 'spotify', name: 'Spotify', state: 'checking', credentialRequired: true, message: 'Checking Spotify Client Credentials (metadata only).', configuredVariables: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], authType: 'oauth', registrationUrl: 'https://developer.spotify.com/dashboard' },
  { id: 'youtube', name: 'YouTube Data API', state: 'checking', credentialRequired: true, message: 'Checking YouTube server secret.', configuredVariables: ['YOUTUBE_DATA_API_KEY'], authType: 'api-key', registrationUrl: 'https://console.cloud.google.com/apis/credentials' },
  { id: 'applemusic', name: 'Apple Music', state: 'checking', credentialRequired: true, message: 'Checking Apple Music developer token.', configuredVariables: ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], authType: 'oauth', registrationUrl: 'https://developer.apple.com/account' },
  { id: 'deezer', name: 'Deezer', state: 'public', credentialRequired: false, message: 'Public metadata API; no private credential required.', configuredVariables: [], authType: 'none', registrationUrl: 'https://developers.deezer.com/api' },
  { id: 'lrclib', name: 'LRCLIB', state: 'public', credentialRequired: false, message: 'Public lyrics API; no private credential required.', configuredVariables: [], authType: 'none', registrationUrl: 'https://lrclib.net/docs' },
  { id: 'audius', name: 'Audius', state: 'public', credentialRequired: false, message: 'Public open-music API; no private credential required.', configuredVariables: ['VITE_AUDIUS_APP_NAME'], authType: 'none', registrationUrl: 'https://docs.audius.org/developers/api' },
  { id: 'internet-archive', name: 'Internet Archive', state: 'public', credentialRequired: false, message: 'Public open-audio API; no private credential required.', configuredVariables: [], authType: 'none', registrationUrl: 'https://archive.org/developers/index.html' },
  { id: 'jamendo', name: 'Jamendo', state: 'checking', credentialRequired: true, message: 'Checking Jamendo server secret.', configuredVariables: ['JAMENDO_CLIENT_ID'], authType: 'api-key', registrationUrl: 'https://developer.jamendo.com/v3.0' },
  { id: 'bandcamp', name: 'Bandcamp', state: 'checking', credentialRequired: true, message: 'Checking official partner proxy URL.', configuredVariables: ['VITE_BANDCAMP_PROXY_URL', 'BANDCAMP_CLIENT_ID', 'BANDCAMP_CLIENT_SECRET'], authType: 'proxy', registrationUrl: 'https://bandcamp.com/developer' },
  { id: 'qobuz', name: 'Qobuz', state: 'checking', credentialRequired: true, message: 'Checking official partner proxy URL.', configuredVariables: ['VITE_QOBUZ_PROXY_URL', 'QOBUZ_APP_ID', 'QOBUZ_APP_SECRET'], authType: 'proxy', registrationUrl: 'https://www.qobuz.com/applications' },
  { id: 'soundcloud', name: 'SoundCloud', state: 'checking', credentialRequired: true, message: 'Requires a runtime OAuth account connection.', configuredVariables: ['SOUNDCLOUD_CLIENT_ID', 'SOUNDCLOUD_CLIENT_SECRET'], authType: 'oauth', registrationUrl: 'https://developers.soundcloud.com/' },
  { id: 'navidrome', name: 'Navidrome', state: 'checking', credentialRequired: true, message: 'Checking personal Navidrome server credentials.', configuredVariables: ['NAVIDROME_URL', 'NAVIDROME_USERNAME', 'NAVIDROME_PASSWORD'], authType: 'server-account', registrationUrl: 'https://www.navidrome.org/docs/developer/api/' },
  { id: 'subsonic', name: 'Subsonic Compatible Server', state: 'checking', credentialRequired: true, message: 'Checking personal Subsonic server credentials.', configuredVariables: ['SUBSONIC_URL', 'SUBSONIC_USERNAME', 'SUBSONIC_PASSWORD'], authType: 'server-account', registrationUrl: 'https://opensubsonic.netlify.app/' },
  { id: 'ampache', name: 'Ampache', state: 'checking', credentialRequired: true, message: 'Checking Ampache server credentials.', configuredVariables: ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], authType: 'server-account', registrationUrl: 'https://ampache.org/api/api-introduction.html' },
  { id: 'funkwhale', name: 'Funkwhale', state: 'checking', credentialRequired: true, message: 'Checking Funkwhale server URL.', configuredVariables: ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], authType: 'server-account', registrationUrl: 'https://docs.funkwhale.audio/' },
  { id: 'mopidy', name: 'Mopidy', state: 'checking', credentialRequired: true, message: 'Checking Mopidy RPC endpoint.', configuredVariables: ['MOPIDY_RPC_URL'], authType: 'server-account', registrationUrl: 'https://docs.mopidy.com/en/latest/api/http/' },
];

export function readPublicProviderConfiguration(): PublicProviderConfiguration {
  const env = import.meta.env;
  const supabaseUrl = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim() || null : null;
  const anonKey = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '';
  const getString = (key: string): string | null => {
    const value = (env as unknown as Record<string, unknown>)[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  };
  return {
    supabaseUrl,
    supabaseAnonKeyConfigured: Boolean(anonKey),
    audiusAppName: getString('VITE_AUDIUS_APP_NAME') ?? 'VELORA',
    bandcampProxyUrl: getString('VITE_BANDCAMP_PROXY_URL'),
    qobuzProxyUrl: getString('VITE_QOBUZ_PROXY_URL'),
    spotifyRedirectUri: getString('VITE_SPOTIFY_REDIRECT_URI'),
    appleMusicStorefront: getString('VITE_APPLE_MUSIC_STOREFRONT') ?? 'us',
    audioNativeBridge: getString('VITE_AUDIO_NATIVE_BRIDGE'),
  };
}

export async function getProviderConnectionStatuses(
  signal?: AbortSignal
): Promise<ProviderConfigurationStatus[]> {
  const publicConfig = readPublicProviderConfiguration();
  const base = providerDefinitions.map((provider) => ({ ...provider }));
  const supabase = getOptionalSupabaseClient();

  if (!publicConfig.supabaseUrl || !publicConfig.supabaseAnonKeyConfigured) {
    const provider = base.find((item) => item.id === 'supabase-storage');
    if (provider) {
      provider.state = 'missing';
      provider.message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.';
    }
  } else {
    const provider = base.find((item) => item.id === 'supabase-storage');
    if (provider) {
      provider.state = 'configured';
      provider.message = 'Supabase public configuration is present.';
    }
  }

  if (!supabase) return base.map((provider) =>
    provider.credentialRequired && provider.id !== 'supabase-storage'
      ? { ...provider, state: 'missing', message: 'Supabase unavailable; server-side provider status cannot be checked.' }
      : provider
  );

  try {
    const { data, error } = await supabase.functions.invoke<{
      providers?: ProviderConfigurationStatus[];
    }>('metadata-proxy', {
      body: { action: 'provider_status' },
      signal,
    });
    if (error) return base.map((provider) =>
      provider.credentialRequired
        ? { ...provider, state: 'error', message: 'Could not query server-side provider status.' }
        : provider
    );

    const remote = new Map((data?.providers ?? []).map((provider) => [provider.id, provider]));
    return base.map((provider) => remote.get(provider.id) ?? provider);
  } catch {
    return base.map((provider) =>
      provider.credentialRequired
        ? { ...provider, state: 'error', message: 'Could not reach the provider status service.' }
        : provider
    );
  }
}
