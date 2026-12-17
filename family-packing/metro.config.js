// Learn more https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The bundled place file (W6-08): assets/places/places.db, opened with expo-sqlite.
config.resolver.assetExts.push('db');

module.exports = config;
