import { describe, expect, it } from 'vitest';
import { evaluate, explain, simulate, type Goal } from '../src';
import { build, scenario } from './helpers';

describe('evaluate', () => {
  const goals: Goal[] = [
    { type: 'p99LatencyMs', max: 200 },
    { type: 'errorRate', max: 0.01 },
  ];

  it('awards 3 stars for a comfortable design', () => {
    const g = build(2, { cache: true, dbCap: 5000 });
    const r = simulate(g, scenario(300, 30), { seed: 1 });
    const ev = evaluate(g, r, goals);
    expect(ev.passed).toBe(true);
    expect(ev.stars).toBe(3);
  });

  it('fails an overloaded design with 0 stars', () => {
    const g = build(1);
    const r = simulate(g, scenario(3000, 0), { seed: 1 });
    const ev = evaluate(g, r, goals);
    expect(ev.passed).toBe(false);
    expect(ev.stars).toBe(0);
    expect(ev.results.every((x) => !x.passed)).toBe(true);
  });

  it('checks structural goals', () => {
    const g = build(2);
    const r = simulate(g, scenario(300), { seed: 1 });
    const ev = evaluate(g, r, [
      { type: 'readPathIncludes', kind: 'cache' },
      { type: 'readPathIncludes', kind: 'database' },
      { type: 'noSinglePointOfFailure' },
    ]);
    expect(ev.results.map((x) => x.passed)).toEqual([false, true, false]); // one LB and one DB
  });

  it('survives: one server fails, two servers pass', () => {
    const s = scenario(1200, 0, { events: [{ atSec: 20, type: 'crash', target: 's1' }] });
    const goal: Goal[] = [{ type: 'survives', eventType: 'crash' }];
    const one = build(1, { dbCap: 1e6 });
    const three = build(3, { dbCap: 1e6 });
    expect(evaluate(one, simulate(one, s, { seed: 1 }), goal).passed).toBe(false);
    expect(evaluate(three, simulate(three, s, { seed: 1 }), goal).passed).toBe(true);
  });

  it('budget goal gates the third star', () => {
    const g = build(1);
    const r = simulate(g, scenario(200), { seed: 1 });
    const cost = r.summary.costPerMonth;
    expect(evaluate(g, r, [{ type: 'budget', maxCost: cost }]).passed).toBe(true);
    expect(evaluate(g, r, [{ type: 'budget', maxCost: cost - 1 }]).passed).toBe(false);
  });
});

describe('explain', () => {
  it('names an overloaded database and the missing cache', () => {
    const g = build(2, { serverCap: 5000, dbCap: 500 });
    const r = simulate(g, scenario(700), { seed: 1 });
    const lines = explain(g, r);
    expect(lines.some((l) => l.includes('The Storeroom (database) is at 140%') && l.includes("Reads aren't cached yet."))).toBe(true);
  });

  it('flags single points of failure only when asked, and stays calm otherwise', () => {
    const g = build(2, { cache: true, dbCap: 5000 });
    const r = simulate(g, scenario(100), { seed: 1 });
    expect(explain(g, r).some((l) => l.includes('single point of failure'))).toBe(false);
    const lines = explain(g, r, { reliability: true });
    expect(lines.some((l) => l.includes('single point of failure'))).toBe(true);
    expect(lines.every((l) => !l.includes('can handle'))).toBe(true);
  });
});
