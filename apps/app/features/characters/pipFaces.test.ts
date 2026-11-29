import { describe, expect, it } from 'vitest';
import { PIP_FACES, faceOffsetU, moodToPose } from './pipFaces';

describe('pipFaces', () => {
  it('maps each face to its quarter of the atlas', () => {
    expect(PIP_FACES.map(faceOffsetU)).toEqual([0, 0.25, 0.5, 0.75]);
  });
  it('maps build results to a clip and a face', () => {
    expect(moodToPose('pass')).toEqual({ clip: 'celebrate', face: 'happy' });
    expect(moodToPose('fail').face).toBe('worried');
    expect(moodToPose('idle').clip).toBe('idle');
  });
});
