// Capacitor configuration for packaging IKtunes as an Android APK.
// To build locally with Android Studio:
//   npm install @capacitor/core @capacitor/cli @capacitor/android --legacy-peer-deps
//   npm run build
//   npx cap add android
//   npx cap sync android
//   npx cap open android
// Or push this repo to GitHub and run the "Build Android APK" workflow in Actions.

const LIVE_URL = process.env.CAPACITOR_SERVER_URL?.trim();

const config = {
  appId: 'com.iktunes.app',
  appName: 'IKtunes',
  webDir: 'dist',
  server: {
    ...(LIVE_URL ? { url: LIVE_URL } : {}),
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#07050c',
  },
};

export default config;
