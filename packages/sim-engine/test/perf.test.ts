import { expect, it } from 'vitest';
import { simulate, type Graph, type GraphNode } from '../src';
import { cache, client, db, lb, scenario, server } from './helpers';

it('simulates 60 s on a 30-node graph in under 500 ms', () => {
  const nodes: GraphNode[] = [client(), lb('lb1'), lb('lb2')];
  const edges: Graph['edges'] = [{ from: 'client', to: 'lb1' }, { from: 'client', to: 'lb2' }];
  for (let i = 0; i < 16; i++) {
    nodes.push(server(`s${i}`, 500));
    edges.push({ from: i % 2 ? 'lb1' : 'lb2', to: `s${i}` });
  }
  for (let i = 0; i < 6; i++) {
    nodes.push(cache(`c${i}`));
    for (let s = i; s < 16; s += 6) edges.push({ from: `s${s}`, to: `c${i}` });
  }
  for (let i = 0; i < 5; i++) {
    nodes.push(db(`d${i}`, 2000));
    for (let c = 0; c < 6; c++) edges.push({ from: `c${c}`, to: `d${i}` });
  }
  expect(nodes.length).toBe(30);
  const s = scenario(4000, 400, { events: [{ atSec: 30, type: 'crash', target: 's3' }] });
  simulate({ nodes, edges }, s, { seed: 1 }); // warm up the JIT
  const t0 = performance.now();
  const r = simulate({ nodes, edges }, s, { seed: 1 });
  const ms = performance.now() - t0;
  expect(r.ticks.length).toBe(600);
  expect(ms).toBeLessThan(500);
});
