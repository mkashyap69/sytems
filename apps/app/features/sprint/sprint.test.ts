import { describe, expect, it } from 'vitest';
import { initialState, reduce, type GameEvent } from '@stackopolis/game-core/core';
import { planSprint } from '@stackopolis/dojo/sprint';
import { NO_SPRINT, parseSprintPrefs } from './store';
import { accessFrom, activityFromEvents, sprintInputFor, type SprintContent } from './view';

const content: SprintContent = {
  conceptIds: ['a', 'b', 'c'],
  drills: [
    { id: 'dojo.shop', system: 'Shop', concepts: ['a', 'b'] },
    { id: 'dojo.feed', system: 'Feed', concepts: ['c'] },
  ],
  gates: [{ id: 'g1', levelIds: ['l1'] }],
  conceptsOfLevel: (l) => (l === 'l1' ? ['a', 'b'] : []),
  levelsOfConcept: { a: ['l1'], b: ['l1'], c: ['l2'] },
  gatesOfChapter: (c) => (c === 'ch1' ? ['g1'] : []),
};
const at = Date.UTC(2026, 11, 1, 12);
const ev = (e: object): GameEvent => ({ id: crypto.randomUUID(), at, ...e }) as GameEvent;

describe('sprintInputFor', () => {
  it('builds the scheduler input from the player and the content', () => {
    const state = initialState();
    const input = sprintInputFor({ today: '2026-12-01', targetDate: '2026-12-14', length: 14, state, events: [], content, aiAvailable: true });
    expect(input.mastery).toEqual({ a: 'new', b: 'new', c: 'new' });
    expect(input.systems.map((s) => [s.id, s.readiness])).toEqual([['dojo.shop', null], ['dojo.feed', null]]);
    expect(input.gates).toEqual([{ id: 'g1', concepts: ['a', 'b'] }]);
    expect(input.levelOfConcept).toEqual({ a: 'l1', b: 'l1', c: 'l2' });
    const plan = planSprint(input);
    expect(plan.days).toHaveLength(14);
    expect(plan.weakConcepts).toEqual(['a', 'b', 'c']);
  });

  it('gives tried systems a readiness', () => {
    const events = [ev({ type: 'InterviewScored', conceptIds: ['drill:dojo.shop'], score: 0.6 })];
    const state = events.reduce(reduce, initialState());
    const input = sprintInputFor({ today: '2026-12-01', targetDate: '2026-12-14', length: 14, state, events, content, aiAvailable: false });
    expect(input.systems.find((s) => s.id === 'dojo.shop')?.readiness).not.toBeNull();
    expect(input.systems.find((s) => s.id === 'dojo.feed')?.readiness).toBeNull();
  });
});

describe('activityFromEvents', () => {
  it('reads the log: rounds, concepts, drills, mock interviews and gates, by local day', () => {
    const events = [
      ev({ type: 'ReviewGraded', cardId: 'x', conceptId: 'a', grade: 3 }),
      ev({ type: 'LevelCompleted', levelId: 'l1', stars: 3, xp: 10 }),
      ev({ type: 'BeatAnswered', conceptId: 'c', correct: true }),
      ev({ type: 'InterviewScored', conceptIds: ['drill:dojo.shop'], score: 0.5 }),
      ev({ type: 'InterviewScored', conceptIds: ['ai:feed'], score: 0.5 }),
      ev({ type: 'InterviewScored', conceptIds: ['boss:l9'], score: 0.5 }),
      ev({ type: 'ChapterTestedOut', chapterId: 'ch1', conceptIds: [] }),
    ];
    const a = activityFromEvents(events, 0, content);
    const day = '2026-12-01';
    expect(a).toEqual(
      expect.arrayContaining([
        { day, kind: 'rounds' },
        { day, kind: 'concept', ref: 'a' },
        { day, kind: 'concept', ref: 'b' },
        { day, kind: 'concept', ref: 'c' },
        { day, kind: 'drill', ref: 'dojo.shop' },
        { day, kind: 'ai', ref: 'dojo.feed' },
        { day, kind: 'gate', ref: 'g1' },
      ]),
    );
    expect(a.some((x) => x.kind === 'drill' && x.ref === 'l9')).toBe(false);
  });
  it('uses the player timezone for the day', () => {
    const e = ev({ type: 'ReviewGraded', cardId: 'x', conceptId: 'a', grade: 3 });
    expect(activityFromEvents([e], 14 * 60, content)[0]!.day).toBe('2026-12-02');
  });
});

describe('accessFrom', () => {
  it('maps the plan check to what the screen shows', () => {
    const feat = (sprint_mode: boolean) => ({ ok: true as const, data: { plan: sprint_mode ? 'pro' : 'free', features: { sprint_mode } } });
    expect(accessFrom(null)).toBe('checking');
    expect(accessFrom(feat(true))).toBe('allowed');
    expect(accessFrom(feat(false))).toBe('upsell');
    expect(accessFrom({ ok: false, reason: 'guest' })).toBe('sign-in');
    expect(accessFrom({ ok: false, reason: 'unauthorized' })).toBe('sign-in');
    expect(accessFrom({ ok: false, reason: 'rejected', error: 'pro_required' })).toBe('upsell');
    expect(accessFrom({ ok: false, reason: 'offline' })).toBe('offline');
    expect(accessFrom({ ok: false, reason: 'server-error' })).toBe('offline');
  });
});

describe('parseSprintPrefs', () => {
  it('survives junk', () => {
    expect(parseSprintPrefs(null)).toEqual(NO_SPRINT);
    expect(parseSprintPrefs('{oops')).toEqual(NO_SPRINT);
    expect(parseSprintPrefs(JSON.stringify({ targetDate: 'tomorrow', length: 14 }))).toEqual(NO_SPRINT);
  });
  it('keeps a valid plan and drops bad snapshots', () => {
    const p = parseSprintPrefs(JSON.stringify({ targetDate: '2026-12-14', length: 7, startedOn: '2026-12-08', history: [{ date: '2026-12-08', readiness: 0.3 }, { date: 'x', readiness: 1 }, { date: '2026-12-09', readiness: 'a' }] }));
    expect(p).toEqual({ targetDate: '2026-12-14', length: 7, startedOn: '2026-12-08', history: [{ date: '2026-12-08', readiness: 0.3 }] });
  });
});
