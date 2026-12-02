import { describe, expect, it } from 'vitest';
import { initialState, replay, type GameEvent } from '@stackopolis/game-core/core';
import { bestScore, parseMarker, readinessInput, readinessView, systemOf } from './readiness';
import { markerOf } from './markers';

const drills = [
  { id: 'dojo.url-shortener', system: 'URL shortener', concepts: ['c1', 'c2'], level: 'w3.shortener-boss' },
  { id: 'dojo.chat', system: 'Chat', concepts: ['c3'] },
];
const scored = (n: number, score: number, ...conceptIds: string[]): GameEvent => ({ id: `s${n}`, at: 1000 + n, type: 'InterviewScored', conceptIds, score });
const learned = (id: string): GameEvent[] => [
  { id: `l-${id}`, at: 10, type: 'LevelCompleted', levelId: `lvl-${id}`, stars: 3, xp: 50, conceptIds: [id] },
];

describe('markers', () => {
  it('round trips and ignores real concepts', () => {
    expect(parseMarker(['c1', markerOf('ai', 'url-shortener')])).toEqual({ kind: 'ai', ref: 'url-shortener' });
    expect(parseMarker(['drill:dojo.chat'])).toEqual({ kind: 'drill', ref: 'dojo.chat' });
    expect(parseMarker(['c1', 'c2'])).toBeNull();
  });
  it('points a marker at its system', () => {
    expect(systemOf({ kind: 'drill', ref: 'dojo.chat' }, drills)).toBe('dojo.chat');
    expect(systemOf({ kind: 'ai', ref: 'url-shortener' }, drills)).toBe('dojo.url-shortener');
    expect(systemOf({ kind: 'boss', ref: 'w3.shortener-boss' }, drills)).toBe('dojo.url-shortener');
    expect(systemOf({ kind: 'gym', ref: 'x' }, drills)).toBeUndefined();
    expect(systemOf({ kind: 'ai', ref: 'unknown' }, drills)).toBeUndefined();
  });
});

describe('readiness from the event log', () => {
  const ids = ['c1', 'c2', 'c3', 'c4'];
  it('a new player is just starting', () => {
    const v = readinessView(initialState(), [], ids, drills);
    expect(v.overall).toMatchObject({ readiness: 0, band: 'just-starting' });
    expect(v.systems).toHaveLength(2);
  });

  it('splits interviews (AI, boss) from drills (Seven Doors, gym) and attributes each to its system', () => {
    const events = [
      scored(1, 0.9, 'c1', 'ai:url-shortener'),
      scored(2, 0.5, 'drill:dojo.url-shortener'),
      scored(3, 0.7, 'drill:dojo.chat'),
      scored(4, 0.6, 'gym:dojo.estimation-gym-1'),
      scored(5, 0.4, 'c1', 'c2', 'boss:w3.shortener-boss'),
      scored(6, 0.3, 'c4'),
    ];
    const input = readinessInput(replay(events, initialState()), events, ids, drills);
    expect(input.interviews).toEqual([
      { systemId: 'dojo.url-shortener', score: 0.9 },
      { systemId: 'dojo.url-shortener', score: 0.4 },
      { score: 0.3 },
    ]);
    expect(input.drills).toEqual([{ systemId: 'dojo.url-shortener', score: 0.5 }, { systemId: 'dojo.chat', score: 0.7 }, { score: 0.6 }]);
    expect(Object.keys(input.mastery)).toEqual(ids);
    expect(input.systems).toEqual({ 'dojo.url-shortener': ['c1', 'c2'], 'dojo.chat': ['c3'] });
  });

  it('per-system readiness uses that system only, and the best interview counts', () => {
    const events = [...learned('c1'), scored(1, 0.9, 'ai:url-shortener'), scored(2, 0.2, 'ai:url-shortener'), scored(3, 0.8, 'drill:dojo.chat')];
    const v = readinessView(replay(events, initialState()), events, ['c1', 'c2', 'c3'], drills);
    const shortener = v.systems.find((s) => s.id === 'dojo.url-shortener')!.readiness;
    const chat = v.systems.find((s) => s.id === 'dojo.chat')!.readiness;
    expect(shortener.parts.interviews).toBe(0.9);
    expect(shortener.parts.drills).toBeUndefined();
    expect(chat.parts.interviews).toBeUndefined();
    expect(chat.parts.drills).toBe(0.8);
    // mastery: c1 learning (0.25) and c2 new (0) average 0.125; (0.5 x 0.125 + 0.35 x 0.9) / 0.85 with no drills yet.
    expect(shortener.readiness).toBeCloseTo(0.4441, 3);
  });

  it('an event with no marker is an interview from an older client', () => {
    const events = [scored(1, 0.8, 'c1')];
    const input = readinessInput(replay(events, initialState()), events, ids, drills);
    expect(input.interviews).toEqual([{ score: 0.8 }]);
    expect(input.drills).toEqual([]);
  });

  it('doing well everywhere reaches interview-ready', () => {
    const events = [scored(1, 0.95, 'ai:url-shortener'), scored(2, 0.9, 'drill:dojo.url-shortener')];
    const v = readinessView(replay(events, initialState()), events, [], drills);
    expect(v.overall.band).toBe('interview-ready');
  });
});

describe('best score by source', () => {
  it('takes the highest result from the matching marker only', () => {
    const events = [scored(1, 0.4, 'drill:dojo.chat'), scored(2, 0.7, 'drill:dojo.chat'), scored(3, 0.9, 'ai:chat'), scored(4, 0.5, 'drill:dojo.url-shortener')];
    expect(bestScore(events, 'drill', 'dojo.chat')).toBe(0.7);
    expect(bestScore(events, 'ai', 'chat')).toBe(0.9);
    expect(bestScore(events, 'gym', 'x')).toBeNull();
  });
});
