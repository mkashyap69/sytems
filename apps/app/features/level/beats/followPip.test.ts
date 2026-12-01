import { describe, expect, it } from 'vitest';
import type { FollowPipBeat } from '@stackopolis/content-schema';
import { initFollow, isLastHop, nextHop, pickLatency, pickNext, summary, visited } from './followPip';

const beat = {
  path: ['client', 'gate', 'kitchen', 'shelf'],
  hops: [
    { at: 'client', question: 'q0', options: ['gate', 'kitchen'], explanation: 'e0', latencySoFarMs: 0 },
    { at: 'gate', question: 'q1', options: ['kitchen', 'shelf'], explanation: 'e1', latencySoFarMs: 21, latencyChoices: [2, 21, 210] },
    { at: 'kitchen', question: 'q2', options: ['shelf', 'store'], explanation: 'e2', latencySoFarMs: 34, latencyChoices: [3, 34, 340] },
    { at: 'shelf', question: 'q3', explanation: 'e3', latencySoFarMs: 36 },
  ],
} as unknown as Pick<FollowPipBeat, 'path' | 'hops'>;

describe('follow pip flow', () => {
  it('starts on the next-building question of the first hop', () => {
    const s = initFollow(beat);
    expect([s.hop, s.stage]).toEqual([0, 'pickNext']);
    expect(visited(beat, s)).toEqual([]);
  });

  it('a right pick on a hop without latency choices goes straight to feedback', () => {
    const { state, scored } = pickNext(beat, initFollow(beat), 'gate');
    expect(state.stage).toBe('feedback');
    expect(scored).toEqual([true]);
    expect(state.checks[0]).toMatchObject({ nextCorrect: true, latencyCorrect: undefined, explanation: 'e0' });
  });

  it('a wrong pick is scored wrong but the ride goes on along the real path', () => {
    const { state, scored } = pickNext(beat, initFollow(beat), 'kitchen');
    expect(scored).toEqual([false]);
    expect(state.checks[0]!.nextCorrect).toBe(false);
    expect(nextHop(beat, state).hop).toBe(1);
  });

  it('ignores a building the hop did not offer, and answers out of turn', () => {
    const s = initFollow(beat);
    expect(pickNext(beat, s, 'shelf').state).toBe(s);
    expect(pickLatency(beat, s, 21).state).toBe(s);
  });

  it('then asks the latency so far, and checks it within 25 percent', () => {
    let s = nextHop(beat, pickNext(beat, initFollow(beat), 'gate').state);
    expect(s.stage).toBe('pickNext');
    const a = pickNext(beat, s, 'kitchen');
    expect(a.state.stage).toBe('pickLatency');
    const b = pickLatency(beat, a.state, 21);
    expect(b.scored).toEqual([true]);
    expect(b.state.stage).toBe('feedback');
    expect(b.state.checks[1]).toMatchObject({ nextCorrect: true, latencyCorrect: true });
    s = b.state;
    const wrong = pickLatency(beat, pickNext(beat, nextHop(beat, s), 'shelf').state, 340);
    expect(wrong.scored).toEqual([false]);
    expect(wrong.state.checks[2]).toMatchObject({ nextCorrect: true, latencyCorrect: false });
  });

  it('the last hop has no question and ends the ride', () => {
    let s = initFollow(beat);
    s = nextHop(beat, pickNext(beat, s, 'gate').state);
    s = nextHop(beat, pickLatency(beat, pickNext(beat, s, 'kitchen').state, 21).state);
    s = nextHop(beat, pickLatency(beat, pickNext(beat, s, 'shelf').state, 34).state);
    expect(s.hop).toBe(3);
    expect(s.stage).toBe('feedback');
    expect(isLastHop(beat, s)).toBe(true);
    expect(nextHop(beat, s)).toBe(s);
    expect(visited(beat, s)).toEqual(['client', 'gate', 'kitchen']);
    expect(summary(beat, s)).toEqual({ correct: 5, total: 5, score: 1 });
  });
});
