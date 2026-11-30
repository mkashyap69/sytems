import { describe, expect, it, vi } from 'vitest';
import { FakeLlmClient, LlmError, TeachPipResultSchema, buildTeachPipRequest, fakeUsage, gradeTeachPip, jsonResponse, refusalResponse, runStructured } from '../src';
import type { UsageLogEntry } from '../src';
import { goodGrade, teachInput } from './fixtures';

const req = buildTeachPipRequest(teachInput);
const sleep = vi.fn(async () => {});

describe('runStructured', () => {
  it('returns parsed data and logs cache reads', async () => {
    const log: UsageLogEntry[] = [];
    const client = new FakeLlmClient([jsonResponse(goodGrade, { cacheReadTokens: 900 })]);
    const r = await runStructured({ client, log: (e) => log.push(e) }, req, TeachPipResultSchema);
    expect(r).toMatchObject({ ok: true, data: { score: 0.8 } });
    expect(log).toEqual([{ route: 'teachPip', outcome: 'ok', attempts: 1, usage: expect.objectContaining({ cacheReadTokens: 900 }) }]);
  });

  it('turns a refusal into a friendly fallback without reading content', async () => {
    const client = new FakeLlmClient([{ ...refusalResponse(), text: '{"score":1}' }]);
    const r = await runStructured({ client }, req, TeachPipResultSchema);
    expect(r).toMatchObject({ ok: false, reason: 'refusal' });
    expect(!r.ok && r.message).toMatch(/model answer/);
  });

  it('reports truncation (max_tokens) and parse failures without retrying', async () => {
    const client = new FakeLlmClient([
      { stopReason: 'max_tokens', text: '{"score":', usage: fakeUsage() },
      { stopReason: 'end_turn', text: 'not json', usage: fakeUsage() },
      jsonResponse({ ...goodGrade, feedback: '' }),
    ]);
    const reasons = [];
    for (let i = 0; i < 3; i++) reasons.push((await runStructured({ client }, req, TeachPipResultSchema) as { reason: string }).reason);
    expect(reasons).toEqual(['truncated', 'invalid_output', 'invalid_output']);
    expect(client.requests).toHaveLength(3);
  });

  it('retries a rate limit with backoff, then succeeds and sums usage', async () => {
    sleep.mockClear();
    const client = new FakeLlmClient([new LlmError('slow down', 'rate_limit', 429), new LlmError('overloaded', 'overloaded', 529), jsonResponse(goodGrade)]);
    const r = await runStructured({ client, sleep, baseDelayMs: 10, maxAttempts: 3 }, req, TeachPipResultSchema);
    expect(r.ok).toBe(true);
    expect(sleep.mock.calls.map((c) => (c as unknown[])[0])).toEqual([10, 20]);
    expect(client.requests).toHaveLength(3);
  });

  it('honours retry-after and gives up as rate_limited after the last attempt', async () => {
    sleep.mockClear();
    const client = new FakeLlmClient([new LlmError('x', 'rate_limit', 429, 7000), new LlmError('x', 'rate_limit', 429)]);
    const r = await runStructured({ client, sleep, maxAttempts: 2 }, req, TeachPipResultSchema);
    expect(r).toMatchObject({ ok: false, reason: 'rate_limited' });
    expect(sleep).toHaveBeenCalledWith(7000);
  });

  it('does not retry auth or bad-request errors', async () => {
    const client = new FakeLlmClient([new LlmError('bad key', 'auth', 401)]);
    const r = await runStructured({ client, sleep }, req, TeachPipResultSchema);
    expect(r).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(client.requests).toHaveLength(1);
  });

  it('gradeTeachPip wires builder, schema and client', async () => {
    const client = new FakeLlmClient([jsonResponse(goodGrade)]);
    const r = await gradeTeachPip({ client }, teachInput);
    expect(r.ok).toBe(true);
    expect(client.requests[0]!.route).toBe('teachPip');
  });
});
