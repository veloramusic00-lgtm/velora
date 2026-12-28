import type { RegisteredProvider } from '../sources/ProviderRegistry';
import { nexusProviderRegistry } from '../sources/nexusProviderRegistry';
import type { AudioProviderCapabilities, AudioProviderId } from '../sources/types/source.types';

export type AddonPermission =
  | 'network:public-api'
  | 'network:user-server'
  | 'auth:oauth'
  | 'auth:user-credentials'
  | 'storage:local-device'
  | 'storage:cloud-private'
  | 'playback:stream'
  | 'downloads:authorized';

export type AddonKind = 'audio' | 'metadata' | 'personal-server' | 'local';

export interface ProviderAddonManifest {
  id: AudioProviderId;
  name: string;
  version: string;
  kind: AddonKind;
  priority: number;
  officialApi: boolean;
  authRequired: boolean;
  regions: string[] | null;
  permissions: AddonPermission[];
  capabilities: Partial<AudioProviderCapabilities>;
  description: string;
}

export interface AddonHealthResult {
  id: AudioProviderId;
  configured: boolean;
  status: 'ready' | 'unconfigured' | 'error';
  notice: string | null;
  checkedAtMs: number;
}

export interface AddonExecutionOptions {
  requiredPermission: AddonPermission;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_TIMEOUT_MS = 8_000;

function deriveAddonKind(reg: RegisteredProvider): AddonKind {
  const id = reg.provider.id;
  if (id === 'local-device') return 'local';
  if (
    id === 'navidrome' ||
    id === 'subsonic' ||
    id === 'ampache' ||
    id === 'funkwhale' ||
    id === 'mopidy'
  ) {
    return 'personal-server';
  }
  return 'audio';
}

function derivePermissions(reg: RegisteredProvider): AddonPermission[] {
  const id = reg.provider.id;
  const perms = new Set<AddonPermission>();
  if (id === 'local-device') {
    perms.add('storage:local-device');
    perms.add('playback:stream');
    return [...perms];
  }
  if (id === 'supabase-storage') {
    perms.add('storage:cloud-private');
    perms.add('auth:oauth');
    perms.add('playback:stream');
    perms.add('downloads:authorized');
    return [...perms];
  }
  if (
    id === 'navidrome' ||
    id === 'subsonic' ||
    id === 'ampache' ||
    id === 'funkwhale' ||
    id === 'mopidy'
  ) {
    perms.add('network:user-server');
    perms.add('auth:user-credentials');
  } else {
    perms.add('network:public-api');
  }
  if (reg.credentialGated && !perms.has('auth:user-credentials')) {
    perms.add('auth:oauth');
  }
  if (reg.capabilities.fullPlayback || reg.capabilities.previewPlayback) {
    perms.add('playback:stream');
  }
  if (reg.capabilities.authorizedDownloads) {
    perms.add('downloads:authorized');
  }
  return [...perms];
}

export function buildManifestFromRegistration(reg: RegisteredProvider): ProviderAddonManifest {
  return {
    id: reg.provider.id,
    name: reg.provider.displayName,
    version: '1.0.0',
    kind: deriveAddonKind(reg),
    priority: reg.priority,
    officialApi: true,
    authRequired: reg.credentialGated,
    regions: reg.regions,
    permissions: derivePermissions(reg),
    capabilities: { ...reg.capabilities },
    description: reg.provider.getConfigurationNotice?.() ?? `${reg.provider.displayName} source provider.`,
  };
}

export function listRegisteredAddonManifests(): ProviderAddonManifest[] {
  return nexusProviderRegistry.list().map(buildManifestFromRegistration);
}

export function checkAddonHealth(id: AudioProviderId): AddonHealthResult {
  const checkedAtMs = Date.now();
  const provider = nexusProviderRegistry.getProvider(id);
  if (!provider) {
    return {
      id,
      configured: false,
      status: 'error',
      notice: 'Addon is not registered.',
      checkedAtMs,
    };
  }
  try {
    const configured = provider.isConfigured();
    return {
      id,
      configured,
      status: configured ? 'ready' : 'unconfigured',
      notice: configured ? null : provider.getConfigurationNotice?.() ?? 'Credentials or connection required.',
      checkedAtMs,
    };
  } catch (err) {
    return {
      id,
      configured: false,
      status: 'error',
      notice: err instanceof Error ? err.message : 'Addon health check failed.',
      checkedAtMs,
    };
  }
}

/**
 * Restricted execution wrapper for provider addons.
 * Enforces declared permissions, timeout bounds, cancellation, and error isolation.
 * Never executes arbitrary dynamic code.
 */
export async function executeAddonSafely<T>(
  manifest: ProviderAddonManifest,
  operation: (signal: AbortSignal) => Promise<T>,
  options: AddonExecutionOptions
): Promise<{ ok: true; value: T } | { ok: false; reason: string; code: 'PERMISSION_DENIED' | 'TIMEOUT' | 'CANCELLED' | 'ERROR' }> {
  if (!manifest.permissions.includes(options.requiredPermission)) {
    return {
      ok: false,
      code: 'PERMISSION_DENIED',
      reason: `Addon "${manifest.id}" lacks required permission "${options.requiredPermission}".`,
    };
  }
  if (options.signal?.aborted) {
    return {
      ok: false,
      code: 'CANCELLED',
      reason: `Addon "${manifest.id}" execution cancelled.`,
    };
  }

  const controller = new AbortController();
  const timeoutMs = Math.max(250, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onParentAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const value = await Promise.race([
      operation(controller.signal),
      new Promise<never>((_resolve, reject) => {
        controller.signal.addEventListener(
          'abort',
          () => reject(new DOMException(timedOut ? 'Timeout' : 'Cancelled', 'AbortError')),
          { once: true }
        );
      }),
    ]);
    return { ok: true, value };
  } catch (err) {
    if (timedOut) {
      return {
        ok: false,
        code: 'TIMEOUT',
        reason: `Addon "${manifest.id}" timed out after ${timeoutMs}ms.`,
      };
    }
    if (options.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return {
        ok: false,
        code: 'CANCELLED',
        reason: `Addon "${manifest.id}" execution cancelled.`,
      };
    }
    return {
      ok: false,
      code: 'ERROR',
      reason: err instanceof Error ? err.message : `Addon "${manifest.id}" execution failed.`,
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}
