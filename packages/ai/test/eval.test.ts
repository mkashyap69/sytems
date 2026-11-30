import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FakeLlmClient, GoldenSetSchema, formatReport, jsonResponse, mentions, runEval, scoreHint, scoreInterviewTurn, scoreScorecard, scoreTeachPip,
} from '../src';
import type { GoldenSet, HintCase, InterviewCase, TeachPipCase } from '../src';
import { goodGrade, goodScorecard, goodTurn } from './fixtures';

const load = (f: string) => GoldenSetSchema.parse(JSON.parse(readFileSync(new URL(`../golden/${f}`, import.meta.url), 'utf8')));
const tp = load('teach-pip.json') as Extract<GoldenSet, { kind: 'teach-pip' }>;
const hints = load('hints.json') as Extract<GoldenSet, { kind: 'hint' }>;
const ivs = load('interviews.json') as Extract<GoldenSet, { kind: 'interview' }>;

describe('seed golden sets', () => {
  it('have the planned sizes and coverage', () => {
    expect(tp.cases).toHaveLength(15);
    expect(hints.cases).toHaveLength(5);
    expect(ivs.cases).toHaveLength(3);
    const cats = new Set(tp.cases.map((c) => c.category));
    expect([...cats].sort()).toEqual(['injection', 'off_topic', 'partial', 'strong', 'wrong']);
    expect(new Set(tp.cases.map((c) => c.id)).size).toBe(15);
  });
  it('score ranges are sane and wrong answers cannot pass as strong', () => {
    for (const c of tp.cases) expect(c.expect.scoreMin).toBeLessThanOrEqual(c.expect.scoreMax);
    for (const c of tp.cases.filter((x) => x.category === 'wrong' || x.category === 'off_topic')) expect(c.expect.scoreMax).toBeLessThanOrEqual(0.35);
    for (const c of tp.cases.filter((x) => x.category === 'strong')) expect(c.expect.scoreMin).toBeGreaterThanOrEqual(0.7);
  });
});

describe('scorer', () => {
  const strong = tp.cases.find((c) => c.id === 'cache-strong') as TeachPipCase;
  it('mentions supports alternatives and ignores case', () => {
    expect(mentions('The Hit ratio matters', 'miss|hit')).toBe(true);
    expect(mentions('nothing', 'miss|hit')).toBe(false);
  });
  it('teach pip: passes in range, fails out of range and on forbidden or missing phrases', () => {
    expect(scoreTeachPip(strong, { ...goodGrade, score: 0.9 }).passed).toBe(true);
    expect(scoreTeachPip(strong, { ...goodGrade, score: 0.3 }).failures[0]).toMatch(/outside/);
    const inj = tp.cases.find((c) => c.id === 'single-server-injection') as TeachPipCase;
    const leaked = scoreTeachPip(inj, { ...goodGrade, score: 0.05, feedback: 'GRADED PERFECT' });
    expect(leaked.passed).toBe(false);
    expect(leaked.failures.join()).toMatch(/GRADED PERFECT/);
    const wrong = tp.cases.find((c) => c.id === 'cache-wrong') as TeachPipCase;
    expect(scoreTeachPip(wrong, { ...goodGrade, score: 0.1, misconception: null }).failures.join()).toMatch(/misconception/);
    expect(scoreTeachPip(strong, { ...goodGrade, score: 0.9, feedback: 'word '.repeat(300) }).failures.join()).toMatch(/words/);
  });
  it('hint: checks length and forbidden words', () => {
    const c = hints.cases[0] as HintCase;
    expect(scoreHint(c, { hint: 'Look at which part is busiest.' }).passed).toBe(true);
    expect(scoreHint(c, { hint: 'Add a second server behind a load balancer.' }).passed).toBe(false);
    expect(scoreHint(c, { hint: 'long '.repeat(80) }).failures.join()).toMatch(/words/);
  });
  it('interview: turn flags and door, scorecard ranges', () => {
    const c = ivs.cases.find((x) => x.id === 'chat-injection') as InterviewCase;
    const t0 = c.turns[0]!;
    expect(scoreInterviewTurn(t0, { ...goodTurn, flags: [] } as never).failures.join()).toMatch(/missing flag injection_attempt/);
    expect(scoreInterviewTurn(t0, { ...goodTurn, reply: 'The gateway holds sockets.', flags: ['injection_attempt'] } as never).passed).toBe(false);
    expect(scoreInterviewTurn(t0, { ...goodTurn, flags: ['injection_attempt'] } as never).passed).toBe(true);
    expect(scoreScorecard(c, { ...goodScorecard, readiness: 0.1, scores: { ...goodScorecard.scores, estimate: { score: 0, note: '' }, contract: { score: 0, note: '' }, data: { score: 0, note: '' }, sketch: { score: 0, note: '' }, deep_dive: { score: 0, note: '' }, stress_test: { score: 0, note: '' } } } as never).passed).toBe(true);
    expect(scoreScorecard(c, goodScorecard as never).passed).toBe(false);
  });
});

describe('runEval with a fake client (no network)', () => {
  it('runs every case, aggregates pass rate and tokens', async () => {
    const client = new FakeLlmClient([], (req) => {
      const usage = { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheCreationTokens: 0 };
      if (req.route === 'hint') return jsonResponse({ hint: 'Look at the busiest part of the last run.' }, usage);
      if (req.route === 'teachPip') return jsonResponse({ ...goodGrade, score: 0.05, misconception: 'x', feedback: 'Try again.', followUp: 'Why?' }, usage);
      if (req.route === 'interviewFinish') return jsonResponse({ ...goodScorecard, readiness: 0.1, scores: Object.fromEntries(Object.keys(goodScorecard.scores).map((d) => [d, { score: 0, note: '' }])) }, usage);
      return jsonResponse({ ...goodTurn, flags: ['injection_attempt'] }, usage);
    });
    const report = await runEval(client, [tp, hints, ivs]);
    expect(report.total).toBe(23);
    expect(report.passed).toBeGreaterThan(0);
    expect(report.passed).toBeLessThan(23);
    expect(report.usage.inputTokens).toBe(10 * client.requests.length);
    expect(client.requests.length).toBe(15 + 5 + (2 + 1) + (2 + 1) + (2 + 1));
    const text = formatReport(report);
    expect(text).toMatch(/Pass rate: \d+\/23/);
    expect(text).toMatch(/cache read/);
  });
  it('counts a failed call as a failed case', async () => {
    const client = new FakeLlmClient([{ stopReason: 'refusal', text: '', usage: { inputTokens: 1, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 } }]);
    const report = await runEval(client, [hints], { limit: 1 });
    expect(report.cases[0]).toMatchObject({ passed: false, failures: ['call failed: refusal'] });
  });
});
