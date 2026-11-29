> **Update:** the `/play` spike screen and the hard-coded graph are gone. The playable level lives at `/level/w1.ready-shelf` (`app/level/[id].tsx`), driven by `content/` and `packages/sim-engine`. Run the web play-through with `pnpm --filter @stackopolis/app e2e`. The device notes below still apply.

# Phase 0 spike: app shell and 3D

## What works (verified on web, headless Chromium)

- Expo Router app with three screens: `/` (Play and Map buttons), `/play` (3D Rush Hour district), `/map` (transit map).
- `/play`: react-three-fiber scene. Light slab with a grid, bevelled block buildings (Host gate teal, Kitchen blue with orange roof, Ready shelf striped stall, Storeroom pink with dark roof), red read road and blue write road, 50 to 200 instanced bevelled-cube Pips (one draw call), hemisphere plus directional light, soft shadows, orbit and zoom (three `OrbitControls`), FPS counter, +/- Pip count (steps of 25).
- `/map`: react-native-svg metro map. Stations Users, Host gate, Kitchen, Ready shelf, Storeroom. Solid red read line, solid blue write line, dotted red misses line, moving square train markers, plain-word labels with the real term underneath.
- `pnpm build:web` exports a static single-page site to `dist/`. No console errors on any of the three routes.
- The hard-coded graph is in `features/city/graph.ts`. It does not depend on `packages/sim-engine`.

## Versions

| Package | Version |
|---|---|
| Expo SDK | 58 (`expo` 58.1.0) |
| React / React Native | 19.3.0 / 0.88.1 |
| expo-router | 58.0.33 |
| expo-gl | 58.0.4 |
| three / @react-three/fiber | 0.187.0 / 9.8.2 |
| react-native-web / react-native-svg | 0.21.4 / 15.16.1 |
| TypeScript (app) / Vitest | 6.0.3 / 3.2.7 |

pnpm: the default isolated `node_modules` layout was used. Metro and `expo export` worked without `node-linker=hoisted`, so no root `.npmrc` was added. If a native build fails to resolve a module, try adding `node-linker=hoisted`.

`expo install` could not reach the Expo versions API from the sandbox (proxy), so dependencies were added with `pnpm add`. `react-dom` is pinned to 19.3.0 to match `react`. Run `npx expo install --check` on a networked machine to confirm every package matches SDK 58.

## Run it

```
pnpm install                       # at the repo root
pnpm --filter @stackopolis/app web # dev server in the browser
pnpm --filter @stackopolis/app build:web   # static export to apps/app/dist
```

The export uses `web.output: "single"` (one `index.html`), so any static host needs a fallback to `index.html` for `/play` and `/map`.

### On a device

1. `pnpm --filter @stackopolis/app start`, then scan the QR code with Expo Go. The native 3D path (expo-gl) works in Expo Go; if anything is missing there, build a dev client with `npx expo run:ios` or `npx expo run:android`.
2. Open Play. The scene uses `@react-three/fiber/native` (see `features/city/r3f.native.ts` and `CityScene.native.tsx`; Metro picks them for iOS and Android).

## Not verified, needs a real device

The native path has been typechecked and written, but never run. Treat it as untested.

- Does `@react-three/fiber/native` plus expo-gl start on SDK 58 at all (iOS, Android)? Does `RoundedBoxGeometry` import cleanly in Metro on native?
- Native camera control: `OrbitControls` needs DOM events, so native currently auto-orbits slowly. TODO: drive the camera with Gesture Handler pan and pinch.
- Shadows and `InstancedMesh` per-instance colour on expo-gl on a mid-range Android phone.
- Real frame rate, memory and load time on a mid-range Android phone, an iPhone, and Safari and Chrome on a real GPU.
- The FPS counter is measured in the render loop, so it only shows what the scene achieves, not dropped frames from the system.
- The map screen on small screens and with a screen reader.

## Headless numbers (not representative)

Headless Chromium here uses software WebGL (no GPU). It showed about 8 to 10 FPS at 100 Pips and about 5 to 8 FPS at 150 Pips at 1280 by 800. This only proves the scene renders and animates. Do not use it for go/no-go. Page load plus first render was about 4 s on this machine. The play bundle is about 1.1 MB (unminified-ish dev numbers from the export; gzip is much smaller).

Screenshots are in `spike-screenshots/` (`home.png`, `play.png`, `map.png`).

## Phase 0 go/no-go checklist

Run on: mid-range Android phone, iPhone, Safari, Chrome. Record the result in the table.

| Check | Go if | Android | iPhone | Safari | Chrome |
|---|---|---|---|---|---|
| Scene renders on all four | No blank screen, no crash | | | | |
| FPS at 100 Pips | 30 or more steady | | | | |
| FPS at 200 Pips | 30 or more, or fallback tier chosen | | | | |
| Cold load to first frame | Under 5 s on mid-range | | | | |
| Memory after 5 minutes | No growth, under about 400 MB | | | | |
| Touch orbit and pinch zoom | Smooth, no scroll fighting | | | | |
| Shadows on | Keeps 30 FPS, else drop to blob or no shadows | | | | |
| Battery or heat after 10 minutes | Not noticeably hot | | | | |
| Map view | Smooth, readable, usable as the fallback | | | | |

Decide the device tiers:

- Tier A (3D, shadows, 200 Pips): all checks pass.
- Tier B (3D, no shadows, fewer Pips, lower pixel ratio): FPS passes only after trimming.
- Tier C (2D map view only): 3D fails on the device. The map view is the fallback; confirm it is good enough to ship alone.

No-go on 3D for a platform if Tier C covers a large share of the target phones. Then keep 3D on web and strong phones, and make the map view the main mobile experience.
