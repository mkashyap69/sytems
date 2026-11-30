import { expect, it } from 'vitest';
import { simulate, type Graph, type GraphNode } from '../src';
import { cache, client, db, e, lb, mk, scenario, server } from './helpers';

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

it('simulates 60 s on a 30-node graph using every kind and edge option in under 500 ms', () => {
  const nodes: GraphNode[] = [client(), mk('cdn', 'cdn'), mk('rateLimiter', 'rl', { limitRps: 9000 }), lb('lb1'), lb('lb2')];
  const edges: Graph['edges'] = [e('client', 'cdn'), e('cdn', 'rl'), e('rl', 'lb1'), e('rl', 'lb2')];
  for (let i = 0; i < 12; i++) {
    nodes.push(mk('server', `s${i}`, { capacityRps: 800, zone: i % 2 ? 'a' : 'b' }));
    edges.push(e(i % 2 ? 'lb1' : 'lb2', `s${i}`, { latencyMs: 1 }));
  }
  for (let i = 0; i < 3; i++) nodes.push(mk('cache', `c${i}`));
  for (let i = 0; i < 12; i++) edges.push(e(`s${i}`, `c${i % 3}`, { timeoutMs: 300, retries: 2, circuitBreaker: {} }));
  nodes.push(mk('queue', 'q'), mk('worker', 'w1'), mk('worker', 'w2'));
  for (let i = 0; i < 12; i++) edges.push(e(`s${i}`, 'q'));
  edges.push(e('q', 'w1'), e('q', 'w2'));
  for (let i = 0; i < 4; i++) nodes.push(mk('shard', `sh${i}`, { capacityRps: 2000 }));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) edges.push(e(`c${i}`, `sh${j}`));
  for (const w of ['w1', 'w2']) for (let j = 0; j < 4; j++) edges.push(e(w, `sh${j}`));
  nodes.push(mk('readReplica', 'r0'), mk('readReplica', 'r1'), mk('objectStore', 'blob'));
  edges.push(e('sh0', 'r0'), e('sh1', 'r1'), e('s0', 'blob'));
  expect(nodes.length).toBe(30);
  const s = scenario(4000, 400, {
    events: [
      { atSec: 10, type: 'hotKey', target: 'sh0' },
      { atSec: 20, type: 'zoneOutage', zone: 'a', durationSec: 10 },
      { atSec: 30, type: 'badDeploy', target: 's2', durationSec: 5 },
      { atSec: 40, type: 'partition', zone: 'a', zoneB: 'b', durationSec: 5 },
    ],
  });
  simulate({ nodes, edges }, s, { seed: 1 }); // warm up the JIT
  const t0 = performance.now();
  const r = simulate({ nodes, edges }, s, { seed: 1 });
  const ms = performance.now() - t0;
  expect(r.ticks.length).toBe(600);
  expect(ms).toBeLessThan(500);
});
