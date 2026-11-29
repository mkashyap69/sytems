const { getDefaultConfig } = require('expo/metro-config');

// Expo auto-detects the pnpm workspace (watch folders and node_modules paths).
// The workspace packages export TypeScript source, which Metro transpiles like app code.
const config = getDefaultConfig(__dirname);
// Character models (see tools/asset-pipeline) are binary glTF.
if (!config.resolver.assetExts.includes('glb')) config.resolver.assetExts.push('glb');
module.exports = config;
