import { nexusProviderRegistry } from '../sources/nexusProviderRegistry';
import type { AudioProvider, AudioProviderId } from '../sources/types/source.types';
import {
  listRegisteredAddonManifests,
  type AddonPermission,
  type ProviderAddonManifest,
} from './addonRegistry';

export type AddonLifecycleState =
  | 'discovered'
  | 'validated'
  | 'registered'
  | 'enabled'
  | 'disabled'
  | 'error';

export interface AddonCompatibilityReport {
  compatible: boolean;
  reasons: string[];
}

export interface ManagedAddonEntry {
  manifest: ProviderAddonManifest;
  state: AddonLifecycleState;
  compatibility: AddonCompatibilityReport;
  lastTransitionAtMs: number;
  errorMessage?: string;
}

const VALID_PERMISSIONS = new Set<AddonPermission>([
  'network:public-api',
  'network:user-server',
  'auth:oauth',
  'auth:user-credentials',
  'storage:local-device',
  'storage:cloud-private',
  'playback:stream',
  'downloads:authorized',
]);

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function validateAddonManifest(manifest: ProviderAddonManifest): AddonCompatibilityReport {
  const reasons: string[] = [];
  if (!manifest.id || typeof manifest.id !== 'string' || !manifest.id.trim()) {
    reasons.push('Addon manifest must define a non-empty id.');
  }
  if (!manifest.name || typeof manifest.name !== 'string' || !manifest.name.trim()) {
    reasons.push('Addon manifest must define a non-empty name.');
  }
  if (!manifest.version || !SEMVER_RE.test(manifest.version)) {
    reasons.push(`Addon version "${manifest.version}" is not valid semver.`);
  }
  if (!manifest.officialApi) {
    reasons.push('Only official API addons are permitted in VELORA.');
  }
  if (!Array.isArray(manifest.permissions)) {
    reasons.push('Addon manifest permissions must be an array.');
  } else {
    for (const perm of manifest.permissions) {
      if (!VALID_PERMISSIONS.has(perm)) {
        reasons.push(`Unknown addon permission "${String(perm)}".`);
      }
    }
  }
  if (manifest.regions !== null && !Array.isArray(manifest.regions)) {
    reasons.push('Addon regions must be null (global) or an array of region codes.');
  }
  return {
    compatible: reasons.length === 0,
    reasons,
  };
}

export class AddonManager {
  private readonly entries = new Map<string, ManagedAddonEntry>();
  private initialized = false;

  public discoverBuiltins(): ManagedAddonEntry[] {
    const manifests = listRegisteredAddonManifests();
    for (const manifest of manifests) {
      if (this.entries.has(manifest.id)) continue;
      const compatibility = validateAddonManifest(manifest);
      this.entries.set(manifest.id, {
        manifest,
        state: compatibility.compatible ? 'enabled' : 'error',
        compatibility,
        lastTransitionAtMs: Date.now(),
        ...(compatibility.compatible ? {} : { errorMessage: compatibility.reasons.join(' ') }),
      });
    }
    this.initialized = true;
    return this.listAddons();
  }

  public registerAddon(
    manifest: ProviderAddonManifest,
    provider?: AudioProvider
  ): ManagedAddonEntry {
    const compatibility = validateAddonManifest(manifest);
    if (!compatibility.compatible) {
      const entry: ManagedAddonEntry = {
        manifest,
        state: 'error',
        compatibility,
        lastTransitionAtMs: Date.now(),
        errorMessage: compatibility.reasons.join(' '),
      };
      this.entries.set(manifest.id, entry);
      return entry;
    }

    if (provider) {
      nexusProviderRegistry.register({
        provider,
        priority: manifest.priority,
        regions: manifest.regions,
        credentialGated: manifest.authRequired,
        capabilities: manifest.capabilities,
      });
    }

    const entry: ManagedAddonEntry = {
      manifest,
      state: 'registered',
      compatibility,
      lastTransitionAtMs: Date.now(),
    };
    this.entries.set(manifest.id, entry);
    return entry;
  }

  public enableAddon(id: AudioProviderId | string): ManagedAddonEntry | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (!entry.compatibility.compatible) {
      return {
        ...entry,
        state: 'error',
        errorMessage: entry.compatibility.reasons.join(' '),
      };
    }
    entry.state = 'enabled';
    entry.lastTransitionAtMs = Date.now();
    entry.errorMessage = undefined;
    return { ...entry };
  }

  public disableAddon(id: AudioProviderId | string): ManagedAddonEntry | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    entry.state = 'disabled';
    entry.lastTransitionAtMs = Date.now();
    return { ...entry };
  }

  public unregisterAddon(id: AudioProviderId | string): boolean {
    return this.entries.delete(id);
  }

  public isAddonEnabled(id: AudioProviderId | string): boolean {
    if (!this.initialized) this.discoverBuiltins();
    const entry = this.entries.get(id);
    // Built-in providers not explicitly registered in manager default to enabled.
    if (!entry) return true;
    return entry.state === 'enabled';
  }

  public getLifecycleState(id: AudioProviderId | string): AddonLifecycleState | null {
    if (!this.initialized) this.discoverBuiltins();
    return this.entries.get(id)?.state ?? null;
  }

  public listAddons(): ManagedAddonEntry[] {
    if (!this.initialized) this.discoverBuiltins();
    return [...this.entries.values()]
      .sort((a, b) => b.manifest.priority - a.manifest.priority)
      .map((e) => ({ ...e }));
  }

  public getEnabledSearchableAddonIds(): AudioProviderId[] {
    return this.listAddons()
      .filter(
        (entry) =>
          entry.state === 'enabled' &&
          (entry.manifest.capabilities.catalogueSearch ||
            entry.manifest.capabilities.metadataSearch)
      )
      .map((entry) => entry.manifest.id);
  }

  public getEnabledPlayableAddonIds(): AudioProviderId[] {
    return this.listAddons()
      .filter(
        (entry) =>
          entry.state === 'enabled' &&
          (entry.manifest.capabilities.fullPlayback ||
            entry.manifest.capabilities.previewPlayback)
      )
      .map((entry) => entry.manifest.id);
  }
}

export const addonManager = new AddonManager();
