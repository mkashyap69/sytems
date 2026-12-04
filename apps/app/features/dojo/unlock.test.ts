import { describe, expect, it } from 'vitest';
import { initialState, replay, type Curriculum, type GameEvent } from '@stackopolis/game-core/core';
import { dojoLock, expeditionAccess, expeditionRows, incidentScore, regularDrills, worldProgress } from './unlock';

const curriculum: Curriculum = [
  { id: 'w0', chapters: [{ id: 'a', levels: [{ id: 'w0.a1' }, { id: 'w0.a2' }] }] },
  { id: 'w3', chapters: [{ id: 'k', levels: [{ id: 'w3.k1' }, { id: 'w3.k2' }] }, { id: 'cap', levels: [{ id: 'w3.cap' }] }] },
];
const done = (...ids: string[]) => replay(ids.map((levelId, i): GameEvent => ({ id: `e${i}`, at: 1000 + i, type: 'LevelCompleted', levelId, stars: 2, xp: 10 })), initialState());
const noEvents = initialState();

describe('worldProgress', () => {
  it('counts finished levels', () => {
    expect(worldProgress(curriculum, done('w3.k1'), 'w3')).toEqual({ done: 1, total: 3, complete: false });
  });
  it('complete once every level is done', () => {
    expect(worldProgress(curriculum, done('w3.k1', 'w3.k2', 'w3.cap'), 'w3')?.complete).toBe(true);
  });
  it('a passed Fast-Track Gate (every chapter tested out) completes it, capstone unplayed', () => {
    const s = replay([
      { id: 'a', at: 1, type: 'ChapterTestedOut', chapterId: 'k', conceptIds: [] },
      { id: 'b', at: 2, type: 'ChapterTestedOut', chapterId: 'cap', conceptIds: [] },
    ] as GameEvent[], initialState());
    expect(worldProgress(curriculum, s, 'w3')?.complete).toBe(true);
  });
  it('one tested-out chapter is not enough', () => {
    const s = replay([{ id: 'a', at: 1, type: 'ChapterTestedOut', chapterId: 'k', conceptIds: [] }] as GameEvent[], initialState());
    expect(worldProgress(curriculum, s, 'w3')?.complete).toBe(false);
  });
  it('unknown world is null', () => expect(worldProgress(curriculum, noEvents, 'w9')).toBeNull());
});

describe('dojoLock', () => {
  it('locked with progress until W3 is complete', () => {
    expect(dojoLock(curriculum, done('w3.k1'))).toEqual({ open: false, done: 1, total: 3, worldId: 'w3' });
    expect(dojoLock(curriculum, done('w3.k1', 'w3.k2', 'w3.cap')).open).toBe(true);
  });
  it('open when W3 exists but has no levels yet', () => expect(dojoLock([curriculum[0]!, { id: 'w3', chapters: [] }], noEvents).open).toBe(true));
  it('open when the content has no W3', () => expect(dojoLock([curriculum[0]!], noEvents).open).toBe(true));
});

describe('expeditions', () => {
  const drills = [
    { id: 'dojo.b', system: 'B', expedition: { number: 2, title: 'Chat', requires: ['w3', 'w4'] } },
    { id: 'dojo.plain', system: 'Plain' },
    { id: 'dojo.a', system: 'A', expedition: { number: 1, title: 'Feed', requires: ['w3'] } },
  ];
  it('lists expeditions by number with lock state; worlds that do not exist stay locked', () => {
    const rows = expeditionRows(drills, curriculum, done('w3.k1', 'w3.k2', 'w3.cap'));
    expect(rows.map((r) => [r.id, r.unlocked, r.missing])).toEqual([['dojo.a', true, []], ['dojo.b', false, ['w4']]]);
    expect(expeditionRows(drills, curriculum, noEvents).every((r) => !r.unlocked)).toBe(true);
  });
  it('regular drills exclude expeditions', () => expect(regularDrills(drills).map((d) => d.id)).toEqual(['dojo.plain']));
  it('access follows the expeditions feature', () => {
    const feat = (expeditions: boolean) => ({ ok: true as const, data: { features: { expeditions } } });
    expect(expeditionAccess(null)).toBe('checking');
    expect(expeditionAccess(feat(true))).toBe('allowed');
    expect(expeditionAccess(feat(false))).toBe('upsell');
    expect(expeditionAccess({ ok: false, reason: 'guest' })).toBe('sign-in');
    expect(expeditionAccess({ ok: false, reason: 'offline' })).toBe('offline');
  });
  it('scores incidents', () => {
    const inc = (id: string) => ({ id, event: 'e', question: 'q', explanation: 'x', options: [{ text: 'a', correct: true }, { text: 'b', correct: false }] });
    expect(incidentScore([inc('i1'), inc('i2')], { i1: 0, i2: 1 })).toEqual({ right: 1, total: 2 });
  });
});
