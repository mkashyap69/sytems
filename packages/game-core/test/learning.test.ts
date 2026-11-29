import { describe, expect, it } from 'vitest';
import {
  chapterProgress, conceptMastery, dueCards, levelStatuses, morningRounds, nextLevel, replay, isWorldOpen,
  type Curriculum, type GameEvent,
} from '../src';
import { DAY, T0, level, onboard, review, uid } from './helpers';

const enroll = (id: string, at = T0) => level(at, 50, 'lv-' + id, { conceptIds: [id] });

describe('cards and due', () => {
  it('a taught concept is due one day later; review reschedules by FSRS', () => {
    const s = replay([enroll('k1')]);
    expect(dueCards(s, T0 + DAY - 1)).toHaveLength(0);
    expect(dueCards(s, T0 + DAY)).toHaveLength(1);
    const r = replay([enroll('k1'), review(T0 + DAY, 3, 'k1', 'k1')]);
    expect(r.cards['k1']?.due).toBe(T0 + DAY + 4 * DAY);
    expect(dueCards(r, T0 + 4 * DAY)).toHaveLength(0);
    expect(dueCards(r, T0 + 5 * DAY)).toHaveLength(1);
  });
  it('lapse is counted and shortens the next interval', () => {
    const evs = [enroll('k1'), review(T0 + DAY, 3, 'k1', 'k1'), review(T0 + 5 * DAY, 3, 'k1', 'k1')];
    const good = replay(evs).cards['k1']!;
    const bad = replay([...evs.slice(0, 2), review(T0 + 5 * DAY, 1, 'k1', 'k1')]).cards['k1']!;
    expect(bad.lapses).toBe(1);
    expect(bad.due).toBeLessThan(good.due);
    expect(good.reps).toBe(2);
  });
  it('morning rounds: oldest overdue first, one per concept first, capped', () => {
    const evs: GameEvent[] = [];
    for (let i = 0; i < 5; i++) evs.push(enroll('k' + i, T0 + i * 1000));
    // extra card for k0 which is the most overdue overall
    evs.push(review(T0 + 100, 3, 'k0b', 'k0'));
    const s = replay(evs);
    const now = T0 + 30 * DAY;
    const picked = morningRounds(s, now, { count: 4 });
    expect(picked).toHaveLength(4);
    expect(new Set(picked.map((c) => c.conceptId)).size).toBe(4);
    for (let i = 1; i < picked.length; i++) expect(picked[i - 1]!.due).toBeLessThanOrEqual(picked[i]!.due);
    const all = morningRounds(s, now, { count: 20 });
    expect(all).toHaveLength(6);
    expect(all[5]!.cardId).toBe('k0b'); // duplicate-concept card goes last
    expect(morningRounds(s, T0, {})).toHaveLength(0);
  });
  it('interleaves across worlds when asked', () => {
    const evs = ['a1', 'a2', 'a3', 'b1'].map((id, i) => enroll(id, T0 + i * 1000));
    const s = replay(evs);
    const picked = morningRounds(s, T0 + 9 * DAY, { worldOf: (c) => c[0], count: 3 });
    expect(picked.map((c) => c.conceptId)).toEqual(['a1', 'b1', 'a2']);
  });
});

describe('mastery', () => {
  const k = 'k1';
  it('new -> learning -> practiced -> mastered -> interview-ready', () => {
    expect(conceptMastery(replay([]), k)).toBe('new');
    let evs: GameEvent[] = [enroll(k)];
    expect(conceptMastery(replay(evs), k)).toBe('learning');
    evs.push(review(T0 + DAY, 3, k, k));
    expect(conceptMastery(replay(evs), k)).toBe('learning'); // 1 success
    evs.push(review(T0 + 5 * DAY, 3, k, k));
    expect(conceptMastery(replay(evs), k)).toBe('practiced');
    evs.push(review(T0 + 20 * DAY, 3, k, k), review(T0 + 70 * DAY, 3, k, k));
    expect(conceptMastery(replay(evs), k)).toBe('practiced'); // stable but not applied
    evs.push({ id: uid(), at: T0 + 71 * DAY, type: 'ConceptApplied', conceptId: k, context: 'build', correct: true });
    expect(conceptMastery(replay(evs), k)).toBe('mastered');
    evs.push({ id: uid(), at: T0 + 72 * DAY, type: 'InterviewScored', conceptIds: [k], score: 0.79 });
    expect(conceptMastery(replay(evs), k)).toBe('mastered');
    evs.push({ id: uid(), at: T0 + 73 * DAY, type: 'InterviewScored', conceptIds: [k], score: 0.8 });
    expect(conceptMastery(replay(evs), k)).toBe('interview-ready');
  });
  it('same-day extra reviews and failures do not count as spaced successes', () => {
    const evs = [enroll(k), review(T0 + DAY, 3, k, k), review(T0 + DAY + 1000, 3, k, k), review(T0 + 2 * DAY, 1, k, k)];
    expect(conceptMastery(replay(evs), k)).toBe('learning');
  });
  it('tested out chapter enters at practiced and stays in the deck', () => {
    const s = replay([{ id: uid(), at: T0, type: 'ChapterTestedOut', chapterId: 'c1', conceptIds: [k] }]);
    expect(conceptMastery(s, k)).toBe('practiced');
    expect(dueCards(s, T0 + DAY)).toHaveLength(1);
  });
  it('a BeatAnswered marks the concept learning and tracks accuracy', () => {
    const s = replay([
      { id: uid(), at: T0, type: 'BeatAnswered', conceptId: k, correct: true },
      { id: uid(), at: T0 + 1, type: 'BeatAnswered', conceptId: k, correct: false },
    ]);
    expect(conceptMastery(s, k)).toBe('learning');
    expect(s.concepts[k]).toMatchObject({ answers: 2, correct: 1 });
  });
});

const curr: Curriculum = [
  { id: 'w0', chapters: [{ id: 'c0', levels: [{ id: 'l0' }, { id: 'l1' }] }, { id: 'c1', levels: [{ id: 'l2' }] }] },
  { id: 'w1', chapters: [{ id: 'c2', levels: [{ id: 'l3' }, { id: 'l4' }] }] },
  { id: 'w2', chapters: [{ id: 'c3', levels: [{ id: 'l5' }] }] },
];
const done = (id: string, at: number) => level(at, 50, id);

describe('unlock order', () => {
  it('fresh player: only the first level is open', () => {
    const st = levelStatuses(curr, replay([]));
    expect(st).toEqual({ l0: 'unlocked', l1: 'locked', l2: 'locked', l3: 'locked', l4: 'locked', l5: 'locked' });
    expect(nextLevel(curr, replay([]))).toBe('l0');
  });
  it('unlocks level by level, across chapters, then the next world', () => {
    let evs = [done('l0', 1)];
    expect(levelStatuses(curr, replay(evs))['l1']).toBe('unlocked');
    expect(levelStatuses(curr, replay(evs))['l2']).toBe('locked');
    evs = [...evs, done('l1', 2)];
    expect(levelStatuses(curr, replay(evs))['l2']).toBe('unlocked');
    expect(levelStatuses(curr, replay(evs))['l3']).toBe('locked');
    expect(isWorldOpen(curr, replay(evs), 'w1')).toBe(false);
    evs = [...evs, done('l2', 3)];
    const st = levelStatuses(curr, replay(evs));
    expect(st['l3']).toBe('unlocked');
    expect(st['l4']).toBe('locked');
    expect(isWorldOpen(curr, replay(evs), 'w1')).toBe(true);
    expect(nextLevel(curr, replay(evs))).toBe('l3');
    expect(chapterProgress(curr, replay(evs), 'c0')).toEqual({ done: 2, total: 2 });
  });
  it('completing out of order cannot skip a world', () => {
    const st = levelStatuses(curr, replay([done('l4', 1)]));
    expect(st['l3']).toBe('locked');
    expect(st['l5']).toBe('locked');
  });
  it('tested-out chapter counts as done for unlocking', () => {
    const s = replay([{ id: uid(), at: 1, type: 'ChapterTestedOut', chapterId: 'c0', conceptIds: [] }]);
    const st = levelStatuses(curr, s);
    expect(st['l0']).toBe('tested-out');
    expect(st['l2']).toBe('unlocked');
  });
  it('boss/capstone levels can be forced to require real completion', () => {
    const s = replay([{ id: uid(), at: 1, type: 'ChapterTestedOut', chapterId: 'c0', conceptIds: [] }]);
    const st = levelStatuses(curr, s, new Set(['l1']));
    expect(st['l1']).toBe('unlocked');
    expect(st['l2']).toBe('locked');
  });
  it('placement opens the recommended world and chapter', () => {
    const s = replay([{ id: uid(), at: 1, type: 'PlacementCompleted', worldId: 'w1', chapterId: 'c2' }]);
    const st = levelStatuses(curr, s);
    expect(st['l3']).toBe('unlocked');
    expect(st['l4']).toBe('locked');
    expect(st['l0']).toBe('unlocked');
    expect(st['l5']).toBe('locked');
  });
  it('everything done returns null next level', () => {
    const s = replay(['l0', 'l1', 'l2', 'l3', 'l4', 'l5'].map((id, i) => done(id, i + 1)));
    expect(nextLevel(curr, s)).toBeNull();
  });
});
