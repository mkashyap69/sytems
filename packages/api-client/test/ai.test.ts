import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryStorage } from '../src';
import type { Account, Clock, HintRequest, TeachPipRequest } from '../src';

const account: Account = { userId: 'u1', getToken: async () => 'tok' };
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const status = (code: number, body: unknown = {}) => new Response(JSON.stringify(body), { status: code });

function setup(responses: (Response | 'network')[], signedIn = true) {
  const calls: { url: string; method: string; auth: string | null; body: any }[] = [];
  const sleeps: number[] = [];
  const clock: Clock = { now: () => 0, sleep: async (ms) => void sleeps.push(ms) };
  const fetchFake = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', auth: new Headers(init?.headers).get('authorization'), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = responses.shift();
    if (r === 'network') throw new TypeError('offline');
    return r ?? status(500);
  }) as unknown as typeof fetch;
  const client = new ApiClient({ baseUrl: 'http://api', storage: new MemoryStorage(), fetch: fetchFake, clock });
  if (signedIn) client.setAccount(account);
  return { client, calls, sleeps };
}

const teach: TeachPipRequest = {
  concept: { title: 'Cache', plain: 'p', builder: 'b', interview: 'i', interviewNotes: 'n' },
  question: 'q',
  explanation: 'e',
};
const g = { nodes: [{ id: 'c', kind: 'client' }], edges: [] };
const hintReq: HintRequest = { beat: { title: 't', goals: ['g'], starter: g }, graph: g, explainLines: [], level: 1 };
const grade = { score: 0.8, rubric: [], misconception: null, feedback: 'f', followUp: 'u' };
const quota429 = { error: 'quota_exceeded', route: 'teach_pip', limit: 10, used: 10, resetsAt: '2026-06-02T00:00:00.000Z', message: 'All used up today.' };

describe('teachPip', () => {
  it('posts with the bearer token and returns the typed result', async () => {
    const { client, calls } = setup([ok({ status: 'ok', result: grade, quota: { route: 'teach_pip', limit: 10, used: 1 } })]);
    const r = await client.teachPip(teach);
    expect(calls[0]).toMatchObject({ url: 'http://api/ai/teach-pip', method: 'POST', auth: 'Bearer tok', body: teach });
    expect(r.ok && r.data.status === 'ok' && r.data.result.score).toBe(0.8);
  });

  it('returns a fallback as a successful call so the app shows the model answer', async () => {
    const { client } = setup([ok({ status: 'fallback', reason: 'refusal', message: 'Use the checklist.' })]);
    const r = await client.teachPip(teach);
    expect(r).toEqual({ ok: true, data: { status: 'fallback', reason: 'refusal', message: 'Use the checklist.' } });
  });

  it('returns a typed quota error at once, without retrying', async () => {
    const { client, calls, sleeps } = setup([status(429, quota429), ok({})]);
    const r = await client.teachPip(teach);
    expect(r).toMatchObject({
      ok: false,
      reason: 'quota-exceeded',
      message: 'All used up today.',
      quota: { route: 'teach_pip', limit: 10, used: 10, resetsAt: '2026-06-02T00:00:00.000Z' },
    });
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it('keeps the existing behaviour: guest, unauthorized, 5xx retry with backoff, offline', async () => {
    expect(await setup([], false).client.teachPip(teach)).toEqual({ ok: false, reason: 'guest' });
    expect(await setup([status(401)]).client.teachPip(teach)).toEqual({ ok: false, reason: 'unauthorized' });
    const s = setup([status(503), 'network', ok({ status: 'ok', result: grade })]);
    expect((await s.client.teachPip(teach)).ok).toBe(true);
    expect(s.sleeps).toEqual([1000, 2000]);
    const down = setup(['network', 'network', 'network', 'network', 'network']);
    expect(await down.client.teachPip(teach)).toEqual({ ok: false, reason: 'offline' });
  });

  it('surfaces input-too-long as rejected with the server message', async () => {
    const { client } = setup([status(413, { error: 'input_too_long', message: 'That text is too long.' })]);
    expect(await client.teachPip(teach)).toEqual({ ok: false, reason: 'rejected', error: 'input_too_long', message: 'That text is too long.' });
  });
});

describe('hint', () => {
  it('posts the beat and returns the hint', async () => {
    const { client, calls } = setup([ok({ status: 'ok', hint: 'Look at the busiest part.' })]);
    const r = await client.hint(hintReq);
    expect(calls[0]).toMatchObject({ url: 'http://api/ai/hint', body: hintReq });
    expect(r.ok && r.data.status === 'ok' && r.data.hint).toBe('Look at the busiest part.');
  });
  it('reports a hint quota error', async () => {
    const { client } = setup([status(429, { ...quota429, route: 'hint', limit: 20, used: 20 })]);
    const r = await client.hint(hintReq);
    expect(r).toMatchObject({ ok: false, reason: 'quota-exceeded', quota: { route: 'hint', limit: 20 } });
  });
});

describe('interview', () => {
  it('start, turn and finish use one endpoint with an action', async () => {
    const { client, calls } = setup([
      ok({ status: 'ok', sessionId: 's1', door: 'clarify', reply: 'Hi', maxTurns: 40 }),
      ok({ status: 'ok', reply: 'Next', door: 'clarify', doorComplete: false, flags: [], readyToFinish: false, turnsLeft: 39 }),
      ok({ status: 'ok', scorecard: { scores: {}, strengths: [], gaps: [], readiness: 0.5 } }),
    ]);
    const a = await client.interview.start('chat');
    const b = await client.interview.turn('s1', 'my answer');
    const c = await client.interview.finish('s1');
    expect(calls.map((x) => x.body)).toEqual([
      { action: 'start', capstoneId: 'chat' },
      { action: 'turn', sessionId: 's1', message: 'my answer' },
      { action: 'finish', sessionId: 's1' },
    ]);
    expect(calls.every((x) => x.url === 'http://api/ai/interview')).toBe(true);
    expect(a.ok && a.data.status === 'ok' && a.data.sessionId).toBe('s1');
    expect(b.ok && b.data.status === 'ok' && b.data.turnsLeft).toBe(39);
    expect(c.ok && c.data.status === 'ok' && c.data.scorecard.readiness).toBe(0.5);
  });

  it('start over quota is a typed error and conflicts are rejected with a code', async () => {
    const q = setup([status(429, { ...quota429, route: 'interview_start', limit: 1, used: 1 })]);
    expect(await q.client.interview.start('chat')).toMatchObject({ ok: false, reason: 'quota-exceeded', quota: { route: 'interview_start' } });
    const c = setup([status(409, { error: 'interview_finished', message: 'This interview is finished.' })]);
    expect(await c.client.interview.turn('s1', 'x')).toMatchObject({ ok: false, reason: 'rejected', error: 'interview_finished' });
  });
});
