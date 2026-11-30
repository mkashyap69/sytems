import { useCallback, useRef } from 'react';
import { View } from 'react-native';
import {
  CAMERA_TARGET, DEFAULT_CAMERA, IDLE_GESTURE, cameraPosition, isDoubleTap, isTap, stepGesture, TAP_SLOP_PX,
  type CameraState, type Gesture,
} from './camera';
import { useNeedsBenchmark, useTierSettings } from './graphics';
import { Canvas, useFrame } from './r3f';
import { SceneContents, type SceneContentsProps } from './SceneContents';
import { TierBench } from './TierBench';

export type CitySceneProps = Omit<SceneContentsProps, 'shadows' | 'maxPips' | 'stress'> & {
  /** The user pinched past the farthest zoom: switch to the Map. */
  onOpenMap?: () => void;
};

/** Applies the camera state (owned by the touch handlers) to the three.js camera each frame. */
function CameraRig({ camRef }: { camRef: { current: CameraState } }) {
  useFrame(({ camera }) => {
    const [x, y, z] = cameraPosition(camRef.current);
    camera.position.set(x, y, z);
    camera.lookAt(CAMERA_TARGET[0], CAMERA_TARGET[1], CAMERA_TARGET[2]);
  });
  return null;
}

/**
 * Native: react-three-fiber on expo-gl. One finger orbits, two fingers pinch to zoom, double tap resets.
 * Pinching in past the farthest zoom calls onOpenMap. Touches are read from the wrapper View's raw
 * touch events (they bubble from the GL view), so R3F pointer events still work for the free lots and buildings.
 * Not verified on a device yet. See SPIKE.md.
 */
export function CityScene({ onOpenMap, onLot, onNode, ...props }: CitySceneProps) {
  const t = useTierSettings();
  const bench = useNeedsBenchmark();
  const camRef = useRef<CameraState>(DEFAULT_CAMERA);
  const gesture = useRef<Gesture>(IDLE_GESTURE);
  const start = useRef({ at: 0, x: 0, y: 0 });
  const lastTapAt = useRef<number | null>(null);
  const mapOpened = useRef(false);

  // A drag that ends over the lot must not place. The flag is reset on the next touch start.
  const guardedLot = useCallback(
    (kind: string) => {
      if (gesture.current.moved > TAP_SLOP_PX) return;
      onLot?.(kind);
    },
    [onLot],
  );
  const guardedNode = useCallback(
    (id: string) => {
      if (gesture.current.moved > TAP_SLOP_PX) return;
      onNode?.(id);
    },
    [onNode],
  );

  return (
    <View
      style={{ flex: 1 }}
      onTouchStart={(e) => {
        const touches = e.nativeEvent.touches;
        const fresh = touches.length === 1;
        if (fresh) {
          const p = touches[0]!;
          start.current = { at: Date.now(), x: p.pageX, y: p.pageY };
          mapOpened.current = false;
        }
        const r = stepGesture(gesture.current, camRef.current, touches, fresh);
        gesture.current = r.gesture;
        camRef.current = r.camera;
      }}
      onTouchMove={(e) => {
        if (mapOpened.current) return;
        const r = stepGesture(gesture.current, camRef.current, e.nativeEvent.touches);
        gesture.current = r.gesture;
        camRef.current = r.camera;
        if (r.openMap && onOpenMap) {
          mapOpened.current = true;
          onOpenMap();
        }
      }}
      onTouchEnd={(e) => {
        const left = e.nativeEvent.touches.length;
        if (left === 0) {
          const now = Date.now();
          if (isTap(now - start.current.at, gesture.current.moved)) {
            if (isDoubleTap(lastTapAt.current, now)) {
              camRef.current = DEFAULT_CAMERA;
              lastTapAt.current = null;
            } else {
              lastTapAt.current = now;
            }
          } else {
            lastTapAt.current = null;
          }
          // Keep `moved` until the next touch start so a click that fires after this still sees it.
          gesture.current = { ...gesture.current, mode: 'none', edgeStart: null };
        } else {
          // Going from two fingers to one: restart the drag from the remaining finger.
          const r = stepGesture({ ...gesture.current, mode: 'none' }, camRef.current, e.nativeEvent.touches);
          gesture.current = r.gesture;
        }
      }}
    >
      <Canvas
        key={String(t.shadows)}
        shadows={t.shadows}
        dpr={t.dpr[1]}
        camera={{ position: [-14, 15, 22], fov: 40, near: 0.1, far: 200 }}
        style={{ flex: 1 }}
      >
        <SceneContents {...props} onLot={guardedLot} onNode={guardedNode} shadows={t.shadows} maxPips={t.maxPips} stress={bench} />
        <CameraRig camRef={camRef} />
        {bench && <TierBench />}
      </Canvas>
    </View>
  );
}
