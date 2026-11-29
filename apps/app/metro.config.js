const { getDefaultConfig } = require('expo/metro-config');

// Expo auto-detects the pnpm workspace (watch folders and node_modules paths).
// The workspace packages export TypeScript source, which Metro transpiles like app code.
module.exports = getDefaultConfig(__dirname);
