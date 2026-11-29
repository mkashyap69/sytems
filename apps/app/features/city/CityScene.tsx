import { useEffect, useRef } from 'react';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three';
import { SceneContents, type SceneContentsProps } from './SceneContents';
import { useNeedsBenchmark, useGraphicsState, useTierSettings } from './graphics';
import { Canvas, useFrame, useThree } from './r3f';
import { TierBench } from './TierBench';

function Orbit({ damping }: { damping: boolean }) {
  const camera = useThree((s) => s.camera);
  const dom = useThree((s) => s.gl.domElement);
  const controls = useThreeControls(camera, dom, damping);
  useFrame(() => controls.current?.update());
  return null;
}

function useThreeControls(camera: THREE.Camera, dom: HTMLElement, damping: boolean) {
  const ref = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const c = new OrbitControls(camera, dom);
    c.enableDamping = damping;
    c.target.set(-1, 0.5, 0);
    c.minDistance = 8;
    c.maxDistance = 60;
    c.maxPolarAngle = Math.PI / 2.1;
    ref.current = c;
    return () => {
      c.dispose();
      ref.current = null;
    };
  }, [camera, dom, damping]);
  return ref;
}

export type CitySceneProps = Omit<SceneContentsProps, 'shadows' | 'maxPips' | 'stress'> & {
  /** Native only: the user pinched past the farthest zoom. */
  onOpenMap?: () => void;
};

/** Web: react-three-fiber on WebGL with mouse and touch orbit controls. */
export function CityScene({ onOpenMap: _unused, ...props }: CitySceneProps) {
  const t = useTierSettings();
  const { reducedMotion } = useGraphicsState();
  const bench = useNeedsBenchmark();
  return (
    <Canvas
      key={String(t.shadows)}
      shadows={t.shadows}
      dpr={t.dpr}
      camera={{ position: [-14, 15, 22], fov: 40, near: 0.1, far: 200 }}
      style={{ width: '100%', height: '100%' }}
    >
      <SceneContents {...props} shadows={t.shadows} maxPips={t.maxPips} stress={bench} />
      <Orbit damping={!reducedMotion} />
      {bench && <TierBench />}
    </Canvas>
  );
}
