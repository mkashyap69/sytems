import { describe, expect, it } from 'vitest';
import content from '../../generated/content.json';
import { buildCurriculum, type BundleLike } from '../progress/curriculum';
import { parsePrefs } from './prefs';
import { buildPlacementQuestions, recommendStart, type PlacementQuestion } from './placement';

const q = (worldId: string, chapterId: string, answerIndex = 0): PlacementQuestion => ({
  levelId: `${worldId}.${chapterId}`, worldId, chapterId, conceptId: 'c', context: '', prompt: 'p', choices: ['a', 'b', 'c'], answerIndex,
});
const qs = [q('w0', 'a'), q('w0', 'b'), q('w0', 'c'), q('w1', 'd'), q('w1', 'e')];

describe('recommendStart', () => {
  it('starts at the chapter of the first miss', () => {
    expect(recommendStart(qs, [0, 0, 1, 0, 0])).toEqual({ worldId: 'w0', chapterId: 'c', score: 4, total: 5 });
  });
  it('a first-question miss, a skip or a "not sure" starts at the beginning', () => {
    expect(recommendStart(qs, [1, 0, 0, 0, 0])).toMatchObject({ chapterId: 'a', score: 4 });
    expect(recommendStart(qs, [null, null, null, null, null])).toMatchObject({ chapterId: 'a', score: 0 });
    expect(recommendStart(qs, [0, null, 0, 0, 0])).toMatchObject({ chapterId: 'b' });
  });
  it('all right starts at the last question chapter', () => {
    expect(recommendStart(qs, [0, 0, 0, 0, 0])).toEqual({ worldId: 'w1', chapterId: 'e', score: 5, total: 5 });
  });
  it('has nothing to say without questions', () => {
    expect(recommendStart([], [])).toBeNull();
  });
});

describe('buildPlacementQuestions on the real content', () => {
  const bundle = content as unknown as BundleLike;
  const { curriculum } = buildCurriculum(bundle);
  const questions = buildPlacementQuestions(curriculum, (content as unknown as { level: Record<string, never> }).level);
  it('asks five questions, early to late, across more than one world', () => {
    expect(questions).toHaveLength(5);
    const flat = curriculum.flatMap((w) => w.chapters.flatMap((c) => c.levels.map((l) => l.id)));
    const at = questions.map((x) => flat.indexOf(x.levelId));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(new Set(at).size).toBe(5);
    expect(new Set(questions.map((x) => x.worldId)).size).toBeGreaterThan(1);
  });
  it('every question has a valid answer index and is deterministic', () => {
    for (const x of questions) {
      expect(x.answerIndex).toBeGreaterThanOrEqual(0);
      expect(x.answerIndex).toBeLessThan(x.choices.length);
    }
    expect(buildPlacementQuestions(curriculum, (content as unknown as { level: Record<string, never> }).level)).toEqual(questions);
  });
  it('the right answer is not always first', () => {
    expect(new Set(questions.map((x) => x.answerIndex)).size).toBeGreaterThan(1);
  });
});

describe('parsePrefs', () => {
  it('keeps valid values and drops the rest', () => {
    expect(parsePrefs('{"why":"work","reminderTime":"19:00"}')).toEqual({ why: 'work', reminderTime: '19:00' });
    expect(parsePrefs('{"why":"x","reminderTime":"25:00"}')).toEqual({ why: null, reminderTime: null });
    expect(parsePrefs('nope')).toEqual({ why: null, reminderTime: null });
    expect(parsePrefs(null)).toEqual({ why: null, reminderTime: null });
  });
});
