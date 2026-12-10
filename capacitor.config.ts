interface RahimCapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  server: {
    androidScheme: 'https' | 'http';
    cleartext: boolean;
  };
  android: {
    allowMixedContent: boolean;
    captureInput: boolean;
    webContentsDebuggingEnabled: boolean;
  };
}

const config: RahimCapacitorConfig = {
  appId: 'ci.rahimmoney.app',
  appName: 'RAHIM MONEY',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
