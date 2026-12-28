export type ProviderStatusState =
  | 'public'
  | 'missing'
  | 'configured'
  | 'invalid'
  | 'authenticated'
  | 'connected'
  | 'rate-limited'
  | 'unavailable'
  | 'error';

function classifyHttpErrorState(status: number): ProviderStatusState {
  if (status === 401 || status === 403) return 'invalid';
  if (status === 429) return 'rate-limited';
  if (status === 502 || status === 503 || status === 504) return 'unavailable';
  return 'error';
}

export type ProviderAuthType =
  | 'none'
  | 'api-key'
  | 'oauth'
  | 'server-account'
  | 'proxy'
  | 'supabase';

export interface ProviderStatusEntry {
  id: string;
  name: string;
  state: ProviderStatusState;
  message: string;
  credentialRequired: boolean;
  configuredVariables: string[];
  authType: ProviderAuthType;
  registrationUrl?: string;
  checkedAtIso?: string;
  lastSuccessAtIso?: string | null;
}

export interface ProviderStatusOptions {
  getEnv: (name: string) => string | undefined;
  fetchFn?: typeof fetch;
  authHeader?: string | null;
  providerId?: string;
}

function entry(
  id: string,
  name: string,
  state: ProviderStatusState,
  message: string,
  credentialRequired: boolean,
  configuredVariables: string[],
  authType: ProviderAuthType,
  registrationUrl?: string
): ProviderStatusEntry {
  return {
    id,
    name,
    state,
    message,
    credentialRequired,
    configuredVariables,
    authType,
    ...(registrationUrl ? { registrationUrl } : {}),
  };
}

function checkVariables(
  getEnv: (name: string) => string | undefined,
  variables: string[],
  id: string,
  name: string,
  authType: ProviderAuthType,
  registrationUrl?: string
): ProviderStatusEntry {
  const present = variables.filter((variable) => Boolean(getEnv(variable)?.trim()));
  if (present.length === 0) {
    return entry(
      id,
      name,
      'missing',
      `Missing server secret${variables.length > 1 ? 's' : ''}: ${variables.join(', ')}.`,
      true,
      variables,
      authType,
      registrationUrl
    );
  }
  if (present.length !== variables.length) {
    const missing = variables.filter((variable) => !getEnv(variable)?.trim());
    return entry(
      id,
      name,
      'invalid',
      `Incomplete credentials: configure ${missing.join(', ')}.`,
      true,
      variables,
      authType,
      registrationUrl
    );
  }
  return entry(
    id,
    name,
    'configured',
    'Credentials are configured; upstream API verification pending.',
    true,
    variables,
    authType,
    registrationUrl
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function collectProviderStatuses(
  options: ProviderStatusOptions
): Promise<ProviderStatusEntry[]> {
  const { getEnv, authHeader, providerId } = options;
  const fetchFn = options.fetchFn ?? fetch;
  const checkedAtIso = new Date().toISOString();
  const finalize = (items: ProviderStatusEntry[]): ProviderStatusEntry[] => {
    const filtered = providerId ? items.filter((item) => item.id === providerId) : items;
    return filtered.map((item) => ({
      ...item,
      checkedAtIso,
      lastSuccessAtIso:
        item.state === 'connected' || item.state === 'authenticated' ? checkedAtIso : null,
    }));
  };

  const publicCheck = async (
    id: string,
    name: string,
    url: string,
    registrationUrl: string
  ): Promise<ProviderStatusEntry> => {
    try {
      const upstream = await fetchFn(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'VELORA/1.0 (https://velora.audio)' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!upstream.ok) {
        return entry(
          id,
          name,
          classifyHttpErrorState(upstream.status),
          `Public endpoint returned HTTP ${upstream.status}.`,
          false,
          [],
          'none',
          registrationUrl
        );
      }
      return entry(
        id,
        name,
        'connected',
        'No private credential required; public API connectivity verified.',
        false,
        [],
        'none',
        registrationUrl
      );
    } catch {
      return entry(
        id,
        name,
        'unavailable',
        'Public endpoint was unreachable or timed out.',
        false,
        [],
        'none',
        registrationUrl
      );
    }
  };

  const secretStatus: ProviderStatusEntry[] = [];

  // Last.fm (returns HTTP 200 with { error, message } on invalid keys)
  {
    const base = checkVariables(
      getEnv,
      ['LASTFM_API_KEY'],
      'lastfm',
      'Last.fm',
      'api-key',
      'https://www.last.fm/api/account/create'
    );
    if (base.state !== 'configured') {
      secretStatus.push(base);
    } else {
      const key = getEnv('LASTFM_API_KEY')!.trim();
      try {
        const upstream = await fetchFn(
          `https://ws.audioscrobbler.com/2.0/?method=track.search&track=velora&limit=1&api_key=${encodeURIComponent(key)}&format=json`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) }
        );
        const body = await upstream.json().catch(() => null);
        if (upstream.status === 401 || upstream.status === 403) {
          secretStatus.push(entry('lastfm', 'Last.fm', 'invalid', 'Last.fm rejected the API key.', true, ['LASTFM_API_KEY'], 'api-key', 'https://www.last.fm/api/account/create'));
        } else if (isRecord(body) && typeof body.error === 'number') {
          const authErr = [4, 9, 10, 14, 15, 26].includes(body.error);
          const rateErr = body.error === 29;
          const msg = typeof body.message === 'string' ? body.message : `Last.fm error ${body.error}.`;
          secretStatus.push(entry('lastfm', 'Last.fm', authErr ? 'invalid' : rateErr ? 'rate-limited' : 'error', msg, true, ['LASTFM_API_KEY'], 'api-key', 'https://www.last.fm/api/account/create'));
        } else if (!upstream.ok) {
          secretStatus.push(entry('lastfm', 'Last.fm', classifyHttpErrorState(upstream.status), `Last.fm returned HTTP ${upstream.status}.`, true, ['LASTFM_API_KEY'], 'api-key', 'https://www.last.fm/api/account/create'));
        } else {
          secretStatus.push(entry('lastfm', 'Last.fm', 'connected', 'API key accepted and Last.fm responded successfully.', true, ['LASTFM_API_KEY'], 'api-key', 'https://www.last.fm/api/account/create'));
        }
      } catch {
        secretStatus.push(entry('lastfm', 'Last.fm', 'unavailable', 'Last.fm connectivity timed out.', true, ['LASTFM_API_KEY'], 'api-key', 'https://www.last.fm/api/account/create'));
      }
    }
  }

  // TheAudioDB
  {
    const base = checkVariables(
      getEnv,
      ['THEAUDIODB_API_KEY'],
      'theaudiodb',
      'TheAudioDB',
      'api-key',
      'https://www.theaudiodb.com/api_guide.php'
    );
    if (base.state !== 'configured') {
      secretStatus.push(base);
    } else {
      const key = getEnv('THEAUDIODB_API_KEY')!.trim();
      try {
        const upstream = await fetchFn(
          `https://www.theaudiodb.com/api/v1/json/${encodeURIComponent(key)}/search.php?s=Velora`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) }
        );
        if (upstream.status === 401 || upstream.status === 403) {
          secretStatus.push(entry('theaudiodb', 'TheAudioDB', 'invalid', 'TheAudioDB rejected the API key.', true, ['THEAUDIODB_API_KEY'], 'api-key', 'https://www.theaudiodb.com/api_guide.php'));
        } else if (!upstream.ok) {
          secretStatus.push(entry('theaudiodb', 'TheAudioDB', 'error', `TheAudioDB returned HTTP ${upstream.status}.`, true, ['THEAUDIODB_API_KEY'], 'api-key', 'https://www.theaudiodb.com/api_guide.php'));
        } else {
          const body = await upstream.json().catch(() => null);
          secretStatus.push(
            isRecord(body)
              ? entry('theaudiodb', 'TheAudioDB', 'connected', 'API key accepted and TheAudioDB responded successfully.', true, ['THEAUDIODB_API_KEY'], 'api-key', 'https://www.theaudiodb.com/api_guide.php')
              : entry('theaudiodb', 'TheAudioDB', 'error', 'TheAudioDB returned an invalid JSON response.', true, ['THEAUDIODB_API_KEY'], 'api-key', 'https://www.theaudiodb.com/api_guide.php')
          );
        }
      } catch {
        secretStatus.push(entry('theaudiodb', 'TheAudioDB', 'error', 'TheAudioDB connectivity timed out.', true, ['THEAUDIODB_API_KEY'], 'api-key', 'https://www.theaudiodb.com/api_guide.php'));
      }
    }
  }

  // Jamendo (returns HTTP 200 with { headers: { status: 'failed', code: 5 } } on invalid client_id)
  {
    const base = checkVariables(
      getEnv,
      ['JAMENDO_CLIENT_ID'],
      'jamendo',
      'Jamendo',
      'api-key',
      'https://developer.jamendo.com/v3.0'
    );
    if (base.state !== 'configured') {
      secretStatus.push(base);
    } else {
      const key = getEnv('JAMENDO_CLIENT_ID')!.trim();
      try {
        const upstream = await fetchFn(
          `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(key)}&format=json&limit=1&search=velora`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) }
        );
        const body = await upstream.json().catch(() => null);
        const headers = isRecord(body) && isRecord(body.headers) ? body.headers : null;
        if (upstream.status === 401 || upstream.status === 403) {
          secretStatus.push(entry('jamendo', 'Jamendo', 'invalid', 'Jamendo rejected the client ID.', true, ['JAMENDO_CLIENT_ID'], 'api-key', 'https://developer.jamendo.com/v3.0'));
        } else if (headers && headers.status === 'failed') {
          const code = typeof headers.code === 'number' ? headers.code : 0;
          const msg = typeof headers.error_message === 'string' && headers.error_message.trim()
            ? headers.error_message.trim()
            : 'Jamendo rejected the request.';
          secretStatus.push(entry('jamendo', 'Jamendo', code === 5 || code === 6 ? 'invalid' : 'error', msg, true, ['JAMENDO_CLIENT_ID'], 'api-key', 'https://developer.jamendo.com/v3.0'));
        } else if (!upstream.ok) {
          secretStatus.push(entry('jamendo', 'Jamendo', 'error', `Jamendo returned HTTP ${upstream.status}.`, true, ['JAMENDO_CLIENT_ID'], 'api-key', 'https://developer.jamendo.com/v3.0'));
        } else {
          secretStatus.push(entry('jamendo', 'Jamendo', 'connected', 'Client ID accepted and Jamendo API responded successfully.', true, ['JAMENDO_CLIENT_ID'], 'api-key', 'https://developer.jamendo.com/v3.0'));
        }
      } catch {
        secretStatus.push(entry('jamendo', 'Jamendo', 'error', 'Jamendo connectivity timed out.', true, ['JAMENDO_CLIENT_ID'], 'api-key', 'https://developer.jamendo.com/v3.0'));
      }
    }
  }

  // YouTube Data API
  {
    const base = checkVariables(
      getEnv,
      ['YOUTUBE_DATA_API_KEY'],
      'youtube',
      'YouTube Data API',
      'api-key',
      'https://console.cloud.google.com/apis/credentials'
    );
    if (base.state !== 'configured') {
      secretStatus.push(base);
    } else {
      const key = getEnv('YOUTUBE_DATA_API_KEY')!.trim();
      try {
        const upstream = await fetchFn(
          `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q=velora&key=${encodeURIComponent(key)}`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) }
        );
        if (upstream.status === 400 || upstream.status === 401 || upstream.status === 403) {
          secretStatus.push(entry('youtube', 'YouTube Data API', 'invalid', 'YouTube Data API rejected the API key or quota/permissions are missing.', true, ['YOUTUBE_DATA_API_KEY'], 'api-key', 'https://console.cloud.google.com/apis/credentials'));
        } else if (!upstream.ok) {
          secretStatus.push(entry('youtube', 'YouTube Data API', 'error', `YouTube Data API returned HTTP ${upstream.status}.`, true, ['YOUTUBE_DATA_API_KEY'], 'api-key', 'https://console.cloud.google.com/apis/credentials'));
        } else {
          secretStatus.push(entry('youtube', 'YouTube Data API', 'connected', 'API key accepted and YouTube Data API responded successfully.', true, ['YOUTUBE_DATA_API_KEY'], 'api-key', 'https://console.cloud.google.com/apis/credentials'));
        }
      } catch {
        secretStatus.push(entry('youtube', 'YouTube Data API', 'error', 'YouTube Data API connectivity timed out.', true, ['YOUTUBE_DATA_API_KEY'], 'api-key', 'https://console.cloud.google.com/apis/credentials'));
      }
    }
  }

  // Discogs
  {
    const token = getEnv('DISCOGS_TOKEN')?.trim();
    if (!token) {
      secretStatus.push(entry('discogs', 'Discogs', 'missing', 'Missing server secret: DISCOGS_TOKEN.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers'));
    } else {
      try {
        const upstream = await fetchFn('https://api.discogs.com/database/search?q=velora&type=release&per_page=1', {
          headers: { Authorization: `Discogs token=${token}`, 'User-Agent': 'VELORA/1.0' },
          signal: AbortSignal.timeout(8_000),
        });
        secretStatus.push(
          upstream.status === 401 || upstream.status === 403
            ? entry('discogs', 'Discogs', 'invalid', 'Discogs rejected the configured token.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers')
            : upstream.ok
              ? entry('discogs', 'Discogs', 'connected', 'Discogs token accepted and API responded successfully.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers')
              : entry('discogs', 'Discogs', 'error', `Discogs returned HTTP ${upstream.status}.`, true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers')
        );
      } catch {
        secretStatus.push(entry('discogs', 'Discogs', 'error', 'Discogs connectivity timed out.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers'));
      }
    }
  }

  // Spotify Web API
  {
    const base = checkVariables(
      getEnv,
      ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'],
      'spotify',
      'Spotify',
      'oauth',
      'https://developer.spotify.com/dashboard'
    );
    if (base.state !== 'configured') {
      secretStatus.push(base);
    } else {
      const spotifyId = getEnv('SPOTIFY_CLIENT_ID')!.trim();
      const spotifySecret = getEnv('SPOTIFY_CLIENT_SECRET')!.trim();
      try {
        const basic = btoa(`${spotifyId}:${spotifySecret}`);
        const upstream = await fetchFn('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'grant_type=client_credentials',
          signal: AbortSignal.timeout(8_000),
        });
        if (upstream.status === 400 || upstream.status === 401 || upstream.status === 403) {
          secretStatus.push(entry('spotify', 'Spotify', 'invalid', 'Spotify Client Credentials were rejected.', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard'));
        } else if (!upstream.ok) {
          const errState = classifyHttpErrorState(upstream.status);
          const errMsg = errState === 'rate-limited'
            ? 'Spotify temporarily rate-limited authentication requests.'
            : errState === 'unavailable'
              ? `Spotify is temporarily unavailable (HTTP ${upstream.status}).`
              : `Spotify returned HTTP ${upstream.status}.`;
          secretStatus.push(entry('spotify', 'Spotify', errState, errMsg, true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard'));
        } else {
          const payload = await upstream.json().catch(() => null);
          secretStatus.push(
            isRecord(payload) && typeof payload.access_token === 'string' && payload.access_token.length > 0
              ? entry('spotify', 'Spotify', 'authenticated', 'Spotify Client Credentials authenticated successfully (metadata only).', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard')
              : entry('spotify', 'Spotify', 'error', 'Spotify did not issue an access token.', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard')
          );
        }
      } catch {
        secretStatus.push(entry('spotify', 'Spotify', 'unavailable', 'Spotify authentication timed out or was unreachable.', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard'));
      }
    }
  }

  // Apple Music API
  {
    const appleToken = getEnv('APPLE_MUSIC_DEVELOPER_TOKEN')?.trim();
    if (!appleToken) {
      secretStatus.push(entry('applemusic', 'Apple Music', 'missing', 'Missing server secret: APPLE_MUSIC_DEVELOPER_TOKEN.', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account'));
    } else {
      const storefront = getEnv('APPLE_MUSIC_STOREFRONT')?.trim() || 'us';
      try {
        const upstream = await fetchFn(
          `https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/search?term=velora&types=songs&limit=1`,
          { headers: { Authorization: `Bearer ${appleToken}`, Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) }
        );
        secretStatus.push(
          upstream.status === 401 || upstream.status === 403
            ? entry('applemusic', 'Apple Music', 'invalid', 'Apple Music rejected the developer token.', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account')
            : upstream.ok
              ? entry('applemusic', 'Apple Music', 'authenticated', 'Apple Music developer token authenticated and API responded (metadata only).', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account')
              : entry('applemusic', 'Apple Music', 'error', `Apple Music returned HTTP ${upstream.status}.`, true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account')
        );
      } catch {
        secretStatus.push(entry('applemusic', 'Apple Music', 'error', 'Apple Music connectivity timed out.', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account'));
      }
    }
  }

  // AcoustID
  secretStatus.push(
    getEnv('ACOUSTID_CLIENT_KEY')?.trim()
      ? entry('acoustid', 'AcoustID', 'configured', 'Client key is configured; real Chromaprint fingerprint generation is still required.', true, ['ACOUSTID_CLIENT_KEY'], 'api-key', 'https://acoustid.org/new-client')
      : entry('acoustid', 'AcoustID', 'missing', 'Missing server secret: ACOUSTID_CLIENT_KEY.', true, ['ACOUSTID_CLIENT_KEY'], 'api-key', 'https://acoustid.org/new-client')
  );

  // Ampache
  {
    const base = checkVariables(
      getEnv,
      ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'],
      'ampache',
      'Ampache',
      'server-account',
      'https://ampache.org/api/api-introduction.html'
    );
    if (base.state !== 'configured') {
      secretStatus.push(base);
    } else {
      try {
        const url = new URL(getEnv('AMPACHE_URL')!.trim());
        url.pathname = `${url.pathname.replace(/\/$/, '')}/server/json.server.php`;
        const user = getEnv('AMPACHE_USERNAME')!.trim();
        const upstream = await fetchFn(
          `${url}?action=ping&username=${encodeURIComponent(user)}&format=json`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) }
        );
        const body = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          secretStatus.push(entry('ampache', 'Ampache', 'invalid', `Ampache returned HTTP ${upstream.status}.`, true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html'));
        } else if (isRecord(body) && body.error) {
          secretStatus.push(entry('ampache', 'Ampache', 'invalid', 'Ampache ping returned an error response.', true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html'));
        } else {
          secretStatus.push(entry('ampache', 'Ampache', 'configured', 'Ampache endpoint is reachable; full handshake runs per search.', true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html'));
        }
      } catch {
        secretStatus.push(entry('ampache', 'Ampache', 'error', 'Ampache URL is invalid or unreachable.', true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html'));
      }
    }
  }

  // Funkwhale
  {
    const funkwhaleUrl = getEnv('FUNKWHALE_URL')?.trim();
    if (!funkwhaleUrl) {
      secretStatus.push(entry('funkwhale', 'Funkwhale', 'missing', 'Missing server secret: FUNKWHALE_URL.', true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/'));
    } else {
      try {
        const url = new URL(funkwhaleUrl);
        url.pathname = `${url.pathname.replace(/\/$/, '')}/api/v1/instance/`;
        const upstream = await fetchFn(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
        const body = await upstream.json().catch(() => null);
        secretStatus.push(
          upstream.ok && isRecord(body)
            ? entry('funkwhale', 'Funkwhale', 'connected', 'Funkwhale server responded successfully.', true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/')
            : entry('funkwhale', 'Funkwhale', 'invalid', `Funkwhale returned HTTP ${upstream.status}.`, true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/')
        );
      } catch {
        secretStatus.push(entry('funkwhale', 'Funkwhale', 'error', 'Funkwhale URL is invalid or unreachable.', true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/'));
      }
    }
  }

  // Mopidy
  {
    const mopidyUrl = getEnv('MOPIDY_RPC_URL')?.trim();
    if (!mopidyUrl) {
      secretStatus.push(entry('mopidy', 'Mopidy', 'missing', 'Missing server secret: MOPIDY_RPC_URL.', true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/'));
    } else {
      try {
        const upstream = await fetchFn(mopidyUrl, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'core.get_version' }),
          signal: AbortSignal.timeout(8_000),
        });
        const body = await upstream.json().catch(() => null);
        secretStatus.push(
          upstream.ok && isRecord(body) && 'result' in body && !('error' in body)
            ? entry('mopidy', 'Mopidy', 'connected', 'Mopidy JSON-RPC endpoint responded successfully.', true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/')
            : entry('mopidy', 'Mopidy', 'invalid', `Mopidy returned an invalid RPC response (HTTP ${upstream.status}).`, true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/')
        );
      } catch {
        secretStatus.push(entry('mopidy', 'Mopidy', 'error', 'Mopidy RPC URL is invalid or unreachable.', true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/'));
      }
    }
  }

  // Partner / OAuth gated providers
  secretStatus.push(
    checkVariables(
      getEnv,
      ['BANDCAMP_PROXY_URL', 'BANDCAMP_CLIENT_ID', 'BANDCAMP_CLIENT_SECRET'],
      'bandcamp',
      'Bandcamp',
      'proxy',
      'https://bandcamp.com/developer'
    )
  );
  secretStatus.push(
    checkVariables(
      getEnv,
      ['QOBUZ_PROXY_URL', 'QOBUZ_APP_ID', 'QOBUZ_APP_SECRET'],
      'qobuz',
      'Qobuz',
      'proxy',
      'https://www.qobuz.com/applications'
    )
  );
  secretStatus.push(
    checkVariables(
      getEnv,
      ['SOUNDCLOUD_CLIENT_ID', 'SOUNDCLOUD_CLIENT_SECRET'],
      'soundcloud',
      'SoundCloud',
      'oauth',
      'https://developers.soundcloud.com/'
    )
  );

  // Per-user encrypted personal music servers (Navidrome / Subsonic)
  const encKeyConfigured = Boolean(
    getEnv('PERSONAL_MUSIC_ENCRYPTION_KEY')?.trim() ||
      getEnv('VELORA_TOKEN_ENCRYPTION_KEY')?.trim()
  );
  const userPersonalProviders = new Map<string, { status: string; label: string }>();
  const sbUrl = getEnv('SUPABASE_URL')?.trim();
  const sbAnon = getEnv('SUPABASE_ANON_KEY')?.trim();
  if (authHeader?.startsWith('Bearer ') && sbUrl && sbAnon) {
    try {
      const userRes = await fetchFn(`${sbUrl.replace(/\/$/, '')}/auth/v1/user`, {
        headers: { Authorization: authHeader, apikey: sbAnon },
        signal: AbortSignal.timeout(5_000),
      });
      if (userRes.ok) {
        const acctRes = await fetchFn(
          `${sbUrl.replace(/\/$/, '')}/rest/v1/nexus_provider_accounts?select=provider_key,status,account_label&provider_key=in.(navidrome,subsonic)`,
          {
            headers: { Authorization: authHeader, apikey: sbAnon },
            signal: AbortSignal.timeout(5_000),
          }
        );
        if (acctRes.ok) {
          const rows = (await acctRes.json()) as Array<{
            provider_key: string;
            status: string;
            account_label: string;
          }>;
          for (const row of rows) {
            if (!userPersonalProviders.has(row.provider_key) || row.status === 'connected') {
              userPersonalProviders.set(row.provider_key, {
                status: row.status,
                label: row.account_label,
              });
            }
          }
        }
      }
    } catch {
      // Leave userPersonalProviders empty when user session lookup fails
    }
  }

  for (const provider of [
    { id: 'navidrome', name: 'Navidrome', docsUrl: 'https://www.navidrome.org/docs/developer/api/' },
    { id: 'subsonic', name: 'Subsonic Compatible Server', docsUrl: 'https://opensubsonic.netlify.app/' },
  ]) {
    const variables = ['PERSONAL_MUSIC_ENCRYPTION_KEY', 'PLAYBACK_TOKEN_SECRET'];
    if (!encKeyConfigured) {
      secretStatus.push(
        entry(
          provider.id,
          provider.name,
          'missing',
          'Missing server secret: PERSONAL_MUSIC_ENCRYPTION_KEY (required for encrypted user connections).',
          true,
          variables,
          'server-account',
          provider.docsUrl
        )
      );
      continue;
    }
    const userConn = userPersonalProviders.get(provider.id);
    if (!userConn) {
      secretStatus.push(
        entry(
          provider.id,
          provider.name,
          'missing',
          `No per-user encrypted ${provider.name} connection is configured for this account.`,
          true,
          variables,
          'server-account',
          provider.docsUrl
        )
      );
    } else if (userConn.status === 'connected') {
      secretStatus.push(
        entry(
          provider.id,
          provider.name,
          'authenticated',
          `Connected to your encrypted personal server (${userConn.label}).`,
          true,
          variables,
          'server-account',
          provider.docsUrl
        )
      );
    } else {
      secretStatus.push(
        entry(
          provider.id,
          provider.name,
          'invalid',
          `Personal server connection (${userConn.label}) is ${userConn.status}.`,
          true,
          variables,
          'server-account',
          provider.docsUrl
        )
      );
    }
  }

  // Public APIs (including live Cover Art Archive check)
  const publicStatuses = await Promise.all([
    publicCheck('musicbrainz', 'MusicBrainz', 'https://musicbrainz.org/ws/2/recording/?query=recording%3Avelora&limit=1&fmt=json', 'https://musicbrainz.org/doc/MusicBrainz_API'),
    publicCheck('coverartarchive', 'Cover Art Archive', 'https://coverartarchive.org/', 'https://musicbrainz.org/doc/Cover_Art_Archive/API'),
    publicCheck('deezer', 'Deezer', 'https://api.deezer.com/search?q=velora&limit=1', 'https://developers.deezer.com/api'),
    publicCheck('lrclib', 'LRCLIB', 'https://lrclib.net/api/search?q=velora&limit=1', 'https://lrclib.net/docs'),
    publicCheck('audius', 'Audius', 'https://api.audius.co/v1/tracks/search?query=velora&limit=1&app_name=VELORA', 'https://docs.audius.org/developers/api'),
    publicCheck('internet-archive', 'Internet Archive', 'https://archive.org/advancedsearch.php?q=velora+AND+mediatype%3Aaudio&rows=1&output=json', 'https://archive.org/developers/index.html'),
  ]);

  // Supabase Storage: verify actual reachability rather than assuming initialized = operational
  if (!sbUrl || !sbAnon) {
    secretStatus.push(
      entry(
        'supabase-storage',
        'VELORA Cloud Storage',
        'missing',
        'Supabase backend URL or anon key is missing.',
        true,
        ['SUPABASE_URL', 'SUPABASE_ANON_KEY'],
        'supabase',
        'https://supabase.com/dashboard'
      )
    );
  } else {
    try {
      const storageRes = await fetchFn(`${sbUrl.replace(/\/$/, '')}/auth/v1/health`, {
        headers: { apikey: sbAnon, Accept: 'application/json' },
        signal: AbortSignal.timeout(5_000),
      });
      secretStatus.push(
        storageRes.ok
          ? entry(
              'supabase-storage',
              'VELORA Cloud Storage',
              'connected',
              'Supabase backend health check succeeded.',
              true,
              ['SUPABASE_URL', 'SUPABASE_ANON_KEY'],
              'supabase',
              'https://supabase.com/dashboard'
            )
          : entry(
              'supabase-storage',
              'VELORA Cloud Storage',
              classifyHttpErrorState(storageRes.status),
              `Supabase health check returned HTTP ${storageRes.status}.`,
              true,
              ['SUPABASE_URL', 'SUPABASE_ANON_KEY'],
              'supabase',
              'https://supabase.com/dashboard'
            )
      );
    } catch {
      secretStatus.push(
        entry(
          'supabase-storage',
          'VELORA Cloud Storage',
          'unavailable',
          'Supabase backend health check timed out or failed.',
          true,
          ['SUPABASE_URL', 'SUPABASE_ANON_KEY'],
          'supabase',
          'https://supabase.com/dashboard'
        )
      );
    }
  }

  return finalize([...publicStatuses, ...secretStatus]);
}
