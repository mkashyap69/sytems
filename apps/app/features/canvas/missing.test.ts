import type { GraphSpec } from '@stackopolis/sim-engine';
import { describe, expect, it } from 'vitest';
import * as engine from '@stackopolis/sim-engine';
import { missingForGoals } from './missing';

const spec: GraphSpec = {
  nodes: [
    { id: 'c', kind: 'client', plainName: 'Customers', realName: 'Clients' },
    { id: 'k', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
    { id: 's', kind: 'database', plainName: 'Storeroom', realName: 'Database' },
  ],
  edges: [{ from: 'c', to: 'k' }],
};

describe('missingForGoals', () => {
  it('says what is not true yet without naming the fix', () => {
    const m = missingForGoals(engine, spec, [{ readPathIncludes: { kind: 'database' } }, { noSinglePointOfFailure: true }]);
    expect(m.join(' ')).toMatch(/Storeroom/);
    expect(m.join(' ')).toMatch(/no roads/);
    expect(m.join(' ')).not.toMatch(/connect|add/i);
  });

  it('is quiet once the goals hold', () => {
    const done: GraphSpec = { nodes: spec.nodes, edges: [...spec.edges, { from: 'k', to: 's' }] };
    expect(missingForGoals(engine, done, [{ readPathIncludes: { kind: 'database' } }])).toEqual([]);
  });

  it('flags a crash target nothing can cover for', () => {
    const done: GraphSpec = { nodes: spec.nodes, edges: [...spec.edges, { from: 'k', to: 's' }] };
    const m = missingForGoals(engine, done, [{ survives: { eventType: 'crash' } }], { events: [{ atSec: 5, type: 'crash', target: 'k' }] });
    expect(m).toHaveLength(1);
  });
});
