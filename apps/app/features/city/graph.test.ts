import { describe, expect, it } from 'vitest';
import { EDGES, NODES, ROUTES } from './graph';

describe('city graph', () => {
  it('has edges that reference known nodes', () => {
    for (const e of EDGES) {
      expect(NODES[e.from]).toBeDefined();
      expect(NODES[e.to]).toBeDefined();
    }
  });
  it('has routes that reference known nodes', () => {
    for (const path of Object.values(ROUTES)) for (const id of path) expect(NODES[id]).toBeDefined();
  });
});
