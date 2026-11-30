// Web: react-three-fiber on WebGL with mouse and touch orbit controls, starting on the current level.
import { useEffect } from 'react';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useGraphicsState, useTierSettings } from '../city/graphics';
import { Canvas, useFrame, useThree } from '../city/r3f';
import { TownContents, type TownContentsProps } from './TownContents';
import { useRef } from 'react';

function Orbit({ focus, damping }: { focus: { x: number; z: number }; damping: boolean }) {
  const camera = useThree((s) => s.camera);
  const dom = useThree((s) => s.gl.domElement);
  const ref = useRef<OrbitControls | null>(null);
  useEffect(() => {
    camera.position.set(focus.x - 12, 14, focus.z + 18);
    const c = new OrbitControls(camera, dom);
    c.enableDamping = damping;
    c.target.set(focus.x, 0.5, focus.z);
    c.minDistance = 6;
    c.maxDistance = 90;
    c.maxPolarAngle = Math.PI / 2.1;
    c.update();
    ref.current = c;
    return () => {
      c.dispose();
      ref.current = null;
    };
    // Only reposition when the town moves to a new focus (a level was completed), not on every render.
  }, [camera, dom, damping, focus.x, focus.z]);
  useFrame(() => ref.current?.update());
  return null;
}

export type TownSceneProps = TownContentsProps;

export function TownScene(props: TownSceneProps) {
  const t = useTierSettings();
  const { reducedMotion } = useGraphicsState();
  return (
    <Canvas dpr={t.dpr} camera={{ position: [-12, 14, 18], fov: 40, near: 0.1, far: 300 }} style={{ width: '100%', height: '100%' }}>
      <TownContents {...props} reducedMotion={reducedMotion} />
      <Orbit focus={props.town.focus} damping={!reducedMotion} />
    </Canvas>
  );
}
