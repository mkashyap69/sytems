# @stackopolis/asset-pipeline

Builds character assets as binary glTF (`.glb`) for the app. Phase 0 proves the path with Pip, built
procedurally with three.js in Node. A Blender export that follows the contract below is a drop-in
replacement.

```
pnpm --filter @stackopolis/asset-pipeline build:pip   # writes apps/app/assets/characters/pip.glb and pip-faces.png
pnpm --filter @stackopolis/asset-pipeline test        # parses the .glb and checks bones, clips, size
```

The generated files are committed. Budget: `pip.glb` under 200 KB (currently about 105 KB, with the
face atlas embedded).

## Source layout

- `src/model.ts`: the bone hierarchy, block meshes and the 3 clips.
- `src/faces.ts`: the face atlas, drawn from vector shapes into a raw RGBA buffer and written with pngjs.
- `src/build-pip.ts`: exports with GLTFExporter, then embeds the atlas PNG into the GLB (the exporter
  needs a browser canvas for textures, so this step attaches the image by hand).

## Contract for a Blender export

The app (`apps/app/features/characters/PipRig.tsx`) depends only on these names.

**Bones (nodes)**, one hierarchy: `root` > `body` > `rotorL`, `rotorR`, `parcel`.
Meshes are parented to bones (rigid, no skinning needed). Skinning is fine too as long as these bone
names exist. Rotor blades live under `rotorL` / `rotorR` and spin about Y; the parcel pivots at its
top under `parcel`. Pip faces +Z, Y up, about 1 unit wide, hovering with `body` at y = 0.8.

**Clips (animation names)**, exactly: `idle`, `fly`, `celebrate`. In Blender, name each Action or NLA
strip that way and export with "Animation > Always sample / Group by NLA track" so clips stay separate.
Give every clip keys on the same set of properties (`body` translation and rotation, `rotorL`,
`rotorR`, `parcel` rotation) so crossfades never leave a stray pose.

| Clip | Motion | Loop |
|------|--------|------|
| idle | gentle hover bob, slow rotors | 2 s |
| fly | tilt forward, fast rotors | 1 s |
| celebrate | hop and full spin, fast rotors | 1.2 s |

**Face material and atlas**: the face screen is a plane mesh (named `face`) with a material named
`pip-face`. Its base color and emissive textures are the face atlas. The plane's UVs cover the whole
0..1 square, which the app shows one cell at a time by setting `texture.repeat.x = 0.25` and
`texture.offset.x = index * 0.25`.

Atlas layout (`pip-faces.png`, 512 x 128, four 128 x 128 cells in one row, left to right):

| Cell | Face |
|------|------|
| 0 | happy |
| 1 | worried |
| 2 | focused |
| 3 | sleepy |

Use nearest filtering and clamp wrapping (the exporter here writes them). Keep the atlas embedded in
the `.glb` so one file loads everything; `pip-faces.png` is the editable source.

**Replacing the procedural Pip**: export from Blender (glTF Binary, +Y up) to
`apps/app/assets/characters/pip.glb`, then run `pnpm --filter @stackopolis/asset-pipeline test` to check
the names. Do not run `build:pip` afterwards, it would overwrite the export.

## Known gaps

- Native (iOS, Android) does not load the model yet: see the TODO in `features/characters/Pip.native.tsx`.
- No LODs, compression (Draco, meshopt) or KTX2 textures yet. Not needed at this size.
