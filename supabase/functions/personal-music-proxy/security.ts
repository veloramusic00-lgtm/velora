export type PersonalProviderId = 'navidrome' | 'subsonic';

export interface PersonalServerCredentials {
  serverUrl: string;
  username: string;
  password: string;
}

export interface PlaybackTokenClaims {
  sub: string;
  cid: string;
  prv: PersonalProviderId;
  tid: string;
  iat: number;
  exp: number;
  jti: string;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://velora.veloramusic00.workers.dev',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'capacitor://localhost',
  'https://localhost',
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TRACK_ID_REGEX = /^[A-Za-z0-9._:-]{1,128}$/;
const RANGE_HEADER_REGEX = /^bytes=(?:\d+-\d*|\d*-\d+)(?:,\s*(?:\d+-\d*|\d*-\d+))*$/;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
]);

export function buildAllowedOrigins(extraOriginsRaw?: string): Set<string> {
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  if (!extraOriginsRaw) return allowed;
  for (const raw of extraOriginsRaw.split(',')) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'capacitor:') {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  }
  return allowed;
}

export function resolveCorsHeaders(
  req: Request,
  allowedOrigins: Set<string>
): { allowed: boolean; headers: Record<string, string> } {
  const origin = req.headers.get('origin');
  const baseHeaders: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, range, if-range, if-none-match, if-modified-since',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Type, Content-Length, Accept-Ranges, Content-Range, ETag, Last-Modified',
    Vary: 'Origin',
  };
  if (!origin) {
    return { allowed: true, headers: baseHeaders };
  }
  if (!allowedOrigins.has(origin)) {
    return { allowed: false, headers: baseHeaders };
  }
  return {
    allowed: true,
    headers: {
      ...baseHeaders,
      'Access-Control-Allow-Origin': origin,
    },
  };
}

export function isValidPersonalProvider(value: unknown): value is PersonalProviderId {
  return value === 'navidrome' || value === 'subsonic';
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function validateTrackId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || !TRACK_ID_REGEX.test(trimmed)) return null;
  if (trimmed.includes('..')) return null;
  return trimmed;
}

export function validateRangeHeader(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return null;
  return RANGE_HEADER_REGEX.test(trimmed) ? trimmed : null;
}

function isBlockedIpv4Tuple(octets: number[]): boolean {
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved (224.0.0.0/4+)
  return false;
}

function isBlockedIpOrHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return true;
  }

  // IPv6 literals (URL.hostname preserves [brackets] in JS)
  if (host.startsWith('[') || host.includes(':')) {
    const bare = host.replace(/^\[|\]$/g, '').split('%')[0];
    if (
      bare === '::' ||
      bare === '::1' ||
      bare.startsWith('fc') ||
      bare.startsWith('fd') ||
      bare.startsWith('fe8') ||
      bare.startsWith('fe9') ||
      bare.startsWith('fea') ||
      bare.startsWith('feb') ||
      bare.startsWith('ff') ||
      bare.startsWith('::ffff:')
    ) {
      return true;
    }
    // Block all raw IPv6 literals to avoid mapped/ambiguous internal ranges
    return true;
  }

  // Numeric/hex/octal obfuscated IPv4 (e.g. 2130706433 or 0x7f000001)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }

  // Dotted numeric IPv4 (including octal/hex segments)
  if (/^(?:\d+|0x[0-9a-f]+)(?:\.(?:\d+|0x[0-9a-f]+)){1,3}$/i.test(host)) {
    const parts = host.split('.');
    if (parts.length !== 4) return true;
    if (parts.some((p) => p.length > 1 && p.startsWith('0'))) return true; // octal/leading zero
    return isBlockedIpv4Tuple(parts.map((p) => Number(p)));
  }

  // Require at least one dot in public hostname
  if (!host.includes('.')) return true;

  return false;
}

export function validatePersonalServerUrl(rawUrl: string): URL {
  if (typeof rawUrl !== 'string') {
    throw new Error('Server URL is required.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) {
    throw new Error('Server URL is invalid or too long.');
  }
  if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) {
    throw new Error('Server URL contains invalid characters.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Server URL is malformed.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Personal music server URL must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Server URL must not embed credentials.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('Server URL must not include query parameters or fragments.');
  }
  if (isBlockedIpOrHostname(parsed.hostname)) {
    throw new Error('Server URL host is not permitted.');
  }

  return parsed;
}

export function validateSupabaseSignedStoragePath(storagePath: string, userId: string): boolean {
  if (!storagePath || !userId) return false;
  if (storagePath.startsWith('/') || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  if (/[\u0000-\u001f\u007f]/.test(storagePath)) {
    return false;
  }
  return storagePath.startsWith(`${userId}/`) && storagePath.length > userId.length + 1;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new Error('Invalid base64url token segment');
  }
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(secret: string, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const material = new TextEncoder().encode(`velora-personal-music-enc-v1:${secret}`);
  const digest = await crypto.subtle.digest('SHA-256', material);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [usage]);
}

async function deriveHmacKey(secret: string): Promise<CryptoKey> {
  const material = new TextEncoder().encode(`velora-personal-playback-hmac-v1:${secret}`);
  const digest = await crypto.subtle.digest('SHA-256', material);
  return crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function encryptPersonalCredentials(
  credentials: PersonalServerCredentials,
  secret: string,
  aad: string
): Promise<string> {
  if (!secret || secret.trim().length < 16) {
    throw new Error('Server credential encryption key is missing or too short.');
  }
  const key = await deriveAesKey(secret, 'encrypt');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(credentials));
  const additionalData = new TextEncoder().encode(aad);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData },
    key,
    plaintext
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
}

export async function decryptPersonalCredentials(
  ciphertext: string,
  secret: string,
  aad: string
): Promise<PersonalServerCredentials> {
  if (!secret || secret.trim().length < 16) {
    throw new Error('Server credential encryption key is missing or too short.');
  }
  const parts = ciphertext.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('Unsupported credential ciphertext format.');
  }
  const iv = fromBase64Url(parts[1]);
  const data = fromBase64Url(parts[2]);
  if (iv.length !== 12) {
    throw new Error('Invalid credential IV length.');
  }
  const key = await deriveAesKey(secret, 'decrypt');
  const additionalData = new TextEncoder().encode(aad);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv), additionalData },
    key,
    new Uint8Array(data)
  );
  const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as Partial<PersonalServerCredentials>;
  if (!parsed.serverUrl || !parsed.username || !parsed.password) {
    throw new Error('Decrypted personal server credentials are incomplete.');
  }
  return {
    serverUrl: parsed.serverUrl,
    username: parsed.username,
    password: parsed.password,
  };
}

export async function signPlaybackToken(
  claims: Omit<PlaybackTokenClaims, 'iat' | 'exp' | 'jti'>,
  secret: string,
  ttlSec = 300,
  nowMs = Date.now()
): Promise<{ token: string; expiresAtMs: number }> {
  if (!secret || secret.trim().length < 16) {
    throw new Error('Server playback token secret is missing or too short.');
  }
  const boundedTtl = Math.max(30, Math.min(600, Math.floor(ttlSec)));
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + boundedTtl;
  const fullClaims: PlaybackTokenClaims = {
    ...claims,
    iat,
    exp,
    jti: crypto.randomUUID(),
  };
  const encodedPayload = toBase64Url(new TextEncoder().encode(JSON.stringify(fullClaims)));
  const payloadSegment = `v1.${encodedPayload}`;
  const key = await deriveHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadSegment));
  return {
    token: `${payloadSegment}.${toBase64Url(new Uint8Array(sig))}`,
    expiresAtMs: exp * 1000,
  };
}

export async function verifyPlaybackToken(
  token: string,
  secret: string,
  nowMs = Date.now()
): Promise<{ valid: true; claims: PlaybackTokenClaims } | { valid: false; reason: 'invalid' | 'expired' }> {
  if (!secret || secret.trim().length < 16 || typeof token !== 'string') {
    return { valid: false, reason: 'invalid' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return { valid: false, reason: 'invalid' };
  }
  try {
    const payloadSegment = `${parts[0]}.${parts[1]}`;
    const sigBytes = fromBase64Url(parts[2]);
    const key = await deriveHmacKey(secret);
    const verified = await crypto.subtle.verify(
      'HMAC',
      key,
      new Uint8Array(sigBytes),
      new TextEncoder().encode(payloadSegment)
    );
    if (!verified) {
      return { valid: false, reason: 'invalid' };
    }
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1]))) as Partial<PlaybackTokenClaims>;
    if (
      !isValidUuid(claims.sub) ||
      !isValidUuid(claims.cid) ||
      !isValidPersonalProvider(claims.prv) ||
      !validateTrackId(claims.tid) ||
      typeof claims.iat !== 'number' ||
      typeof claims.exp !== 'number' ||
      typeof claims.jti !== 'string'
    ) {
      return { valid: false, reason: 'invalid' };
    }
    if (claims.exp <= Math.floor(nowMs / 1000)) {
      return { valid: false, reason: 'expired' };
    }
    return { valid: true, claims: claims as PlaybackTokenClaims };
  } catch {
    return { valid: false, reason: 'invalid' };
  }
}
