import type { ExpoConfig } from 'expo/config';

import expoPackage from 'expo/package.json';

import tokens from './design/tokens.json';

const PROJECT_ID = 'd9327ad3-f3b5-45fe-9615-1d64c6647675';
// Expo Go loads an EAS Update only when the update's runtime version names
// the SDK Expo Go runs. Derived from the installed expo package, so an SDK
// upgrade moves it too.
const EXPO_GO_RUNTIME = `exposdk:${expoPackage.version.split('.')[0]}.0.0`;
// Store identifier for both platforms (decision 41). It can never change after
// the first store upload, and Sign in with Apple and Google sign-in register it.
const STORE_ID = 'com.kitmunk.app';

// Phones first (founder's call, Nov 21): tablets and web wait for decisions 9 and 12.
const config: ExpoConfig = {
  name: 'Kitmunk',
  slug: 'kitmunk',
  owner: 'kitfactory',
  version: '1.0.0',
  orientation: 'portrait',
  // Phones only (decision 9); web is Later (decision 12). Keeps `expo export`
  // and `eas update` from bundling web, where expo-sqlite needs a wasm asset.
  platforms: ['ios', 'android'],
  // Icons and splash are rendered from Logo A by scripts/make-app-icons.mjs (W3-06).
  icon: './assets/images/icon.png',
  scheme: 'kitmunk',
  userInterfaceStyle: 'light',
  backgroundColor: tokens.color.mist,
  ios: {
    bundleIdentifier: STORE_ID,
    supportsTablet: false,
  },
  android: {
    package: STORE_ID,
    adaptiveIcon: {
      backgroundColor: tokens.color.flare,
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  runtimeVersion: EXPO_GO_RUNTIME,
  updates: {
    url: `https://u.expo.dev/${PROJECT_ID}`,
  },
  plugins: [
    'expo-router',
    'expo-font',
    [
      'expo-splash-screen',
      {
        backgroundColor: tokens.color.mist,
        image: './assets/images/splash-icon.png',
        // The rounded flare tile, as on light grounds (design/system/assets/Logos/README.md).
        imageWidth: 96,
      },
    ],
  ],
  extra: {
    eas: {
      // The kitmunk project in the kitfactory Expo organization. Not a secret.
      projectId: PROJECT_ID,
    },
  },
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
