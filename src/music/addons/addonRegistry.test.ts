import { describe, expect, it } from 'vitest';
import {
  checkAddonHealth,
  executeAddonSafely,
  listRegisteredAddonManifests,
} from './addonRegistry';

describe('modular provider addon registry', () => {
  it('derives manifests directly from nexusProviderRegistry with declared permissions', () => {
    const manifests = listRegisteredAddonManifests();
    expect(manifests.length).toBeGreaterThan(0);

    const audius = manifests.find((m) => m.id === 'audius');
    expect(audius).toBeDefined();
    expect(audius?.permissions).toContain('network:public-api');
    expect(audius?.officialApi).toBe(true);

    const navidrome = manifests.find((m) => m.id === 'navidrome');
    expect(navidrome).toBeDefined();
    expect(navidrome?.kind).toBe('personal-server');
    expect(navidrome?.permissions).toContain('network:user-server');
    expect(navidrome?.permissions).toContain('auth:user-credentials');

    const local = manifests.find((m) => m.id === 'local-device');
    expect(local?.kind).toBe('local');
    expect(local?.permissions).toContain('storage:local-device');
  });

  it('reports health status cleanly for registered and unknown addons', () => {
    const localHealth = checkAddonHealth('local-device');
    expect(localHealth.id).toBe('local-device');
    expect(['ready', 'unconfigured', 'error']).toContain(localHealth.status);

    const unknown = checkAddonHealth('nonexistent-addon' as never);
    expect(unknown.status).toBe('error');
    expect(unknown.configured).toBe(false);
  });

  it('blocks execution when addon lacks required permission', async () => {
    const audius = listRegisteredAddonManifests().find((m) => m.id === 'audius')!;
    const res = await executeAddonSafely(
      audius,
      async () => 'should-not-run',
      { requiredPermission: 'storage:cloud-private' }
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('PERMISSION_DENIED');
  });

  it('isolates thrown errors and timeouts safely', async () => {
    const audius = listRegisteredAddonManifests().find((m) => m.id === 'audius')!;

    const errRes = await executeAddonSafely(
      audius,
      async () => {
        throw new Error('Upstream failure');
      },
      { requiredPermission: 'network:public-api' }
    );
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.code).toBe('ERROR');
      expect(errRes.reason).toBe('Upstream failure');
    }

    const timeoutRes = await executeAddonSafely(
      audius,
      (signal) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve('late'), 2000);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
      { requiredPermission: 'network:public-api', timeoutMs: 250 }
    );
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) expect(timeoutRes.code).toBe('TIMEOUT');
  });
});
