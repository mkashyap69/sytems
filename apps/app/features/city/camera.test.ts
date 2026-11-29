import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA, IDLE_GESTURE, MAX_DISTANCE, MAX_POLAR, MIN_DISTANCE, MIN_POLAR,
  cameraPosition, isDoubleTap, isTap, orbitBy, stepGesture, zoomBy, type CameraState,
} from './camera';

const pt = (x: number, y = 0) => ({ pageX: x, pageY: y });

describe('camera math', () => {
  it('default camera reproduces the web start position', () => {
    const [x, y, z] = cameraPosition(DEFAULT_CAMERA);
    expect(x).toBeCloseTo(-14, 5);
    expect(y).toBeCloseTo(15, 5);
    expect(z).toBeCloseTo(22, 5);
  });

  it('drag clamps the polar angle so the camera stays above ground', () => {
    const down = orbitBy(DEFAULT_CAMERA, 0, -10000);
    expect(down.polar).toBe(MAX_POLAR);
    expect(cameraPosition(down)[1]).toBeGreaterThan(0.5);
    expect(orbitBy(DEFAULT_CAMERA, 0, 10000).polar).toBe(MIN_POLAR);
  });

  it('drag sideways changes azimuth only', () => {
    const c = orbitBy(DEFAULT_CAMERA, 50, 0);
    expect(c.azimuth).not.toBe(DEFAULT_CAMERA.azimuth);
    expect(c.polar).toBe(DEFAULT_CAMERA.polar);
  });

  it('zoom clamps distance and ignores bad scales', () => {
    expect(zoomBy(DEFAULT_CAMERA, 1000).distance).toBe(MIN_DISTANCE);
    expect(zoomBy(DEFAULT_CAMERA, 0.0001).distance).toBe(MAX_DISTANCE);
    expect(zoomBy(DEFAULT_CAMERA, 0)).toBe(DEFAULT_CAMERA);
    expect(zoomBy(DEFAULT_CAMERA, 2).distance).toBeCloseTo(DEFAULT_CAMERA.distance / 2, 5);
  });

  it('tap and double tap detection', () => {
    expect(isTap(120, 3)).toBe(true);
    expect(isTap(120, 30)).toBe(false);
    expect(isTap(900, 0)).toBe(false);
    expect(isDoubleTap(1000, 1200)).toBe(true);
    expect(isDoubleTap(1000, 1500)).toBe(false);
    expect(isDoubleTap(null, 1500)).toBe(false);
  });
});

describe('stepGesture', () => {
  it('one finger drags and accumulates travel', () => {
    let r = stepGesture(IDLE_GESTURE, DEFAULT_CAMERA, [pt(100, 100)], true);
    expect(r.camera).toBe(DEFAULT_CAMERA);
    r = stepGesture(r.gesture, r.camera, [pt(130, 140)]);
    expect(r.gesture.moved).toBeCloseTo(50, 5);
    expect(r.camera.azimuth).not.toBe(DEFAULT_CAMERA.azimuth);
  });

  it('two fingers apart zoom in', () => {
    let r = stepGesture(IDLE_GESTURE, DEFAULT_CAMERA, [pt(100), pt(200)], true);
    r = stepGesture(r.gesture, r.camera, [pt(50), pt(250)]);
    expect(r.camera.distance).toBeLessThan(DEFAULT_CAMERA.distance);
    expect(r.openMap).toBe(false);
  });

  it('pinching in beyond the farthest zoom opens the map', () => {
    const far: CameraState = { ...DEFAULT_CAMERA, distance: MAX_DISTANCE };
    let r = stepGesture(IDLE_GESTURE, far, [pt(0), pt(300)], true);
    let opened = false;
    for (const w of [270, 240, 200, 160, 120, 100]) {
      r = stepGesture(r.gesture, r.camera, [pt(0), pt(w)]);
      opened = opened || r.openMap;
    }
    expect(r.camera.distance).toBe(MAX_DISTANCE);
    expect(opened).toBe(true);
  });

  it('pinching in that is not at the limit does not open the map', () => {
    let r = stepGesture(IDLE_GESTURE, DEFAULT_CAMERA, [pt(0), pt(300)], true);
    r = stepGesture(r.gesture, r.camera, [pt(0), pt(100)]);
    expect(r.openMap).toBe(false);
  });

  it('going from two fingers back to one does not jump the camera', () => {
    let r = stepGesture(IDLE_GESTURE, DEFAULT_CAMERA, [pt(0), pt(100)], true);
    r = stepGesture(r.gesture, r.camera, [pt(500, 500)]);
    expect(r.camera).toBe(DEFAULT_CAMERA);
  });
});
