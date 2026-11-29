// Pure: orbit camera state and touch gesture stepping for the native City view.
// No React, no three.js. The scene reads `cameraPosition` each frame.
import { isPinchIn, touchDistance, type TouchPoint } from './pinch';

export interface CameraState {
  /** Angle around the vertical axis, radians. */
  azimuth: number;
  /** Angle from straight up, radians. 0 is top-down, PI/2 is the horizon. */
  polar: number;
  distance: number;
}

export const CAMERA_TARGET: readonly [number, number, number] = [-1, 0.5, 0];
export const MIN_DISTANCE = 8;
export const MAX_DISTANCE = 60;
export const MIN_POLAR = 0.2;
/** Keeps the camera above the ground (same limit as the web OrbitControls). */
export const MAX_POLAR = Math.PI / 2.1;
export const DRAG_RADIANS_PER_PX = 0.008;
/** Finger travel above this counts as a drag, not a tap. */
export const TAP_SLOP_PX = 8;
export const DOUBLE_TAP_MS = 300;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Matches the web start position [-14, 15, 22] looking at CAMERA_TARGET. */
export const DEFAULT_CAMERA: CameraState = (() => {
  const dx = -14 - CAMERA_TARGET[0];
  const dy = 15 - CAMERA_TARGET[1];
  const dz = 22 - CAMERA_TARGET[2];
  const distance = Math.hypot(dx, dy, dz);
  return { azimuth: Math.atan2(dx, dz), polar: Math.acos(dy / distance), distance };
})();

export function clampCamera(c: CameraState): CameraState {
  return {
    azimuth: c.azimuth,
    polar: clamp(c.polar, MIN_POLAR, MAX_POLAR),
    distance: clamp(c.distance, MIN_DISTANCE, MAX_DISTANCE),
  };
}

/** One-finger drag by (dx, dy) pixels. Dragging right swings the scene with the finger. */
export function orbitBy(c: CameraState, dx: number, dy: number): CameraState {
  return clampCamera({ ...c, azimuth: c.azimuth - dx * DRAG_RADIANS_PER_PX, polar: c.polar - dy * DRAG_RADIANS_PER_PX });
}

/** `scale` is newFingerDistance / oldFingerDistance. Fingers apart (scale > 1) moves closer. */
export function zoomBy(c: CameraState, scale: number): CameraState {
  if (!(scale > 0) || !Number.isFinite(scale)) return c;
  return clampCamera({ ...c, distance: c.distance / scale });
}

export function atMaxDistance(c: CameraState): boolean {
  return c.distance >= MAX_DISTANCE - 1e-6;
}

export function cameraPosition(c: CameraState, target: readonly [number, number, number] = CAMERA_TARGET): [number, number, number] {
  const s = Math.sin(c.polar);
  return [target[0] + c.distance * s * Math.sin(c.azimuth), target[1] + c.distance * Math.cos(c.polar), target[2] + c.distance * s * Math.cos(c.azimuth)];
}

export function isTap(durationMs: number, movedPx: number): boolean {
  return durationMs < 400 && movedPx <= TAP_SLOP_PX;
}

export function isDoubleTap(prevTapAt: number | null, now: number, windowMs = DOUBLE_TAP_MS): boolean {
  return prevTapAt !== null && now - prevTapAt <= windowMs;
}

export interface Gesture {
  mode: 'none' | 'drag' | 'pinch';
  x: number;
  y: number;
  dist: number;
  /** Total finger travel since the first finger went down. */
  moved: number;
  /** Finger distance when the pinch reached the far zoom limit, else null. */
  edgeStart: number | null;
}

export const IDLE_GESTURE: Gesture = { mode: 'none', x: 0, y: 0, dist: 0, moved: 0, edgeStart: null };

export interface StepResult {
  gesture: Gesture;
  camera: CameraState;
  /** The user kept pinching in after the farthest zoom: open the Map. */
  openMap: boolean;
}

/** Call on touch start (fresh = true) and on every touch move with the current touch list. */
export function stepGesture(g: Gesture, cam: CameraState, touches: ArrayLike<TouchPoint>, fresh = false): StepResult {
  const base = fresh ? IDLE_GESTURE : g;
  if (touches.length >= 2) {
    const d = touchDistance(touches) ?? 0;
    if (base.mode !== 'pinch') {
      return { gesture: { ...base, mode: 'pinch', dist: d, edgeStart: null }, camera: cam, openMap: false };
    }
    const next = base.dist > 0 && d > 0 ? zoomBy(cam, d / base.dist) : cam;
    let edgeStart = base.edgeStart;
    const pinchingIn = d < base.dist;
    if (atMaxDistance(cam) && pinchingIn) edgeStart = edgeStart ?? base.dist;
    else if (!pinchingIn) edgeStart = null;
    const openMap = edgeStart !== null && isPinchIn(edgeStart, d);
    return {
      gesture: { ...base, mode: 'pinch', dist: d, moved: base.moved + Math.abs(d - base.dist), edgeStart: openMap ? null : edgeStart },
      camera: next,
      openMap,
    };
  }
  if (touches.length === 1) {
    const t = touches[0]!;
    if (base.mode !== 'drag') {
      return { gesture: { ...base, mode: 'drag', x: t.pageX, y: t.pageY, edgeStart: null }, camera: cam, openMap: false };
    }
    const dx = t.pageX - base.x;
    const dy = t.pageY - base.y;
    return {
      gesture: { ...base, x: t.pageX, y: t.pageY, moved: base.moved + Math.hypot(dx, dy) },
      camera: orbitBy(cam, dx, dy),
      openMap: false,
    };
  }
  return { gesture: { ...base, mode: 'none', edgeStart: null }, camera: cam, openMap: false };
}
