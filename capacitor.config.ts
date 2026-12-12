import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'music.velora.android',
  appName: 'VELORA',
  webDir: 'dist',
  android: {
    backgroundColor: '#121212',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
