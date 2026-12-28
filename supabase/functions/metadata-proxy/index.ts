import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createTheAudioDBProxy } from './theaudiodb.ts';
import { searchJamendoTracks } from './jamendo.ts';

const ALLOWED_ORIGINS = new Set([
  'https://velora.veloramusic00.workers.dev',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'capacitor://localhost',
  'https://localhost',
]);

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://velora.veloramusic00.workers.dev';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

const MB_USER_AGENT = 'VELORA/1.0 (https://velora.audio)';
let mbQueue: Promise<void> = Promise.resolve();
let lastMbCallMs = 0;
const theAudioDBProxy = createTheAudioDBProxy({
  getApiKey: () => Deno.env.get('THEAUDIODB_API_KEY'),
});

async function waitMusicBrainzTurn(): Promise<void> {
  const nextTurn = mbQueue.then(async () => {
    const elapsed = Date.now() - lastMbCallMs;
    if (lastMbCallMs > 0 && elapsed < 1050) {
      await new Promise((r) => setTimeout(r, 1050 - elapsed));
    }
    lastMbCallMs = Date.now();
  });
  mbQueue = nextTurn.catch(() => {});
  await nextTurn;
}

function jsonResponse(req: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(req);

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse(req, { error: 'Origin not allowed' }, 403);
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  try {
    const body = (await req.json()) as {
      action?: 'provider_status';
      provider?:
        | 'musicbrainz'
        | 'acoustid'
        | 'jamendo'
        | 'theaudiodb'
        | 'lastfm'
        | 'discogs'
        | 'spotify'
        | 'youtube'
        | 'applemusic'
        | 'deezer'
        | 'lrclib'
        | 'navidrome'
        | 'subsonic'
        | 'ampache'
        | 'funkwhale'
        | 'mopidy';
      path?: string;
      params?: Record<string, string>;
      endpoint?: string;
    };

    if (body.action === 'provider_status') {
      const status = (
        id: string,
        name: string,
        state: 'public' | 'missing' | 'configured' | 'invalid' | 'authenticated' | 'connected' | 'error',
        message: string,
        credentialRequired: boolean,
        configuredVariables: string[],
        authType: 'none' | 'api-key' | 'oauth' | 'server-account' | 'proxy' | 'supabase',
        registrationUrl?: string
      ) => ({
        id,
        name,
        state,
        message,
        credentialRequired,
        configuredVariables,
        authType,
        ...(registrationUrl ? { registrationUrl } : {}),
      });

      const checkConfigured = (
        variables: string[],
        id: string,
        name: string,
        authType: 'api-key' | 'oauth' = 'api-key'
      ): ReturnType<typeof status> => {
        const present = variables.filter((name) => Boolean(Deno.env.get(name)?.trim()));
        if (present.length === 0) {
          return status(
            id,
            name,
            'missing',
            `Missing server secret${variables.length > 1 ? 's' : ''}: ${variables.join(', ')}.`,
            true,
            variables,
            authType
          );
        }
        if (present.length !== variables.length) {
          return status(
            id,
            name,
            'invalid',
            `Incomplete credentials: configure ${variables.filter((name) => !Deno.env.get(name)?.trim()).join(', ')}.`,
            true,
            variables,
            authType
          );
        }
        return status(id, name, 'configured', 'Credentials are configured; API connectivity check pending.', true, variables, authType);
      };

      const publicCheck = async (
        id: string,
        name: string,
        url: string,
        registrationUrl: string
      ) => {
        try {
          const upstream = await fetch(url, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(8_000),
          });
          if (!upstream.ok) {
            return status(id, name, 'error', `Public endpoint returned HTTP ${upstream.status}.`, false, [], 'none', registrationUrl);
          }
          return status(id, name, 'connected', 'No private credential required; public API connectivity succeeded.', false, [], 'none', registrationUrl);
        } catch {
          return status(id, name, 'error', 'Public endpoint was unreachable or timed out.', false, [], 'none', registrationUrl);
        }
      };

      const secretStatus: Array<ReturnType<typeof status>> = [];
      const addKeyStatus = async (
        id: string,
        name: string,
        variable: string,
        testUrl: (value: string) => string,
        registrationUrl: string,
        authType: 'api-key' | 'oauth' = 'api-key'
      ) => {
        const base = checkConfigured([variable], id, name, authType);
        if (base.state !== 'configured') {
          secretStatus.push(base);
          return;
        }
        try {
          const upstream = await fetch(testUrl(Deno.env.get(variable)!.trim()), {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(8_000),
          });
          if (upstream.status === 401 || upstream.status === 403) {
            secretStatus.push(status(id, name, 'invalid', 'Credentials were rejected by the provider.', true, [variable], authType, registrationUrl));
          } else if (!upstream.ok) {
            secretStatus.push(status(id, name, 'error', `Provider returned HTTP ${upstream.status}.`, true, [variable], authType, registrationUrl));
          } else {
            secretStatus.push(status(id, name, 'connected', 'Credential accepted and provider API responded successfully.', true, [variable], authType, registrationUrl));
          }
        } catch {
          secretStatus.push(status(id, name, 'error', 'Configured credential is present, but provider connectivity timed out.', true, [variable], authType, registrationUrl));
        }
      };

      await addKeyStatus(
        'lastfm',
        'Last.fm',
        'LASTFM_API_KEY',
        (key) => `https://ws.audioscrobbler.com/2.0/?method=track.search&track=velora&limit=1&api_key=${encodeURIComponent(key)}&format=json`,
        'https://www.last.fm/api/account/create'
      );
      await addKeyStatus(
        'theaudiodb',
        'TheAudioDB',
        'THEAUDIODB_API_KEY',
        (key) => `https://www.theaudiodb.com/api/v1/json/${encodeURIComponent(key)}/search.php?s=Velora`,
        'https://www.theaudiodb.com/api_guide.php'
      );
      await addKeyStatus(
        'jamendo',
        'Jamendo',
        'JAMENDO_CLIENT_ID',
        (key) => `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(key)}&format=json&limit=1&search=velora`,
        'https://developer.jamendo.com/v3.0'
      );
      await addKeyStatus(
        'youtube',
        'YouTube Data API',
        'YOUTUBE_DATA_API_KEY',
        (key) => `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q=velora&key=${encodeURIComponent(key)}`,
        'https://console.cloud.google.com/apis/credentials'
      );

      const discogsToken = Deno.env.get('DISCOGS_TOKEN')?.trim();
      if (!discogsToken) secretStatus.push(status('discogs', 'Discogs', 'missing', 'Missing server secret: DISCOGS_TOKEN.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers'));
      else {
        try {
          const upstream = await fetch('https://api.discogs.com/database/search?q=velora&type=release&per_page=1', { headers: { Authorization: `Discogs token=${discogsToken}`, 'User-Agent': 'VELORA/1.0' }, signal: AbortSignal.timeout(8_000) });
          secretStatus.push(upstream.status === 401 || upstream.status === 403
            ? status('discogs', 'Discogs', 'invalid', 'Discogs rejected the configured token.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers')
            : upstream.ok
              ? status('discogs', 'Discogs', 'connected', 'Discogs token accepted and API responded successfully.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers')
              : status('discogs', 'Discogs', 'error', `Discogs returned HTTP ${upstream.status}.`, true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers'));
        } catch {
          secretStatus.push(status('discogs', 'Discogs', 'error', 'Discogs connectivity timed out.', true, ['DISCOGS_TOKEN'], 'api-key', 'https://www.discogs.com/settings/developers'));
        }
      }

      const spotifyId = Deno.env.get('SPOTIFY_CLIENT_ID')?.trim();
      const spotifySecret = Deno.env.get('SPOTIFY_CLIENT_SECRET')?.trim();
      if (!spotifyId || !spotifySecret) {
        secretStatus.push(status('spotify', 'Spotify', 'missing', 'Missing SPOTIFY_CLIENT_ID and/or SPOTIFY_CLIENT_SECRET.', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard'));
      } else {
        try {
          const basic = btoa(`${spotifyId}:${spotifySecret}`);
          const upstream = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials', signal: AbortSignal.timeout(8_000) });
          secretStatus.push(upstream.status === 400 || upstream.status === 401
            ? status('spotify', 'Spotify', 'invalid', 'Spotify OAuth credentials were rejected.', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard')
            : upstream.ok
              ? status('spotify', 'Spotify', 'authenticated', 'Spotify client credentials authenticated successfully.', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard')
              : status('spotify', 'Spotify', 'error', `Spotify returned HTTP ${upstream.status}.`, true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard'));
        } catch {
          secretStatus.push(status('spotify', 'Spotify', 'error', 'Spotify authentication timed out.', true, ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], 'oauth', 'https://developer.spotify.com/dashboard'));
        }
      }

      const appleToken = Deno.env.get('APPLE_MUSIC_DEVELOPER_TOKEN')?.trim();
      if (!appleToken) secretStatus.push(status('applemusic', 'Apple Music', 'missing', 'Missing server secret: APPLE_MUSIC_DEVELOPER_TOKEN.', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account'));
      else {
        const storefront = Deno.env.get('APPLE_MUSIC_STOREFRONT')?.trim() || 'us';
        try {
          const upstream = await fetch(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/search?term=velora&types=songs&limit=1`, { headers: { Authorization: `Bearer ${appleToken}`, Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
          secretStatus.push(upstream.status === 401 || upstream.status === 403
            ? status('applemusic', 'Apple Music', 'invalid', 'Apple Music rejected the developer token.', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account')
            : upstream.ok
              ? status('applemusic', 'Apple Music', 'authenticated', 'Apple Music developer token authenticated and API responded.', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account')
              : status('applemusic', 'Apple Music', 'error', `Apple Music returned HTTP ${upstream.status}.`, true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account'));
        } catch {
          secretStatus.push(status('applemusic', 'Apple Music', 'error', 'Apple Music connectivity timed out.', true, ['APPLE_MUSIC_DEVELOPER_TOKEN', 'APPLE_MUSIC_STOREFRONT'], 'oauth', 'https://developer.apple.com/account'));
        }
      }

      const acoustidKey = Deno.env.get('ACOUSTID_CLIENT_KEY')?.trim();
      secretStatus.push(acoustidKey
        ? status('acoustid', 'AcoustID', 'configured', 'Client key is configured; real Chromaprint fingerprint generation is still required.', true, ['ACOUSTID_CLIENT_KEY'], 'api-key', 'https://acoustid.org/new-client')
        : status('acoustid', 'AcoustID', 'missing', 'Missing server secret: ACOUSTID_CLIENT_KEY.', true, ['ACOUSTID_CLIENT_KEY'], 'api-key', 'https://acoustid.org/new-client'));

      const ampacheUrl = Deno.env.get('AMPACHE_URL')?.trim();
      const ampacheUser = Deno.env.get('AMPACHE_USERNAME')?.trim();
      const ampachePassword = Deno.env.get('AMPACHE_PASSWORD')?.trim();
      if (!ampacheUrl || !ampacheUser || !ampachePassword) {
        secretStatus.push(status('ampache', 'Ampache', 'missing', 'Missing AMPACHE_URL, AMPACHE_USERNAME and/or AMPACHE_PASSWORD.', true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html'));
      } else {
        try {
          const url = new URL(ampacheUrl);
          url.pathname = `${url.pathname.replace(/\/$/, '')}/server/json.server.php`;
          const upstream = await fetch(`${url}?action=ping&username=${encodeURIComponent(ampacheUser)}&format=json`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
          secretStatus.push(upstream.ok
            ? status('ampache', 'Ampache', 'configured', 'Ampache endpoint is reachable; complete server authentication is required.', true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html')
            : status('ampache', 'Ampache', 'invalid', `Ampache returned HTTP ${upstream.status}.`, true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html'));
        } catch {
          secretStatus.push(status('ampache', 'Ampache', 'error', 'Ampache URL is invalid or unreachable.', true, ['AMPACHE_URL', 'AMPACHE_USERNAME', 'AMPACHE_PASSWORD'], 'server-account', 'https://ampache.org/api/api-introduction.html'));
        }
      }

      const funkwhaleUrl = Deno.env.get('FUNKWHALE_URL')?.trim();
      if (!funkwhaleUrl) {
        secretStatus.push(status('funkwhale', 'Funkwhale', 'missing', 'Missing server secret: FUNKWHALE_URL.', true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/'));
      } else {
        try {
          const url = new URL(funkwhaleUrl);
          url.pathname = `${url.pathname.replace(/\/$/, '')}/api/v1/instance/`;
          const upstream = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
          secretStatus.push(upstream.ok
            ? status('funkwhale', 'Funkwhale', 'connected', 'Funkwhale server responded successfully.', true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/')
            : status('funkwhale', 'Funkwhale', 'invalid', `Funkwhale returned HTTP ${upstream.status}.`, true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/'));
        } catch {
          secretStatus.push(status('funkwhale', 'Funkwhale', 'error', 'Funkwhale URL is invalid or unreachable.', true, ['FUNKWHALE_URL', 'FUNKWHALE_TOKEN'], 'server-account', 'https://docs.funkwhale.audio/'));
        }
      }

      const mopidyUrl = Deno.env.get('MOPIDY_RPC_URL')?.trim();
      if (!mopidyUrl) {
        secretStatus.push(status('mopidy', 'Mopidy', 'missing', 'Missing server secret: MOPIDY_RPC_URL.', true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/'));
      } else {
        try {
          const upstream = await fetch(mopidyUrl, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'core.get_version' }), signal: AbortSignal.timeout(8_000) });
          secretStatus.push(upstream.ok
            ? status('mopidy', 'Mopidy', 'connected', 'Mopidy JSON-RPC endpoint responded successfully.', true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/')
            : status('mopidy', 'Mopidy', 'invalid', `Mopidy returned HTTP ${upstream.status}.`, true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/'));
        } catch {
          secretStatus.push(status('mopidy', 'Mopidy', 'error', 'Mopidy RPC URL is invalid or unreachable.', true, ['MOPIDY_RPC_URL'], 'server-account', 'https://docs.mopidy.com/en/latest/api/http/'));
        }
      }

      const bandcampProxy = Deno.env.get('BANDCAMP_PROXY_URL')?.trim();
      if (!bandcampProxy) {
        secretStatus.push(status('bandcamp', 'Bandcamp', 'missing', 'Missing official partner proxy URL or server credentials.', true, ['BANDCAMP_PROXY_URL', 'BANDCAMP_CLIENT_ID', 'BANDCAMP_CLIENT_SECRET'], 'proxy', 'https://bandcamp.com/developer'));
      } else {
        secretStatus.push(status('bandcamp', 'Bandcamp', 'configured', 'Official Bandcamp proxy URL is configured; account authorization is checked at request time.', true, ['BANDCAMP_PROXY_URL', 'BANDCAMP_CLIENT_ID', 'BANDCAMP_CLIENT_SECRET'], 'proxy', 'https://bandcamp.com/developer'));
      }

      const qobuzProxy = Deno.env.get('QOBUZ_PROXY_URL')?.trim();
      if (!qobuzProxy) {
        secretStatus.push(status('qobuz', 'Qobuz', 'missing', 'Missing official partner proxy URL or server credentials.', true, ['QOBUZ_PROXY_URL', 'QOBUZ_APP_ID', 'QOBUZ_APP_SECRET'], 'proxy', 'https://www.qobuz.com/applications'));
      } else {
        secretStatus.push(status('qobuz', 'Qobuz', 'configured', 'Official Qobuz partner proxy URL is configured; user entitlement is checked at request time.', true, ['QOBUZ_PROXY_URL', 'QOBUZ_APP_ID', 'QOBUZ_APP_SECRET'], 'proxy', 'https://www.qobuz.com/applications'));
      }

      const soundCloudId = Deno.env.get('SOUNDCLOUD_CLIENT_ID')?.trim();
      const soundCloudSecret = Deno.env.get('SOUNDCLOUD_CLIENT_SECRET')?.trim();
      secretStatus.push(soundCloudId && soundCloudSecret
        ? status('soundcloud', 'SoundCloud', 'configured', 'OAuth application credentials are configured; user authorization is still required.', true, ['SOUNDCLOUD_CLIENT_ID', 'SOUNDCLOUD_CLIENT_SECRET'], 'oauth', 'https://developers.soundcloud.com/')
        : status('soundcloud', 'SoundCloud', 'missing', 'Missing SOUNDCLOUD_CLIENT_ID and/or SOUNDCLOUD_CLIENT_SECRET.', true, ['SOUNDCLOUD_CLIENT_ID', 'SOUNDCLOUD_CLIENT_SECRET'], 'oauth', 'https://developers.soundcloud.com/'));

      const encKeyConfigured = Boolean(
        Deno.env.get('PERSONAL_MUSIC_ENCRYPTION_KEY')?.trim() ||
          Deno.env.get('VELORA_TOKEN_ENCRYPTION_KEY')?.trim()
      );
      let userPersonalProviders = new Map<string, { status: string; label: string }>();
      const authHeader = req.headers.get('authorization');
      const sbUrl = Deno.env.get('SUPABASE_URL')?.trim();
      const sbAnon = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
      if (authHeader?.startsWith('Bearer ') && sbUrl && sbAnon) {
        try {
          const userRes = await fetch(`${sbUrl.replace(/\/$/, '')}/auth/v1/user`, {
            headers: { Authorization: authHeader, apikey: sbAnon },
            signal: AbortSignal.timeout(5_000),
          });
          if (userRes.ok) {
            const acctRes = await fetch(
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

      const personalProviders: Array<{ id: string; name: string; authType: 'server-account'; docsUrl: string }> = [
        { id: 'navidrome', name: 'Navidrome', authType: 'server-account', docsUrl: 'https://www.navidrome.org/docs/developer/api/' },
        { id: 'subsonic', name: 'Subsonic Compatible Server', authType: 'server-account', docsUrl: 'https://opensubsonic.netlify.app/' },
      ];
      for (const provider of personalProviders) {
        const variables = ['PERSONAL_MUSIC_ENCRYPTION_KEY', 'PLAYBACK_TOKEN_SECRET'];
        if (!encKeyConfigured) {
          secretStatus.push(
            status(
              provider.id,
              provider.name,
              'missing',
              'Missing server secret: PERSONAL_MUSIC_ENCRYPTION_KEY (required for encrypted user connections).',
              true,
              variables,
              provider.authType,
              provider.docsUrl
            )
          );
          continue;
        }
        const userConn = userPersonalProviders.get(provider.id);
        if (!userConn) {
          secretStatus.push(
            status(
              provider.id,
              provider.name,
              'missing',
              `No per-user encrypted ${provider.name} connection is configured for this account.`,
              true,
              variables,
              provider.authType,
              provider.docsUrl
            )
          );
        } else if (userConn.status === 'connected') {
          secretStatus.push(
            status(
              provider.id,
              provider.name,
              'authenticated',
              `Connected to your encrypted personal server (${userConn.label}).`,
              true,
              variables,
              provider.authType,
              provider.docsUrl
            )
          );
        } else {
          secretStatus.push(
            status(
              provider.id,
              provider.name,
              'invalid',
              `Personal server connection (${userConn.label}) is ${userConn.status}.`,
              true,
              variables,
              provider.authType,
              provider.docsUrl
            )
          );
        }
      }

      const publicStatuses = [
        ...await Promise.all([
        publicCheck('musicbrainz', 'MusicBrainz', 'https://musicbrainz.org/ws/2/recording/?query=recording%3Avelora&limit=1&fmt=json', 'https://musicbrainz.org/doc/MusicBrainz_API'),
        publicCheck('deezer', 'Deezer', 'https://api.deezer.com/search?q=velora&limit=1', 'https://developers.deezer.com/api'),
        publicCheck('lrclib', 'LRCLIB', 'https://lrclib.net/api/search?q=velora&limit=1', 'https://lrclib.net/docs'),
        publicCheck('audius', 'Audius', 'https://api.audius.co/v1/tracks/search?query=velora&limit=1&app_name=VELORA', 'https://docs.audius.org/developers/api'),
        publicCheck('internet-archive', 'Internet Archive', 'https://archive.org/advancedsearch.php?q=velora+AND+mediatype%3Aaudio&rows=1&output=json', 'https://archive.org/developers/index.html'),
        ]),
        status('coverartarchive', 'Cover Art Archive', 'public', 'Public artwork API; no private credential required.', false, [], 'none', 'https://musicbrainz.org/doc/Cover_Art_Archive/API'),
      ];

      const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
      const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
      secretStatus.push(supabaseUrl && supabaseAnon
        ? status('supabase-storage', 'VELORA Cloud Storage', 'connected', 'Supabase backend configuration is available.', true, ['SUPABASE_URL', 'SUPABASE_ANON_KEY'], 'supabase', 'https://supabase.com/dashboard')
        : status('supabase-storage', 'VELORA Cloud Storage', 'missing', 'Supabase backend URL or anon key is missing.', true, ['SUPABASE_URL', 'SUPABASE_ANON_KEY'], 'supabase', 'https://supabase.com/dashboard'));

      return jsonResponse(req, { providers: [...publicStatuses, ...secretStatus] });
    }

    if (body.provider === 'musicbrainz') {
      const path = (body.path ?? '').trim();
      const isAllowedResource = /^\/(recording|release|release-group|artist|isrc|work)\b/i.test(path);
      if (
        !isAllowedResource ||
        path.includes('..') ||
        path.includes('//') ||
        path.includes('\\') ||
        path.includes('@') ||
        path.includes('#')
      ) {
        return jsonResponse(req, { error: 'Invalid or disallowed MusicBrainz API path' }, 400);
      }

      await waitMusicBrainzTurn();

      const targetUrl = `https://musicbrainz.org/ws/2${path}`;
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': MB_USER_AGENT,
          Accept: 'application/json',
        },
      });
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'acoustid') {
      const clientKey = Deno.env.get('ACOUSTID_CLIENT_KEY');
      if (!clientKey) {
        return jsonResponse(
          req,
          { error: 'ACOUSTID_CLIENT_KEY secret is not configured on the Supabase Edge Function.' },
          501
        );
      }
      const fp = body.params?.fingerprint ?? '';
      const duration = body.params?.duration ?? '';
      if (!fp || !duration) {
        return jsonResponse(req, { error: 'fingerprint and duration are required' }, 400);
      }
      const query = new URLSearchParams({
        client: clientKey,
        meta: 'recordings+releasegroups+compress',
        duration,
        fingerprint: fp,
        format: 'json',
      });
      const upstream = await fetch(`https://api.acoustid.org/v2/lookup?${query.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'theaudiodb') {
      const result = await theAudioDBProxy.handle(body.endpoint, body.params);
      return jsonResponse(req, result.body, result.status);
    }

    if (body.provider === 'jamendo') {
      const clientId = Deno.env.get('JAMENDO_CLIENT_ID');
      if (!clientId) {
        return jsonResponse(
          req,
          { error: 'JAMENDO_CLIENT_ID secret is not configured on the Supabase Edge Function.' },
          501
        );
      }
      const result = await searchJamendoTracks(
        clientId,
        body.params,
        fetch,
        AbortSignal.any([req.signal, AbortSignal.timeout(12_000)])
      );
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'lastfm') {
      const apiKey = Deno.env.get('LASTFM_API_KEY');
      if (!apiKey) return jsonResponse(req, { error: 'LASTFM_API_KEY secret is not configured.' }, 501);
      const params = new URLSearchParams({
        method: body.params?.method ?? 'track.search',
        track: body.params?.track ?? '',
        limit: body.params?.limit ?? '10',
        api_key: apiKey,
        format: 'json',
      });
      const upstream = await fetch(`https://ws.audioscrobbler.com/2.0/?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'discogs') {
      const token = Deno.env.get('DISCOGS_TOKEN');
      if (!token) return jsonResponse(req, { error: 'DISCOGS_TOKEN secret is not configured.' }, 501);
      if (body.params?.id) {
        const id = body.params.id.trim();
        if (!/^\d+$/.test(id)) return jsonResponse(req, { error: 'Invalid Discogs release ID.' }, 400);
        const upstream = await fetch(`https://api.discogs.com/releases/${encodeURIComponent(id)}`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Discogs token=${token}`,
            'User-Agent': 'VELORA/1.0',
          },
          signal: AbortSignal.timeout(12_000),
        });
        if (!upstream.ok) {
          return new Response(await upstream.text(), {
            status: upstream.status,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        const release = await upstream.json() as {
          id?: number;
          title?: string;
          thumb?: string;
          images?: Array<{ resource_url?: string; type?: string }>;
        };
        const cover = release.images?.find((image) => image.type === 'primary')?.resource_url
          ?? release.images?.[0]?.resource_url
          ?? release.thumb;
        return jsonResponse(req, {
          results: [{ id: release.id, title: release.title, cover_image: cover, thumb: release.thumb }],
        });
      }
      const params = new URLSearchParams({
        q: body.params?.q ?? '',
        type: body.params?.type ?? 'release',
        per_page: body.params?.per_page ?? '10',
      });
      const upstream = await fetch(`https://api.discogs.com/database/search?${params}`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Discogs token=${token}`,
          'User-Agent': 'VELORA/1.0',
        },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'spotify') {
      const clientId = Deno.env.get('SPOTIFY_CLIENT_ID');
      const clientSecret = Deno.env.get('SPOTIFY_CLIENT_SECRET');
      if (!clientId || !clientSecret) {
        return jsonResponse(req, { error: 'SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are not configured.' }, 501);
      }
      const tokenUrl = 'https://accounts.spotify.com/api/token';
      const basic = btoa(`${clientId}:${clientSecret}`);
      const tokenResponse = await fetch(tokenUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(12_000),
      });
      if (!tokenResponse.ok) {
        return new Response(await tokenResponse.text(), {
          status: tokenResponse.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const tokenPayload = await tokenResponse.json() as { access_token?: string };
      if (!tokenPayload.access_token) return jsonResponse(req, { error: 'Spotify did not issue an access token.' }, 502);
      const params = new URLSearchParams({
        q: body.params?.q ?? '',
        type: body.params?.type ?? 'track',
        limit: body.params?.limit ?? '10',
      });
      const upstream = await fetch(`https://api.spotify.com/v1/search?${params}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${tokenPayload.access_token}` },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'youtube') {
      const apiKey = Deno.env.get('YOUTUBE_DATA_API_KEY');
      if (!apiKey) return jsonResponse(req, { error: 'YOUTUBE_DATA_API_KEY secret is not configured.' }, 501);
      const params = new URLSearchParams({
        part: 'snippet',
        q: body.params?.q ?? '',
        type: body.params?.type ?? 'video',
        maxResults: body.params?.maxResults ?? '10',
        key: apiKey,
      });
      const upstream = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'applemusic') {
      const token = Deno.env.get('APPLE_MUSIC_DEVELOPER_TOKEN');
      if (!token) return jsonResponse(req, { error: 'APPLE_MUSIC_DEVELOPER_TOKEN secret is not configured.' }, 501);
      const storefront = (Deno.env.get('APPLE_MUSIC_STOREFRONT') ?? 'us').trim();
      const params = new URLSearchParams({
        term: body.params?.term ?? '',
        types: body.params?.types ?? 'songs',
        limit: body.params?.limit ?? '10',
      });
      const upstream = await fetch(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/search?${params}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'deezer') {
      const params = new URLSearchParams({
        q: body.params?.q ?? '',
        limit: body.params?.limit ?? '10',
      });
      const upstream = await fetch(`https://api.deezer.com/search?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'lrclib') {
      const params = new URLSearchParams();
      for (const key of ['artist_name', 'track_name', 'album_name', 'duration', 'q'] as const) {
        if (body.params?.[key]) params.set(key, body.params[key]!);
      }
      const endpoint = body.params?.duration
        ? `https://lrclib.net/api/get?${params}`
        : `https://lrclib.net/api/search?${params}`;
      const upstream = await fetch(endpoint, {
        headers: { Accept: 'application/json', 'User-Agent': 'VELORA/1.0 (https://velora.audio)' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'navidrome' || body.provider === 'subsonic') {
      return jsonResponse(
        req,
        {
          error:
            'Shared global personal server credentials are disabled. Use personal-music-proxy with an authenticated per-user encrypted connection.',
        },
        403
      );
    }

    if (body.provider === 'ampache') {
      const baseUrl = Deno.env.get('AMPACHE_URL');
      const username = Deno.env.get('AMPACHE_USERNAME');
      const password = Deno.env.get('AMPACHE_PASSWORD');
      if (!baseUrl || !username || !password) {
        return jsonResponse(req, { error: 'AMPACHE_URL, AMPACHE_USERNAME and AMPACHE_PASSWORD are not configured.' }, 501);
      }
      let base: URL;
      try {
        base = new URL(baseUrl);
        if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid protocol');
      } catch {
        return jsonResponse(req, { error: 'Configured Ampache URL is invalid.' }, 500);
      }
      const timestamp = String(Math.floor(Date.now() / 1000));
      const passwordHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
      const passwordHex = [...new Uint8Array(passwordHash)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const authHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${passwordHex}${timestamp}`));
      const auth = [...new Uint8Array(authHash)].map((b) => b.toString(16).padStart(2, '0')).join('');
      base.pathname = `${base.pathname.replace(/\/$/, '')}/server/json.server.php`;
      base.search = '';
      const handshake = await fetch(`${base}?action=handshake&auth=${encodeURIComponent(auth)}&timestamp=${timestamp}&user=${encodeURIComponent(username)}&version=6.6.0&format=json`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      const handshakePayload = await handshake.text();
      let authKey: string | null = null;
      try {
        const parsed = JSON.parse(handshakePayload) as { auth?: string };
        authKey = parsed.auth ?? null;
      } catch {
        authKey = null;
      }
      if (!handshake.ok || !authKey) {
        return new Response(handshakePayload, {
          status: handshake.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const params = new URLSearchParams({
        action: 'search_songs',
        auth: authKey,
        filter: body.params?.query ?? '',
        limit: body.params?.limit ?? '20',
        format: 'json',
      });
      const upstream = await fetch(`${base}?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'funkwhale') {
      const baseUrl = Deno.env.get('FUNKWHALE_URL');
      const token = Deno.env.get('FUNKWHALE_TOKEN');
      if (!baseUrl) return jsonResponse(req, { error: 'FUNKWHALE_URL secret is not configured.' }, 501);
      let base: URL;
      try {
        base = new URL(baseUrl);
        if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid protocol');
      } catch {
        return jsonResponse(req, { error: 'Configured Funkwhale URL is invalid.' }, 500);
      }
      base.pathname = `${base.pathname.replace(/\/$/, '')}/api/v1/tracks/`;
      base.search = '';
      const params = new URLSearchParams({
        q: body.params?.query ?? '',
        page_size: body.params?.limit ?? '20',
      });
      const upstream = await fetch(`${base}?${params}`, {
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'mopidy') {
      const rpcUrl = Deno.env.get('MOPIDY_RPC_URL');
      if (!rpcUrl) return jsonResponse(req, { error: 'MOPIDY_RPC_URL secret is not configured.' }, 501);
      let base: URL;
      try {
        base = new URL(rpcUrl);
        if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid protocol');
      } catch {
        return jsonResponse(req, { error: 'Configured Mopidy RPC URL is invalid.' }, 500);
      }
      const upstream = await fetch(base, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'core.library.search',
          params: { query: { any: [body.params?.query ?? ''] } },
        }),
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return jsonResponse(req, { error: 'Unsupported provider' }, 400);
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Unexpected metadata proxy failure' },
      500
    );
  }
});
