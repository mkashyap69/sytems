import { describe, expect, it } from 'vitest';
import {
  HINT_JSON_SCHEMA, HintResultSchema, INTERVIEW_TURN_JSON_SCHEMA, InterviewTurnSchema, SCORECARD_JSON_SCHEMA,
  ScorecardSchema, TEACH_PIP_JSON_SCHEMA, TeachPipResultSchema,
} from '../src';
import { goodGrade, goodScorecard, goodTurn } from './fixtures';

/** Structured outputs need additionalProperties:false and every property listed in `required`, at every level. */
function assertStrict(node: unknown, path = '$'): void {
  if (Array.isArray(node)) return node.forEach((n, i) => assertStrict(n, `${path}[${i}]`));
  if (typeof node !== 'object' || node === null) return;
  const o = node as Record<string, unknown>;
  if (o.type === 'object') {
    expect(o.additionalProperties, path).toBe(false);
    expect([...((o.required as string[]) ?? [])].sort(), path).toEqual(Object.keys(o.properties as object).sort());
  }
  for (const [k, v] of Object.entries(o)) assertStrict(v, `${path}.${k}`);
}

describe('JSON schemas', () => {
  it.each([
    ['teach pip', TEACH_PIP_JSON_SCHEMA],
    ['interview turn', INTERVIEW_TURN_JSON_SCHEMA],
    ['scorecard', SCORECARD_JSON_SCHEMA],
    ['hint', HINT_JSON_SCHEMA],
  ])('%s is strict and has no numeric bounds', (_n, schema) => {
    assertStrict(schema);
    expect(JSON.stringify(schema)).not.toMatch(/"(minimum|maximum|minLength|maxLength|minItems|maxItems)"/);
  });

  it('property names match the Zod schemas', () => {
    expect(Object.keys(TEACH_PIP_JSON_SCHEMA.properties).sort()).toEqual(Object.keys(TeachPipResultSchema.shape).sort());
    expect(Object.keys(INTERVIEW_TURN_JSON_SCHEMA.properties).sort()).toEqual(Object.keys(InterviewTurnSchema.shape).sort());
    expect(Object.keys(SCORECARD_JSON_SCHEMA.properties).sort()).toEqual(Object.keys(ScorecardSchema.shape).sort());
    expect(Object.keys(HINT_JSON_SCHEMA.properties)).toEqual(Object.keys(HintResultSchema.shape));
    expect(Object.keys(SCORECARD_JSON_SCHEMA.properties.scores.properties)).toEqual(Object.keys(ScorecardSchema.shape.scores.shape));
  });
});

describe('Zod schemas', () => {
  it('accept the fixtures', () => {
    expect(TeachPipResultSchema.parse(goodGrade).score).toBe(0.8);
    expect(InterviewTurnSchema.parse(goodTurn).door).toBe('clarify');
    expect(ScorecardSchema.parse(goodScorecard).readiness).toBe(0.5);
    expect(HintResultSchema.parse({ hint: 'Look at the busiest part.' }).hint).toMatch(/busiest/);
  });
  it('clamp out-of-range scores instead of failing', () => {
    expect(TeachPipResultSchema.parse({ ...goodGrade, score: 1.4 }).score).toBe(1);
    expect(ScorecardSchema.parse({ ...goodScorecard, readiness: -2 }).readiness).toBe(0);
  });
  it('reject malformed output', () => {
    expect(TeachPipResultSchema.safeParse({ ...goodGrade, feedback: '' }).success).toBe(false);
    expect(InterviewTurnSchema.safeParse({ ...goodTurn, door: 'lobby' }).success).toBe(false);
    const { stress_test: _x, ...six } = goodScorecard.scores;
    expect(ScorecardSchema.safeParse({ ...goodScorecard, scores: six }).success).toBe(false);
    expect(ScorecardSchema.safeParse({ ...goodScorecard, scores: { ...goodScorecard.scores, clarify: { score: 4, note: '' } } }).success).toBe(false);
  });
});
