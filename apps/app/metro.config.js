const { getDefaultConfig } = require('expo/metro-config');

// Expo auto-detects the pnpm workspace (watch folders and node_modules paths).
// The workspace packages export TypeScript source, which Metro transpiles like app code.
const config = getDefaultConfig(__dirname);
// Character models (see tools/asset-pipeline) are binary glTF.
if (!config.resolver.assetExts.includes('glb')) config.resolver.assetExts.push('glb');

// Web-only trims of modules that load on every first visit but that this app never runs. Each is replaced with an
// empty module, so the package's own re-export becomes an inert object. Measured with `pnpm bundle:report`.
//  - posthog-react-native requires react-native-svg (survey UI) inside a try/catch. We use no surveys, but the
//    require makes Metro treat svg as shared with the Map view chunk and hoist it into the initial common chunk.
//  - react-native-web's index re-exports every component, and Metro does not tree-shake. The list components
//    (FlatList, SectionList, VirtualizedList) and the legacy controls (CheckBox, Switch, ProgressBar, TouchableOpacity,
//    TouchableHighlight) are about 14 KB gzipped together, and nothing here uses them (screens use Pressable).
const upstreamResolve = config.resolver.resolveRequest;
const UNUSED_RNW_LISTS = /react-native-web[\\/]dist[\\/]exports[\\/](FlatList|SectionList|VirtualizedList|CheckBox|Switch|ProgressBar|TouchableHighlight|TouchableOpacity|Touchable|PanResponder)[\\/]index\.js$/;
// expo-router parts for features this app does not use on web (the sitemap dev page, toast, header search bar, native
// tabs, stack toolbar menus, the bottom tab bar views, the Tabs layout (the app draws its own tab bar), and radix Slot used only by expo-router/ui). Animated, Image,
// link previews and the rest of stack-utils ARE used by the Stack navigator and must stay. Static imports pull them in, and Metro does not tree-shake.
const UNUSED_ROUTER_PARTS = /expo-router[\\/]build[\\/]((views[\\/](Sitemap|Toast))|react-navigation[\\/]elements[\\/]Header[\\/]HeaderSearchBar|native-tabs[\\/].*|layouts[\\/]stack-utils[\\/]toolbar[\\/].*|react-navigation[\\/]bottom-tabs[\\/]views[\\/].*|layouts[\\/](Tabs|TabsClient)|react-navigation[\\/]routers[\\/]TabRouter|react-navigation[\\/]elements[\\/]Badge|standard-navigation[\\/]useVisibleTabsWithRedirect)\.js$/;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolved = (upstreamResolve ?? context.resolveRequest)(context, moduleName, platform);
  if (platform !== 'web') return resolved;
  if (moduleName === '@radix-ui/react-slot' && /[\\/]expo-router[\\/]/.test(context.originModulePath)) return { type: 'empty' };
  if (moduleName === 'react-native-svg' && /[\\/]posthog-react-native[\\/]/.test(context.originModulePath)) return { type: 'empty' };
  if (resolved.type === 'sourceFile' && (UNUSED_RNW_LISTS.test(resolved.filePath) || UNUSED_ROUTER_PARTS.test(resolved.filePath))) return { type: 'empty' };
  return resolved;
};

module.exports = config;
