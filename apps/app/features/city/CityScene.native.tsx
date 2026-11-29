import { useFrame } from './r3f';
import { SceneContents } from './SceneContents';
import { Canvas } from './r3f';
import { useRef } from 'react';

export interface CitySceneProps {
  droneCount: number;
  onFps: (fps: number) => void;
}

// TODO(device spike): three's OrbitControls needs DOM pointer events, which do not exist on
// native. Replace this slow auto-orbit with a Gesture Handler pan/pinch driving the camera.
function AutoOrbit() {
  const t = useRef(0);
  useFrame(({ camera }, dt) => {
    t.current += dt * 0.15;
    const r = 26;
    camera.position.set(Math.sin(t.current) * r - 1, 15, Math.cos(t.current) * r);
    camera.lookAt(-1, 0.5, 0);
  });
  return null;
}

/** Native: react-three-fiber on expo-gl. Not verified on a device yet. See SPIKE.md. */
export function CityScene({ droneCount, onFps }: CitySceneProps) {
  return (
    <Canvas
      shadows
      camera={{ position: [-14, 15, 22], fov: 40, near: 0.1, far: 200 }}
      style={{ flex: 1 }}
    >
      <SceneContents droneCount={droneCount} onFps={onFps} />
      <AutoOrbit />
    </Canvas>
  );
}
