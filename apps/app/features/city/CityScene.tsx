import { useEffect, useRef } from 'react';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three';
import { SceneContents } from './SceneContents';
import { Canvas, useFrame, useThree } from './r3f';

function Orbit() {
  const camera = useThree((s) => s.camera);
  const dom = useThree((s) => s.gl.domElement);
  const controls = useThreeControls(camera, dom);
  useFrame(() => controls.current?.update());
  return null;
}

function useThreeControls(camera: THREE.Camera, dom: HTMLElement) {
  const ref = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const c = new OrbitControls(camera, dom);
    c.enableDamping = true;
    c.target.set(-1, 0.5, 0);
    c.minDistance = 8;
    c.maxDistance = 60;
    c.maxPolarAngle = Math.PI / 2.1;
    ref.current = c;
    return () => {
      c.dispose();
      ref.current = null;
    };
  }, [camera, dom]);
  return ref;
}

export interface CitySceneProps {
  droneCount: number;
  onFps: (fps: number) => void;
}

/** Web: react-three-fiber on WebGL with mouse and touch orbit controls. */
export function CityScene({ droneCount, onFps }: CitySceneProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [-14, 15, 22], fov: 40, near: 0.1, far: 200 }}
      style={{ width: '100%', height: '100%' }}
    >
      <SceneContents droneCount={droneCount} onFps={onFps} />
      <Orbit />
    </Canvas>
  );
}
