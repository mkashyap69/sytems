import { useEffect } from 'react';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PipProps } from './PipRig';

export type { PipProps } from './PipRig';

// TODO(native): load pip.glb with expo-asset (Asset.fromModule(...).downloadAsync(), then
// GLTFLoader.parse on the file bytes) and reuse PipRig. Not done because GLTFLoader decodes the
// embedded face atlas through Blob/ImageBitmap/DOM image APIs that React Native lacks, so it needs
// a texture-loading shim (or loading pip-faces.png separately with a native texture loader).
// Until that is verified on a device, native shows a plain white drone block, no animation.
// TODO(native): show the equipped hat (see hats.ts buildHat and useEffectiveEquipped) on this block; for now only the web Pip wears it.
const GEO = new RoundedBoxGeometry(0.9, 0.8, 0.9, 2, 0.14);

export function Pip({ position = [0, 0, 0], rotationY = 0, scale = 1, onReady }: PipProps) {
  useEffect(() => {
    onReady?.();
    // Fire once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <mesh geometry={GEO} position={[position[0], position[1] + 0.8 * scale, position[2]]} rotation={[0, rotationY, 0]} scale={scale} castShadow>
      <meshStandardMaterial color="#F7F7F2" roughness={0.7} />
    </mesh>
  );
}
