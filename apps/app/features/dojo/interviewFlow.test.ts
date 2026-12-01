import { describe, expect, it } from 'vitest';
import type { CallResult, AiResponse, Entitlements, InterviewScorecard } from '@stackopolis/api-client';
import { addYou, applyFinish, applyTurn, capstoneOfDrill, doorName, doorNumber, doorScores, interviewEvent, planNote, problemOf, startInterview } from './interviewFlow';

const quota = { route: 'interview_start' as const, limit: 1, used: 1, resetsAt: '2026-06-02T00:00:00.000Z', message: 'You have used your 1 mock interview for today.' };
const ent = (over: Partial<Entitlements> = {}): CallResult<Entitlements> => ({
  ok: true,
  data: { plan: 'free', source: null, expiresAt: null, features: { ai_mock_interviews: false, expeditions: false, unlimited_freezes: false, sprint_mode: false }, gated: [], limits: { maxFreezes: 2 }, ...over },
});
const okRes = (data: object): CallResult<AiResponse<object>> => ({ ok: true, data: { status: 'ok', ...data } as never });

describe('problems in plain words', () => {
  it('a good answer is not a problem', () => {
    expect(problemOf(okRes({ reply: 'hi' }))).toBeNull();
  });
  it('signed out', () => {
    const p = problemOf({ ok: false, reason: 'guest' })!;
    expect(p).toMatchObject({ kind: 'guest', canRetry: false, offerDrill: true });
    expect(p.body).toMatch(/Seven Doors drills work without one/);
  });
  it('offline can be retried and offers the offline drill', () => {
    expect(problemOf({ ok: false, reason: 'offline' })).toMatchObject({ kind: 'offline', canRetry: true, offerDrill: true });
  });
  it('daily allowance used: says when it resets and mentions Pro unless already Pro', () => {
    const res: CallResult<AiResponse<object>> = { ok: false, reason: 'quota-exceeded', error: 'quota_exceeded', quota };
    const free = problemOf(res, 'free')!;
    expect(free).toMatchObject({ kind: 'quota', canRetry: false });
    expect(free.body).toContain('You have used your 1 mock interview for today.');
    expect(free.body).toContain('resets at 00:00 UTC');
    expect(free.body).toContain('Pro gives more');
    expect(problemOf(res, 'pro')!.body).not.toContain('Pro gives more');
  });
  it('a fallback is a successful call with no usable answer: shows the message and the drill', () => {
    const p = problemOf({ ok: true, data: { status: 'fallback', reason: 'unavailable', message: 'Wren is busy.' } })!;
    expect(p).toMatchObject({ kind: 'fallback', canRetry: true, offerDrill: true });
    expect(p.body).toContain('Wren is busy.');
    expect(problemOf({ ok: true, data: { status: 'fallback', reason: 'refusal', message: 'm' } })!.canRetry).toBe(false);
  });
  it('rejections use the server code before the server message', () => {
    expect(problemOf({ ok: false, reason: 'rejected', error: 'input_too_long' })!.body).toMatch(/too long/);
    expect(problemOf({ ok: false, reason: 'rejected', error: 'weird', message: 'Plain server words.' })!.body).toBe('Plain server words.');
  });
  it('expired sign-in, missing interview, server trouble', () => {
    expect(problemOf({ ok: false, reason: 'unauthorized' })!.kind).toBe('expired');
    expect(problemOf({ ok: false, reason: 'not-found' })!.kind).toBe('gone');
    expect(problemOf({ ok: false, reason: 'server-error' })).toMatchObject({ kind: 'busy', canRetry: true });
  });
});

describe('plan note and pro gate', () => {
  it('free gets a daily taste, pro gets more, guests are told to sign in', () => {
    expect(planNote(ent())).toMatch(/Free plan: one mock interview a day/);
    expect(planNote(ent({ plan: 'pro', features: { ai_mock_interviews: true, expeditions: true, unlimited_freezes: true, sprint_mode: true } }))).toMatch(/Pro plan/);
    expect(planNote({ ok: false, reason: 'guest' })).toMatch(/Sign in/);
    expect(planNote({ ok: false, reason: 'offline' })).toMatch(/Could not check/);
    expect(planNote(null)).toMatch(/Checking/);
  });
});

describe('conversation state', () => {
  const started = { sessionId: 's1', door: 'clarify' as const, reply: 'Hi, I am Wren.', maxTurns: 40 };
  it('starts with Wren speaking at door 1', () => {
    const i = startInterview('url-shortener', started);
    expect(i.said).toEqual([{ who: 'wren', text: 'Hi, I am Wren.' }]);
    expect(doorNumber(i.door)).toBe(1);
    expect(doorName('deep_dive')).toBe('Deep Dive');
  });
  it('a turn adds both voices, moves the door and counts turns left', () => {
    let i = startInterview('url-shortener', started);
    i = applyTurn(addYou(i, 'Create and redirect.'), { reply: 'Scale?', door: 'estimate', doorComplete: true, flags: [], readyToFinish: false, turnsLeft: 39 });
    expect(i.said.map((s) => s.who)).toEqual(['wren', 'you', 'wren']);
    expect([i.door, i.doorsDone, i.turnsLeft]).toEqual(['estimate', 1, 39]);
    i = applyTurn(i, { reply: 'Done.', door: 'stress_test', doorComplete: true, flags: [], readyToFinish: true, turnsLeft: 30 });
    expect([i.readyToFinish, i.doorsDone]).toEqual([true, 7]);
  });
  const card: InterviewScorecard = {
    scores: { clarify: { score: 3, note: 'a' }, estimate: { score: 2, note: 'b' }, contract: { score: 1, note: 'c' }, data: { score: 0, note: 'd' }, sketch: { score: 2, note: 'e' }, deep_dive: { score: 2, note: 'f' }, stress_test: { score: 1, note: 'g' } },
    strengths: ['clear'], gaps: ['failure'], readiness: 0.6,
  };
  it('the scorecard lists the seven doors in order and becomes one InterviewScored event', () => {
    const i = applyFinish(startInterview('url-shortener', started), { scorecard: card });
    expect(doorScores(i.scorecard!).map((d) => `${d.door}:${d.name}:${d.score}`)).toEqual(['1:Clarify:3', '2:Estimate:2', '3:Contract:1', '4:Data:0', '5:Sketch:2', '6:Deep Dive:2', '7:Stress Test:1']);
    expect(interviewEvent(i, card, ['c1'])).toEqual({ type: 'InterviewScored', conceptIds: ['c1', 'ai:url-shortener'], score: 0.6 });
    expect(capstoneOfDrill('dojo.url-shortener')).toBe('url-shortener');
  });
});
