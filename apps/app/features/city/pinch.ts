// Pure: two-finger pinch detection from raw touch lists (works with RN and DOM touch events).
export interface TouchPoint {
  pageX: number;
  pageY: number;
}

export function touchDistance(touches: ArrayLike<TouchPoint>): number | null {
  if (touches.length < 2) return null;
  const a = touches[0]!;
  const b = touches[1]!;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

/** Fingers moved apart by at least this ratio. */
export const PINCH_OUT_RATIO = 1.35;

export function isPinchOut(startDistance: number | null, now: number | null, ratio = PINCH_OUT_RATIO): boolean {
  return startDistance !== null && startDistance > 10 && now !== null && now / startDistance >= ratio;
}

/** Fingers moved together by at least this ratio (the inverse of PINCH_OUT_RATIO). */
export function isPinchIn(startDistance: number | null, now: number | null, ratio = PINCH_OUT_RATIO): boolean {
  return startDistance !== null && startDistance > 10 && now !== null && now > 0 && startDistance / now >= ratio;
}
