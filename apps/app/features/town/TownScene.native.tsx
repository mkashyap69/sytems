// Native: a fixed three-quarter camera that follows the current level. Tap a building to open it. Orbit and pinch
// are not wired for the Town yet (the Map-style list below covers browsing); not verified on a device.
import { useFrame } from '../city/r3f';
import { useGraphicsState, useTierSettings } from '../city/graphics';
import { Canvas } from '../city/r3f';
import { TownContents, type TownContentsProps } from './TownContents';

function Follow({ focus }: { focus: { x: number; z: number } }) {
  useFrame(({ camera }) => {
    camera.position.set(focus.x - 12, 14, focus.z + 18);
    camera.lookAt(focus.x, 0.5, focus.z);
  });
  return null;
}

export type TownSceneProps = TownContentsProps;

export function TownScene(props: TownSceneProps) {
  const t = useTierSettings();
  const { reducedMotion } = useGraphicsState();
  return (
    <Canvas dpr={t.dpr} camera={{ position: [-12, 14, 18], fov: 40, near: 0.1, far: 300 }} style={{ flex: 1 }}>
      <TownContents {...props} reducedMotion={reducedMotion} />
      <Follow focus={props.town.focus} />
    </Canvas>
  );
}
