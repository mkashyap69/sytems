import { describe, expect, it } from 'vitest';
import { initLevel, levelReducer, levelStars, type BeatLike } from './reducer';
import { conceptForScored, gradeSequence, gradeSort, isScored, shuffledOrder, starsForRetries } from './scoring';

describe('starsForRetries', () => {
  it('3 when every scored beat was right first try', () => {
    expect(starsForRetries([0, 0, 0])).toBe(3);
    expect(starsForRetries([])).toBe(3);
  });
  it('2 for exactly one retry', () => {
    expect(starsForRetries([0, 1, 0])).toBe(2);
  });
  it('1 for more than one retry, on one beat or across beats', () => {
    expect(starsForRetries([2])).toBe(1);
    expect(starsForRetries([1, 1])).toBe(1);
  });
});

describe('grading', () => {
  it('sort: marks each item', () => {
    const items = [{ bucket: 'a' }, { bucket: 'b' }, { bucket: 'a' }];
    expect(gradeSort(items, ['a', 'a', 'a'])).toEqual({ right: [true, false, true], allRight: false });
    expect(gradeSort(items, ['a', 'b', 'a']).allRight).toBe(true);
    expect(gradeSort(items, ['a', 'b', undefined]).allRight).toBe(false);
  });
  it('sequence: position must equal the step index', () => {
    expect(gradeSequence([0, 1, 2]).allRight).toBe(true);
    expect(gradeSequence([1, 0, 2])).toEqual({ right: [false, false, true], allRight: false });
    expect(gradeSequence([]).allRight).toBe(false);
  });
  it('shuffle is a permutation and never the answer order', () => {
    for (const n of [2, 3, 4, 7]) {
      const s = shuffledOrder(n);
      expect([...s].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(s).not.toEqual(Array.from({ length: n }, (_, i) => i));
    }
  });
  it('attributes scored beats to concepts, wrapping', () => {
    expect(conceptForScored(['a', 'b'], 0)).toBe('a');
    expect(conceptForScored(['a', 'b'], 3)).toBe('b');
  });
  it('knows scored types', () => {
    expect(isScored('quiz') && isScored('sortIt') && isScored('sequenceIt')).toBe(true);
    expect(isScored('story') || isScored('build') || isScored('gremlinAttack')).toBe(false);
  });
});

describe('levelStars through the reducer', () => {
  const beats: BeatLike[] = [{ type: 'story' }, { type: 'quiz' }, { type: 'sortIt' }, { type: 'pocketIt' }];
  it('counts wrong answers per scored beat', () => {
    let s = initLevel(beats);
    expect(s.scoredBeats).toEqual([1, 2]);
    expect(levelStars(s)).toBe(3);
    s = levelReducer(s, { type: 'advance' });
    s = levelReducer(s, { type: 'answered', correct: false });
    s = levelReducer(s, { type: 'answered', correct: true });
    expect(levelStars(s)).toBe(2);
    s = levelReducer(s, { type: 'advance' });
    s = levelReducer(s, { type: 'answered', correct: false });
    expect(levelStars(s)).toBe(1);
  });
  it('uses the build stars when the level has a build beat (at least 1)', () => {
    let s = initLevel([{ type: 'build' }, { type: 'quiz' }]);
    s = levelReducer(s, { type: 'answered', correct: false });
    expect(levelStars(s)).toBe(1);
    s = levelReducer(s, { type: 'buildResult', passed: true, stars: 3 });
    expect(levelStars(s)).toBe(3);
  });
});

describe('Phase 2 mission types in the star rule', () => {
  const beats: BeatLike[] = [{ type: 'story' }, { type: 'followPip' }, { type: 'speedRound' }, { type: 'configPuzzle' }, { type: 'pocketIt' }];
  it('counts the new types as scored beats', () => {
    expect(initLevel(beats).scoredBeats).toEqual([1, 2, 3]);
    expect(initLevel(beats).multiItem).toEqual([1, 2, 3]);
  });
  it('several slips inside one beat cost at most one retry', () => {
    let s = initLevel(beats);
    s = { ...s, beatIndex: 1 };
    for (let i = 0; i < 4; i++) s = levelReducer(s, { type: 'answered', correct: false });
    expect(s.wrong[1]).toBe(4);
    expect(levelStars(s)).toBe(2);
  });
  it('slips in two beats are two retries', () => {
    let s = initLevel(beats);
    s = levelReducer({ ...s, beatIndex: 1 }, { type: 'answered', correct: false });
    s = levelReducer({ ...s, beatIndex: 3 }, { type: 'answered', correct: false });
    expect(levelStars(s)).toBe(1);
  });
  it('a clean run is three stars', () => {
    expect(levelStars(initLevel(beats))).toBe(3);
  });
});
