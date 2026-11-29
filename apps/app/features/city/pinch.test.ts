import { describe, expect, it } from 'vitest';
import { isPinchOut, touchDistance } from './pinch';

describe('pinch', () => {
  it('measures the distance between two fingers, none for one', () => {
    expect(touchDistance([{ pageX: 0, pageY: 0 }])).toBeNull();
    expect(touchDistance([{ pageX: 0, pageY: 0 }, { pageX: 3, pageY: 4 }])).toBe(5);
  });
  it('detects fingers moving apart, not together', () => {
    expect(isPinchOut(100, 150)).toBe(true);
    expect(isPinchOut(100, 120)).toBe(false);
    expect(isPinchOut(100, 60)).toBe(false);
    expect(isPinchOut(null, 200)).toBe(false);
  });
});
