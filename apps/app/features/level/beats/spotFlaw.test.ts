import { describe, expect, it } from 'vitest';
import type { SpotTheFlawBeat } from '@stackopolis/content-schema';
import { gradePicks, scoredAnswers, suspectsOf, targetKey, toggle } from './spotFlaw';

const beat = {
  graph: {
    nodes: [
      { id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients' },
      { id: 'kitchen', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
      { id: 'store', kind: 'database', plainName: 'Storeroom', realName: 'Database' },
    ],
    edges: [{ from: 'client', to: 'kitchen' }, { from: 'kitchen', to: 'store' }],
  },
  settings: [{ id: 'retries', label: 'Retries', value: 'unlimited' }],
  flaws: [
    { id: 'spof', kind: 'singlePointOfFailure', target: { node: 'kitchen' }, plain: 'p', real: 'r', explanation: 'e', fix: 'f' },
    { id: 'storm', kind: 'retryStorm', target: { setting: 'retries' }, plain: 'p', real: 'r', explanation: 'e', fix: 'f' },
    { id: 'slow', kind: 'noTimeout', target: { edge: { from: 'kitchen', to: 'store' } }, plain: 'p', real: 'r', explanation: 'e', fix: 'f' },
  ],
  decoys: [{ target: { node: 'client' }, explanation: 'Customers are not yours to design.' }],
} as unknown as SpotTheFlawBeat;

describe('spot the flaw', () => {
  it('keys targets the same way for buildings, roads and settings', () => {
    expect(targetKey({ node: 'a' })).toBe('node:a');
    expect(targetKey({ edge: { from: 'a', to: 'b' } })).toBe('edge:a>b');
    expect(targetKey({ setting: 's' })).toBe('setting:s');
  });

  it('lists every building, road and setting as a tappable suspect', () => {
    const keys = suspectsOf(beat).map((s) => s.key);
    expect(keys).toEqual(['node:client', 'node:kitchen', 'node:store', 'edge:client>kitchen', 'edge:kitchen>store', 'setting:retries']);
    expect(suspectsOf(beat).find((s) => s.key === 'edge:kitchen>store')!.label).toBe('Road: Kitchen to Storeroom');
  });

  it('toggles picks without changing the old set', () => {
    const a = toggle(new Set(), 'node:kitchen');
    expect([...a]).toEqual(['node:kitchen']);
    expect(toggle(a, 'node:kitchen').size).toBe(0);
    expect(a.size).toBe(1);
  });

  it('finds every flaw when each is picked, with no wrong picks', () => {
    const g = gradePicks(beat, new Set(['node:kitchen', 'setting:retries', 'edge:kitchen>store']));
    expect(g).toMatchObject({ found: ['spof', 'storm', 'slow'], missed: [], wrongPicks: [], score: 1, perfect: true });
    expect(scoredAnswers(g)).toEqual([true, true, true]);
  });

  it('a decoy is a wrong pick with its own reason, and a missed flaw is a miss', () => {
    const g = gradePicks(beat, new Set(['node:kitchen', 'node:client']));
    expect(g.found).toEqual(['spof']);
    expect(g.missed).toEqual(['storm', 'slow']);
    expect(g.wrongPicks).toEqual([{ key: 'node:client', explanation: 'Customers are not yours to design.' }]);
    expect(g.score).toBeCloseTo(1 / 3);
    expect(g.perfect).toBe(false);
    expect(scoredAnswers(g)).toEqual([true, false, false, false]);
  });

  it('tapping everything does not win: the extra picks count against you', () => {
    const all = new Set(suspectsOf(beat).map((s) => s.key));
    const g = gradePicks(beat, all);
    expect(g.found).toHaveLength(3);
    expect(g.wrongPicks).toHaveLength(3);
    expect(g.perfect).toBe(false);
    expect(g.wrongPicks.find((w) => w.key === 'node:store')!.explanation).toMatch(/Nothing is wrong there/);
  });
});
