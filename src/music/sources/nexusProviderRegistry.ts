import { audiusAudioProvider } from './providers/AudiusAudioProvider';
import { bandcampProvider } from './providers/BandcampProvider';
import { internetArchiveAudioProvider } from './providers/InternetArchiveAudioProvider';
import { jamendoAudioProvider } from './providers/JamendoAudioProvider';
import { localAudioProvider } from './providers/LocalAudioProvider';
import { qobuzProvider } from './providers/QobuzProvider';
import { soundCloudProvider } from './providers/SoundCloudProvider';
import { supabaseAudioProvider } from './providers/SupabaseAudioProvider';
import { ProviderRegistry } from './ProviderRegistry';

export const nexusProviderRegistry = new ProviderRegistry();

nexusProviderRegistry.register({
  provider: localAudioProvider,
  priority: 100,
  regions: null,
  credentialGated: false,
  capabilities: localAudioProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: supabaseAudioProvider,
  priority: 95,
  regions: null,
  credentialGated: true,
  capabilities: supabaseAudioProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: internetArchiveAudioProvider,
  priority: 80,
  regions: null,
  credentialGated: false,
  capabilities: internetArchiveAudioProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: audiusAudioProvider,
  priority: 75,
  regions: null,
  credentialGated: false,
  capabilities: audiusAudioProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: jamendoAudioProvider,
  priority: 70,
  regions: null,
  credentialGated: true,
  capabilities: jamendoAudioProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: bandcampProvider,
  priority: 65,
  regions: null,
  credentialGated: true,
  capabilities: bandcampProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: qobuzProvider,
  priority: 60,
  regions: null,
  credentialGated: true,
  capabilities: qobuzProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: soundCloudProvider,
  priority: 55,
  regions: null,
  credentialGated: true,
  capabilities: soundCloudProvider.capabilities ?? {},
});
