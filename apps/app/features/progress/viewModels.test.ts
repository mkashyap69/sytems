import { initialState, reduce, type GameEvent, type PlayerState } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { buildCurriculum, type BundleLike } from './curriculum';
import { homeSummary, masteryCounts, masteryRows, pathView } from './viewModels';

const DAY = 86_400_000;
const D0 = Date.UTC(2026, 0, 5, 12);
const bundle: BundleLike = {
  world: { w0: { id: 'w0', title: 'W', order: 0, chapters: [{ id: 'a', title: 'A' }] } },
  level: {
    'w0.one': { id: 'w0.one', world: 'w0', chapter: 'a', title: 'One', order: 1, concepts: ['c1'] },
    'w0.two': { id: 'w0.two', world: 'w0', chapter: 'a', title: 'Two', order: 2, concepts: ['c2'] },
  },
};
const { curriculum } = buildCurriculum(bundle);

let n = 0;
const ev = (e: Record<string, unknown>): GameEvent => ({ id: `e${n++}`, ...e }) as GameEvent;
const apply = (s: PlayerState, ...es: GameEvent[]) => es.reduce(reduce, s);
const done = (day: number, levelId: string, xp = 40) =>
  ev({ type: 'LevelCompleted', at: D0 + day * DAY, levelId, stars: 2, xp, conceptIds: ['c1'] });

describe('homeSummary', () => {
  it('fresh player: goal 40 XP, next is the first level, no streak', () => {
    const h = homeSummary(curriculum, initialState(), D0);
    expect(h).toMatchObject({ streak: 0, repair: null, todayXp: 0, goalXp: 40, goalFraction: 0, level: 1, dueCount: 0, nextLevelId: 'w0.one' });
  });
  it('after a level: streak 1, goal met, next level advances', () => {
    const s = apply(initialState(), done(0, 'w0.one'));
    const h = homeSummary(curriculum, s, D0 + 1000);
    expect(h).toMatchObject({ streak: 1, todayDone: true, goalFraction: 1, xp: 40, nextLevelId: 'w0.two', dueCount: 0 });
  });
  it('next day: streak alive, nudge but no repair; the card is due', () => {
    const s = apply(initialState(), done(0, 'w0.one'));
    const h = homeSummary(curriculum, s, D0 + DAY + 1000);
    expect(h).toMatchObject({ streak: 1, repair: null, notDoneToday: true, dueCount: 1 });
  });
  it('missed a day: shows the old streak with the XP that repairs it, never 0', () => {
    const s = apply(initialState(), done(0, 'w0.one'), ev({ type: 'LevelCompleted', at: D0 + DAY, levelId: 'w0.two', stars: 2, xp: 40 }));
    const h = homeSummary(curriculum, s, D0 + 3 * DAY);
    expect(h.repair).toEqual({ oldStreak: 2, xpNeeded: 80 });
    expect(h.streak).toBe(2);
  });
  it('repair XP drops as the player earns today', () => {
    let s = apply(initialState(), done(0, 'w0.one'));
    s = apply(s, ev({ type: 'ReviewGraded', at: D0 + 2 * DAY, cardId: 'c1', conceptId: 'c1', grade: 3 }));
    expect(homeSummary(curriculum, s, D0 + 2 * DAY + 5).repair).toEqual({ oldStreak: 1, xpNeeded: 78 });
  });
  it('the streak is gone after a longer gap', () => {
    const s = apply(initialState(), done(0, 'w0.one'));
    expect(homeSummary(curriculum, s, D0 + 5 * DAY)).toMatchObject({ streak: 0, repair: null });
  });
});

describe('pathView', () => {
  const titles = { world: (i: string) => `W ${i}`, chapter: (_w: string, i: string) => `C ${i}`, level: (i: string) => `L ${i}` };
  it('reports locked, unlocked and completed with stars', () => {
    let w = pathView(curriculum, initialState(), titles)[0]!;
    expect(w.open).toBe(true);
    expect(w.chapters[0]!.levels.map((l) => l.status)).toEqual(['unlocked', 'locked']);
    w = pathView(curriculum, apply(initialState(), done(0, 'w0.one')), titles)[0]!;
    expect(w.chapters[0]!.levels).toMatchObject([{ status: 'completed', stars: 2 }, { status: 'unlocked', stars: 0 }]);
    expect(w.chapters[0]).toMatchObject({ done: 1, total: 2 });
  });
  it('shows tested-out levels', () => {
    const s = apply(initialState(), ev({ type: 'ChapterTestedOut', at: D0, chapterId: 'a', conceptIds: ['c1'] }));
    expect(pathView(curriculum, s, titles)[0]!.chapters[0]!.levels.map((l) => l.status)).toEqual(['tested-out', 'tested-out']);
  });
});

describe('masteryRows', () => {
  it('lists every concept, taught ones first', () => {
    const s = apply(initialState(), done(0, 'w0.one'));
    const rows = masteryRows(s, [{ id: 'c2', title: 'B two' }, { id: 'c1', title: 'A one' }]);
    expect(rows.map((r) => [r.conceptId, r.state])).toEqual([['c1', 'learning'], ['c2', 'new']]);
    expect(masteryCounts(rows)).toEqual({ new: 1, learning: 1, practiced: 0, mastered: 0, 'interview-ready': 0 });
  });
});

describe('Fast-Track Gates on the Path', () => {
  const titles = { world: (id: string) => id, chapter: (_w: string, id: string) => id, level: (id: string) => id };
  const gates = { chapter: { 'w0/a': 'gate.a' }, world: { w0: 'gate.w0' } };
  const tested = (s: PlayerState) => apply(s, ev({ type: 'ChapterTestedOut', at: D0, chapterId: 'a', conceptIds: ['c1', 'c2'] }));

  it('marks the chapter and the world that have a gate', () => {
    const [w] = pathView(curriculum, initialState(), titles, { gates });
    expect(w!.gateId).toBe('gate.w0');
    expect(w!.testedOut).toBe(false);
    expect(w!.chapters[0]).toMatchObject({ gateId: 'gate.a', testedOut: false, done: 0, total: 2 });
  });
  it('without gates nothing is offered', () => {
    const [w] = pathView(curriculum, initialState(), titles);
    expect(w!.gateId).toBeUndefined();
    expect(w!.chapters[0]!.gateId).toBeUndefined();
  });
  it('a passed gate marks the world tested out and every level in it', () => {
    const [w] = pathView(curriculum, tested(initialState()), titles, { gates });
    expect(w!.testedOut).toBe(true);
    expect(w!.chapters[0]).toMatchObject({ testedOut: true, done: 2, total: 2 });
    expect(w!.chapters[0]!.levels.map((l) => l.status)).toEqual(['tested-out', 'tested-out']);
  });
  it('a capstone level is never skipped by a gate', () => {
    const never = new Set(['w0.two']);
    const [w] = pathView(curriculum, tested(initialState()), titles, { gates, never });
    expect(w!.chapters[0]!.levels.map((l) => l.status)).toEqual(['tested-out', 'unlocked']);
    expect(w!.chapters[0]!.done).toBe(1);
    expect(homeSummary(curriculum, tested(initialState()), D0, never).nextLevelId).toBe('w0.two');
    expect(homeSummary(curriculum, tested(initialState()), D0).nextLevelId).toBeNull();
  });
});
