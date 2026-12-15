import { audiusAudioProvider } from './providers/AudiusAudioProvider';
import { bandcampProvider } from './providers/BandcampProvider';
import { internetArchiveAudioProvider } from './providers/InternetArchiveAudioProvider';
import { jamendoAudioProvider } from './providers/JamendoAudioProvider';
import { localAudioProvider } from './providers/LocalAudioProvider';
import { qobuzProvider } from './providers/QobuzProvider';
import { soundCloudProvider } from './providers/SoundCloudProvider';
import { supabaseAudioProvider } from './providers/SupabaseAudioProvider';
import { navidromeProvider, subsonicProvider } from './providers/PersonalMusicProviders';
import { ampacheProvider, funkwhaleProvider, mopidyProvider } from './providers/OpenServerProviders';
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
nexusProviderRegistry.register({
  provider: navidromeProvider,
  priority: 52,
  regions: null,
  credentialGated: true,
  capabilities: navidromeProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: subsonicProvider,
  priority: 51,
  regions: null,
  credentialGated: true,
  capabilities: subsonicProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: funkwhaleProvider,
  priority: 50,
  regions: null,
  credentialGated: true,
  capabilities: funkwhaleProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: ampacheProvider,
  priority: 49,
  regions: null,
  credentialGated: true,
  capabilities: ampacheProvider.capabilities ?? {},
});
nexusProviderRegistry.register({
  provider: mopidyProvider,
  priority: 48,
  regions: null,
  credentialGated: true,
  capabilities: mopidyProvider.capabilities ?? {},
});
