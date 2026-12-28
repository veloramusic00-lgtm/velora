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
  | 'degraded'
  | 'not-tested'
  | 'config-error'
  | 'infrastructure-error'
  | 'error';

export type ProviderCapability =
  | 'metadata'
  | 'artwork'
  | 'lyrics'
  | 'playback'
  | 'identification'
  | 'storage';

export type ProviderHealthErrorKind =
  | 'none'
  | 'infrastructure'
  | 'credentials'
  | 'auth'
  | 'rate-limit'
  | 'timeout'
  | 'config';

export interface ProviderConfigurationStatus {
  id: string;
  name: string;
  state: ProviderCredentialState;
  credentialRequired: boolean;
  message: string;
  registrationUrl?: string;
  configuredVariables: string[];
  authType: 'none' | 'api-key' | 'oauth' | 'server-account' | 'proxy' | 'supabase';
  capabilities?: ProviderCapability[];
  checkedAtIso?: string | null;
  lastSuccessAtIso?: string | null;
  errorKind?: ProviderHealthErrorKind;
}

export interface ProviderHealthSnapshot {
  providers: ProviderConfigurationStatus[];
  infrastructureError: string | null;
  checkedAtIso: string | null;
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
  | 'Operational'
  | 'Authenticated'
  | 'Configured'
  | 'Checking…'
  | 'Public (Unverified)'
  | 'Not Configured'
  | 'Not Tested'
  | 'Authentication Failed'
  | 'Rate Limited'
  | 'Degraded'
  | 'Unavailable'
  | 'Configuration Error'
  | 'Infrastructure Error'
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
  if (provider.state === 'not-tested') return 'Not Tested';
  if (provider.state === 'missing') return 'Not Configured';
  if (provider.state === 'invalid') return 'Authentication Failed';
  if (provider.state === 'rate-limited') return 'Rate Limited';
  if (provider.state === 'degraded') return 'Degraded';
  if (provider.state === 'unavailable') return 'Unavailable';
  if (provider.state === 'config-error') return 'Configuration Error';
  if (provider.state === 'infrastructure-error') return 'Infrastructure Error';
  if (provider.state === 'error') return 'API Error';
  return 'Not Configured';
}

export const providerDefinitions: ProviderConfigurationStatus[] = [
  { id: 'supabase-storage', name: 'VELORA Cloud Storage', state: 'checking', credentialRequired: true, message: 'Checking Supabase configuration.', configuredVariables: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'], authType: 'supabase', capabilities: ['storage', 'playback'], registrationUrl: 'https://supabase.com/dashboard' },
  { id: 'musicbrainz', name: 'MusicBrainz', state: 'public', credentialRequired: false, message: 'Public metadata API; no private credential required.', configuredVariables: [], authType: 'none', capabilities: ['metadata', 'identification'], registrationUrl: 'https://musicbrainz.org/doc/MusicBrainz_API' },
  { id: 'coverartarchive', name: 'Cover Art Archive', state: 'public', credentialRequired: false, message: 'Public artwork API; no private credential required.', configuredVariables: [], authType: 'none', capabilities: ['artwork'], registrationUrl: 'https://musicbrainz.org/doc/Cover_Art_Archive/API' },
  { id: 'acoustid', name: 'AcoustID', state: 'checking', credentialRequired: true, message: 'Checking AcoustID server secret.', configuredVariables: ['ACOUSTID_CLIENT_KEY'], authType: 'api-key', capabilities: ['identification'], registrationUrl: 'https://acoustid.org/new-client' },
  { id: 'theaudiodb', name: 'TheAudioDB', state: 'checking', credentialRequired: true, message: 'Checking TheAudioDB server secret.', configuredVariables: ['THEAUDIODB_API_KEY'], authType: 'api-key', capabilities: ['metadata', 'artwork'], registrationUrl: 'https://www.theaudiodb.com/api_guide.php' },
  { id: 'lastfm', name: 'Last.fm', state: 'checking', credentialRequired: true, message: 'Checking Last.fm server secret.', configuredVariables: ['LASTFM_API_KEY'], authType: 'api-key', capabilities: ['metadata'], registrationUrl: 'https://www.last.fm/api/account/create' },
  { id: 'discogs', name: 'Discogs', state: 'checking', credentialRequired: true, message: 'Checking Discogs server secret.', configuredVariables: ['DISCOGS_TOKEN'], authType: 'api-key', capabilities: ['metadata', 'artwork'], registrationUrl: 'https://www.discogs.com/settings/developers' },
  { id: 'spotify', name: 'Spotify', state: 'checking', credentialRequired: true, message: 'Checking Spotify Client Credentials (metadata only).', configuredVariables: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], authType: 'oauth', capabilities: ['metadata', 'artwork'], registrationUrl: 'https://developer.spotify.com/dashboard' },
  { id: 'youtube', name: 'YouTube Data API', state: 'checking', credentialRequired: true, message: 'Checking YouTube server secret.', configuredVariables: ['YOUTUBE_DATA_API_KEY'], authType: 'api-key', capabilities: ['metadata'], registrationUrl: 'https://console.cloud.google.com/apis/credentials' },
  { id: 'applemusic', name: 'Apple Music', state: 'checking', credentialRequired: true, message: 'Checking Apple Music developer token.', configuredVariables: ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], authType: 'oauth', capabilities: ['metadata', 'artwork'], registrationUrl: 'https://developer.apple.com/account' },
  { id: 'deezer', name: 'Deezer', state: 'public', credentialRequired: false, message: 'Public metadata API; no private credential required.', configuredVariables: [], authType: 'none', capabilities: ['metadata', 'artwork'], registrationUrl: 'https://developers.deezer.com/api' },
  { id: 'lrclib', name: 'LRCLIB', state: 'public', credentialRequired: false, message: 'Public lyrics API; no private credential required.', configuredVariables: [], authType: 'none', capabilities: ['lyrics'], registrationUrl: 'https://lrclib.net/docs' },
  { id: 'audius', name: 'Audius', state: 'public', credentialRequired: false, message: 'Public open-music API; no private credential required.', configuredVariables: ['VITE_AUDIUS_APP_NAME'], authType: 'none', capabilities: ['metadata', 'playback'], registrationUrl: 'https://docs.audius.org/developers/api' },
  { id: 'internet-archive', name: 'Internet Archive', state: 'public', credentialRequired: false, message: 'Public open-audio API; no private credential required.', configuredVariables: [], authType: 'none', capabilities: ['metadata', 'playback'], registrationUrl: 'https://archive.org/developers/index.html' },
  { id: 'jamendo', name: 'Jamendo', state: 'checking', credentialRequired: true, message: 'Checking Jamendo server secret.', configuredVariables: ['JAMENDO_CLIENT_ID'], authType: 'api-key', capabilities: ['metadata', 'playback'], registrationUrl: 'https://developer.jamendo.com/v3.0' },
  { id: 'bandcamp', name: 'Bandcamp', state: 'checking', credentialRequired: true, message: 'Checking official partner proxy URL.', configuredVariables: ['VITE_BANDCAMP_PROXY_URL', 'BANDCAMP_CLIENT_ID', 'BANDCAMP_CLIENT_SECRET'], authType: 'proxy', capabilities: ['metadata', 'playback'], registrationUrl: 'https://bandcamp.com/developer' },
  { id: 'qobuz', name: 'Qobuz', state: 'checking', credentialRequired: true, message: 'Checking official partner proxy URL.', configuredVariables: ['VITE_QOBUZ_PROXY_URL', 'QOBUZ_APP_ID', 'QOBUZ_APP_SECRET'], authType: 'proxy', capabilities: ['metadata', 'playback'], registrationUrl: 'https://www.qobuz.com/applications' },
  { id: 'soundcloud', name: 'SoundCloud', state: 'checking', credentialRequired: true, message: 'Requires a runtime OAuth account connection.', configuredVariables: ['SOUNDCLOUD_CLIENT_ID', 'SOUNDCLOUD_CLIENT_SECRET'], authType: 'oauth', capabilities: ['metadata', 'playback'], registrationUrl: 'https://developers.soundcloud.com/' },
  { id: 'navidrome', name: 'Navidrome', state: 'checking', credentialRequired: true, message: 'Checking personal Navidrome server credentials.', configuredVariables: ['PERSONAL_MUSIC_ENCRYPTION_KEY', 'PLAYBACK_TOKEN_SECRET'], authType: 'server-account', capabilities: ['metadata', 'artwork', 'playback'], registrationUrl: 'https://www.navidrome.org/docs/developer/api/' },
  { id: 'subsonic', name: 'Subsonic Compatible Server', state: 'checking', credentialRequired: true, message: 'Checking personal Subsonic server credentials.', configuredVariables: ['PERSONAL_MUSIC_ENCRYPTION_KEY', 'PLAYBACK_TOKEN_SECRET'], authType: 'server-account', capabilities: ['metadata', 'artwork', 'playback'], registrationUrl: 'https://opensubsonic.netlify.app/' },
  { id: 'ampache', name: 'Ampache', state: 'checking', credentialRequired: true, message: 'Checking Ampache server credentials.', configuredVariables: ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], authType: 'server-account', capabilities: ['metadata', 'playback'], registrationUrl: 'https://ampache.org/api/api-introduction.html' },
  { id: 'funkwhale', name: 'Funkwhale', state: 'checking', credentialRequired: true, message: 'Checking Funkwhale server URL.', configuredVariables: ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], authType: 'server-account', capabilities: ['metadata', 'playback'], registrationUrl: 'https://docs.funkwhale.audio/' },
  { id: 'mopidy', name: 'Mopidy', state: 'checking', credentialRequired: true, message: 'Checking Mopidy RPC endpoint.', configuredVariables: ['MOPIDY_RPC_URL'], authType: 'server-account', capabilities: ['metadata', 'playback'], registrationUrl: 'https://docs.mopidy.com/en/latest/api/http/' },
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

let inFlightSnapshot: Promise<ProviderHealthSnapshot> | null = null;
let lastSuccessByProvider = new Map<string, string>();

function inferErrorKind(state: ProviderCredentialState): ProviderHealthErrorKind {
  if (state === 'missing') return 'credentials';
  if (state === 'invalid') return 'auth';
  if (state === 'rate-limited') return 'rate-limit';
  if (state === 'unavailable') return 'timeout';
  if (state === 'config-error') return 'config';
  if (state === 'infrastructure-error') return 'infrastructure';
  return 'none';
}

function mergeRemoteProvider(
  localDef: ProviderConfigurationStatus,
  remote: ProviderConfigurationStatus,
  checkedAtIso: string
): ProviderConfigurationStatus {
  if (remote.state === 'connected' || remote.state === 'authenticated') {
    lastSuccessByProvider.set(localDef.id, remote.lastSuccessAtIso ?? checkedAtIso);
  }
  return {
    ...localDef,
    ...remote,
    capabilities: localDef.capabilities,
    checkedAtIso: remote.checkedAtIso ?? checkedAtIso,
    lastSuccessAtIso: lastSuccessByProvider.get(localDef.id) ?? remote.lastSuccessAtIso ?? null,
    errorKind: inferErrorKind(remote.state),
  };
}

function buildInfrastructureFailureSnapshot(
  base: ProviderConfigurationStatus[],
  reason: string,
  checkedAtIso: string
): ProviderHealthSnapshot {
  return {
    infrastructureError: reason,
    checkedAtIso,
    providers: base.map((provider) =>
      provider.credentialRequired && provider.id !== 'supabase-storage'
        ? {
            ...provider,
            state: 'infrastructure-error' as const,
            errorKind: 'infrastructure' as const,
            checkedAtIso,
            lastSuccessAtIso: lastSuccessByProvider.get(provider.id) ?? null,
            message: 'Shared health service unavailable; individual credentials were not tested.',
          }
        : {
            ...provider,
            checkedAtIso,
            lastSuccessAtIso: lastSuccessByProvider.get(provider.id) ?? null,
            errorKind: provider.state === 'missing' ? 'credentials' : 'none',
          }
    ),
  };
}

export async function getProviderHealthSnapshot(
  options: { signal?: AbortSignal; forceRefresh?: boolean } = {}
): Promise<ProviderHealthSnapshot> {
  if (!options.forceRefresh && inFlightSnapshot) {
    return inFlightSnapshot;
  }

  const run = (async (): Promise<ProviderHealthSnapshot> => {
    const checkedAtIso = new Date().toISOString();
    const publicConfig = readPublicProviderConfiguration();
    const base = providerDefinitions.map((provider) => ({ ...provider }));
    const supabase = getOptionalSupabaseClient();

    const sbDef = base.find((item) => item.id === 'supabase-storage');
    if (!publicConfig.supabaseUrl || !publicConfig.supabaseAnonKeyConfigured) {
      if (sbDef) {
        sbDef.state = 'missing';
        sbDef.message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.';
        sbDef.errorKind = 'credentials';
      }
    } else if (sbDef) {
      sbDef.state = 'configured';
      sbDef.message = 'Supabase public configuration is present.';
      sbDef.errorKind = 'none';
    }

    if (!supabase) {
      return buildInfrastructureFailureSnapshot(
        base,
        'Supabase client is not configured in this build. Server-side provider health cannot be queried.',
        checkedAtIso
      );
    }

    try {
      const { data, error } = await supabase.functions.invoke<{
        providers?: ProviderConfigurationStatus[];
        checkedAtIso?: string;
      }>('metadata-proxy', {
        body: { action: 'provider_status' },
        signal: options.signal,
      });

      if (error) {
        return buildInfrastructureFailureSnapshot(
          base,
          'Shared VELORA health service (metadata-proxy) failed or is paused/outdated. Verify the Supabase project is active and the latest Edge Function is deployed.',
          checkedAtIso
        );
      }

      if (!Array.isArray(data?.providers)) {
        return buildInfrastructureFailureSnapshot(
          base,
          'Shared VELORA health service returned an invalid response payload.',
          checkedAtIso
        );
      }

      const timestamp = data.checkedAtIso ?? checkedAtIso;
      const remote = new Map(data.providers.map((provider) => [provider.id, provider]));
      return {
        infrastructureError: null,
        checkedAtIso: timestamp,
        providers: base.map((provider) => {
          const matched = remote.get(provider.id);
          return matched ? mergeRemoteProvider(provider, matched, timestamp) : { ...provider, checkedAtIso: timestamp };
        }),
      };
    } catch {
      return buildInfrastructureFailureSnapshot(
        base,
        'Could not reach the shared VELORA health service (metadata-proxy). Network or CORS may be blocking the request.',
        checkedAtIso
      );
    }
  })();

  inFlightSnapshot = run;
  try {
    return await run;
  } finally {
    if (inFlightSnapshot === run) inFlightSnapshot = null;
  }
}

export async function getProviderConnectionStatuses(
  signal?: AbortSignal
): Promise<ProviderConfigurationStatus[]> {
  const snapshot = await getProviderHealthSnapshot({ signal });
  return snapshot.providers;
}

export async function testSingleProviderConnection(
  providerId: string,
  signal?: AbortSignal
): Promise<{ status: ProviderConfigurationStatus | null; infrastructureError: string | null }> {
  const checkedAtIso = new Date().toISOString();
  const localDef = providerDefinitions.find((item) => item.id === providerId);
  if (!localDef) return { status: null, infrastructureError: null };

  const supabase = getOptionalSupabaseClient();
  if (!supabase) {
    return {
      status: {
        ...localDef,
        state: 'infrastructure-error',
        errorKind: 'infrastructure',
        checkedAtIso,
        message: 'Supabase client is unavailable; cannot test this provider.',
      },
      infrastructureError: 'Supabase client is not configured in this build.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke<{
      providers?: ProviderConfigurationStatus[];
      checkedAtIso?: string;
    }>('metadata-proxy', {
      body: { action: 'provider_status', providerId },
      signal,
    });
    if (error || !Array.isArray(data?.providers)) {
      return {
        status: {
          ...localDef,
          state: 'infrastructure-error',
          errorKind: 'infrastructure',
          checkedAtIso,
          message: 'Shared VELORA health service could not execute this check.',
        },
        infrastructureError: 'Shared VELORA health service (metadata-proxy) is unreachable, paused, or outdated.',
      };
    }
    const matched = data.providers.find((item) => item.id === providerId);
    if (!matched) {
      return {
        status: {
          ...localDef,
          state: 'not-tested',
          errorKind: 'none',
          checkedAtIso,
          message: 'Deployed health service does not yet include this provider.',
        },
        infrastructureError: null,
      };
    }
    return {
      status: mergeRemoteProvider(localDef, matched, data.checkedAtIso ?? checkedAtIso),
      infrastructureError: null,
    };
  } catch {
    return {
      status: {
        ...localDef,
        state: 'infrastructure-error',
        errorKind: 'infrastructure',
        checkedAtIso,
        message: 'Network error reaching shared health service.',
      },
      infrastructureError: 'Could not reach metadata-proxy.',
    };
  }
}
