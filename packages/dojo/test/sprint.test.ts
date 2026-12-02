import { describe, expect, it } from 'vitest';
import { dayFor, planSprint, readinessTrend, recordSnapshot, sprintAddDays, sprintProgress, taskDone, weakConcepts, type SprintInput } from '../src/sprint';

const base: SprintInput = {
  today: '2026-12-01',
  targetDate: '2026-12-14',
  length: 14,
  mastery: { a: 'new', b: 'learning', c: 'practiced', d: 'mastered', e: 'interview-ready', f: 'new' },
  systems: [
    { id: 's1', concepts: ['a'], readiness: 0.6 },
    { id: 's2', concepts: ['b'], readiness: null },
    { id: 's3', concepts: ['c'], readiness: 0.2 },
  ],
  gates: [
    { id: 'g1', concepts: ['d'] },
    { id: 'g2', concepts: ['a', 'f'] },
  ],
  aiAvailable: true,
};

describe('weakConcepts', () => {
  it('lists concepts below mastered, weakest first, ties by id', () => {
    expect(weakConcepts(base.mastery)).toEqual(['a', 'f', 'b', 'c']);
  });
});

describe('planSprint', () => {
  it('is deterministic', () => {
    expect(planSprint(base)).toEqual(planSprint(base));
  });

  it('covers the window ending on the target date', () => {
    const p = planSprint(base);
    expect(p.status).toBe('active');
    expect(p.days).toHaveLength(14);
    expect(p.days[0]!.date).toBe('2026-12-01');
    expect(p.days.at(-1)!.date).toBe('2026-12-14');
    expect(p.countdown).toBe(13);
    expect(p.days.map((d) => d.daysToGo)[0]).toBe(13);
  });

  it('compresses when today is later than the window start', () => {
    const p = planSprint({ ...base, today: '2026-12-10' });
    expect(p.days).toHaveLength(5);
    expect(p.days[0]!.date).toBe('2026-12-10');
  });

  it('is upcoming when the window starts later', () => {
    const p = planSprint({ ...base, today: '2026-11-01', length: 7 });
    expect(p.status).toBe('upcoming');
    expect(p.days[0]!.date).toBe('2026-12-08');
    expect(dayFor(p, '2026-11-01')?.number).toBe(1);
  });

  it('flags a past target and bad input', () => {
    expect(planSprint({ ...base, targetDate: '2026-11-30' }).status).toBe('expired');
    expect(planSprint({ ...base, targetDate: 'soon' }).status).toBe('invalid');
    expect(dayFor(planSprint({ ...base, targetDate: '2026-11-30' }), base.today)).toBeNull();
  });

  it('uses the four phases in order with a light last two days', () => {
    const p = planSprint(base);
    const phases = p.days.map((d) => d.phase);
    expect(phases.at(-1)).toBe('interview');
    expect(phases.at(-2)).toBe('taper');
    expect(phases.indexOf('sharpen')).toBeGreaterThan(phases.indexOf('build'));
    const last = p.days.at(-1)!;
    expect(last.tasks.map((t) => t.kind)).toEqual(['rounds', 'rest']);
    const taper = p.days.at(-2)!;
    expect(taper.tasks.some((t) => t.kind === 'concept')).toBe(false);
    expect(taper.tasks.find((t) => t.kind === 'rounds')).toMatchObject({ count: 5 });
  });

  it('gives every non-final day Morning Rounds and one practice item', () => {
    const p = planSprint(base);
    for (const d of p.days.slice(0, -1)) {
      expect(d.tasks.filter((t) => t.kind === 'rounds')).toHaveLength(1);
      expect(d.tasks.filter((t) => t.kind === 'drill' || t.kind === 'ai')).toHaveLength(1);
      expect(d.tasks.length).toBeLessThanOrEqual(5);
    }
  });

  it('covers each weak concept at least once and starts with the weakest', () => {
    const p = planSprint(base);
    const concepts = p.days.flatMap((d) => d.tasks.filter((t) => t.kind === 'concept').map((t) => (t as { conceptId: string }).conceptId));
    expect(new Set(concepts)).toEqual(new Set(['a', 'f', 'b', 'c']));
    expect(concepts[0]).toBe('a');
    expect(p.weakConcepts).toEqual(['a', 'f', 'b', 'c']);
  });

  it('practices the weakest system first and rotates', () => {
    const p = planSprint({ ...base, aiAvailable: false });
    const sys = p.days.flatMap((d) => d.tasks.filter((t) => t.kind === 'drill').map((t) => (t as { systemId: string }).systemId));
    expect(sys.slice(0, 4)).toEqual(['s2', 's3', 's1', 's2']);
  });

  it('uses mock interviews on the taper day and every third sharpen day, only when available', () => {
    const withAi = planSprint(base);
    const kinds = withAi.days.map((d) => d.tasks.find((t) => t.kind === 'ai' || t.kind === 'drill')?.kind);
    expect(withAi.days.at(-2)!.tasks.some((t) => t.kind === 'ai')).toBe(true);
    expect(kinds.filter((k) => k === 'ai').length).toBeGreaterThanOrEqual(2);
    expect(planSprint({ ...base, aiAvailable: false }).days.some((d) => d.tasks.some((t) => t.kind === 'ai'))).toBe(false);
  });

  it('puts gates on the third day then every third day, most weak concepts first, never at the end', () => {
    const p = planSprint(base);
    const gateDays = p.days.filter((d) => d.tasks.some((t) => t.kind === 'gate'));
    expect(gateDays.map((d) => d.number)).toEqual([3, 6]);
    expect(gateDays[0]!.tasks.find((t) => t.kind === 'gate')).toMatchObject({ gateId: 'g2' });
    expect(planSprint({ ...base, gates: [] }).days.some((d) => d.tasks.some((t) => t.kind === 'gate'))).toBe(false);
  });

  it('keeps short plans small', () => {
    const p = planSprint({ ...base, today: '2026-12-13' });
    expect(p.days).toHaveLength(2);
    expect(p.days.map((d) => d.phase)).toEqual(['build', 'interview']);
    expect(p.days.some((d) => d.tasks.some((t) => t.kind === 'gate'))).toBe(false);
  });

  it('plans a 30-day sprint with a build phase and no concept tasks when all are mastered', () => {
    const p = planSprint({ ...base, length: 30, targetDate: '2026-12-30', mastery: { d: 'mastered' } });
    expect(p.days).toHaveLength(30);
    expect(p.days.some((d) => d.tasks.some((t) => t.kind === 'concept'))).toBe(false);
  });

  it('attaches a level to replay when known', () => {
    const p = planSprint({ ...base, levelOfConcept: { a: 'w1.l1' } });
    expect(p.days[0]!.tasks.find((t) => t.kind === 'concept')).toMatchObject({ conceptId: 'a', levelId: 'w1.l1' });
  });
});

describe('progress', () => {
  it('marks tasks done from same-day activity', () => {
    const p = planSprint(base);
    const d1 = p.days[0]!;
    const concept = d1.tasks.find((t) => t.kind === 'concept')!;
    expect(taskDone(concept, d1.date, [{ day: d1.date, kind: 'concept', ref: 'zzz' }])).toBe(false);
    expect(taskDone(d1.tasks[0]!, d1.date, [{ day: d1.date, kind: 'rounds' }])).toBe(true);
    expect(taskDone(d1.tasks[0]!, d1.date, [{ day: sprintAddDays(d1.date, 1), kind: 'rounds' }])).toBe(false);
  });

  it('counts complete days up to today', () => {
    const p = planSprint(base);
    const d1 = p.days[0]!;
    const acts = d1.tasks.map((t) => ({
      day: d1.date,
      kind: t.kind as 'rounds',
      ...('conceptId' in t ? { ref: t.conceptId } : 'systemId' in t ? { ref: t.systemId } : 'gateId' in t ? { ref: t.gateId } : {}),
    }));
    const pr = sprintProgress(p, p.days[1]!.date, acts);
    expect(pr.completeDays).toBe(1);
    expect(pr.tasksDue).toBe(d1.tasks.length + p.days[1]!.tasks.length);
    expect(pr.tasksDone).toBe(d1.tasks.length);
  });
});

describe('readiness trend', () => {
  it('keeps one snapshot per day, sorted and clamped', () => {
    let h = recordSnapshot([], '2026-12-02', 0.4);
    h = recordSnapshot(h, '2026-12-01', 0.3);
    h = recordSnapshot(h, '2026-12-02', 1.7);
    expect(h).toEqual([{ date: '2026-12-01', readiness: 0.3 }, { date: '2026-12-02', readiness: 1 }]);
  });
  it('reports direction', () => {
    expect(readinessTrend([]).direction).toBe('none');
    expect(readinessTrend([{ date: '2026-12-01', readiness: 0.3 }]).direction).toBe('none');
    expect(readinessTrend([{ date: '2026-12-01', readiness: 0.3 }, { date: '2026-12-03', readiness: 0.5 }])).toMatchObject({ direction: 'up' });
    expect(readinessTrend([{ date: '2026-12-01', readiness: 0.5 }, { date: '2026-12-03', readiness: 0.3 }]).direction).toBe('down');
    expect(readinessTrend([{ date: '2026-12-01', readiness: 0.5 }, { date: '2026-12-03', readiness: 0.5 }]).direction).toBe('flat');
    expect(readinessTrend([{ date: '2026-11-01', readiness: 0.1 }, { date: '2026-12-01', readiness: 0.5 }], '2026-12-01').direction).toBe('none');
  });
});
