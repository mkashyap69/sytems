import type { HintInput, TeachPipInput } from '../src';

export const teachInput: TeachPipInput = {
  concept: {
    title: 'Cache',
    plain: 'A ready shelf near the counter.',
    builder: 'Keep a copy of popular data in fast memory with a TTL.',
    interview: 'Cache-aside, name stale reads and stampede.',
    interviewNotes: 'Use cache-aside; name stale reads, stampede, cold start.',
  },
  question: 'Explain a cache to Pip.',
  explanation: 'A cache keeps popular data close so reads are fast. It can go stale.',
};

export const goodGrade = {
  score: 0.8,
  rubric: [
    { criterion: 'core_idea', met: true, note: 'Clear.' },
    { criterion: 'must_mention_points', met: false, note: 'No TTL or stampede.' },
    { criterion: 'no_misconceptions', met: true, note: '' },
    { criterion: 'precise_terms', met: true, note: '' },
    { criterion: 'own_words', met: true, note: '' },
  ],
  misconception: null,
  feedback: 'Nice: the ready shelf saves trips. Add what happens on a miss (cache-aside).',
  followUp: 'What happens when the shelf runs out of an item?',
};

const g = {
  nodes: [
    { id: 'client', kind: 'client' },
    { id: 's1', kind: 'server', capacityRps: 300 },
    { id: 'db', kind: 'database', capacityRps: 1000 },
  ],
  edges: [
    { from: 'client', to: 's1' },
    { from: 's1', to: 'db' },
  ],
};
export const hintInput: HintInput = {
  beat: { title: 'Lunch rush', goals: ['p99 latency under 200 ms'], starter: g },
  graph: g,
  explainLines: ['The Server (server) is at 240% of what it can handle.'],
  level: 1,
};

export const goodTurn = { reply: 'Good start. What scale are we talking about?', door: 'clarify', doorComplete: false, flags: [] };
const door = (score: number) => ({ score, note: 'ok' });
export const goodScorecard = {
  scores: { clarify: door(3), estimate: door(2), contract: door(1), data: door(1), sketch: door(2), deep_dive: door(1), stress_test: door(0) },
  strengths: ['Asked about scale early.'],
  gaps: ['No failure modes.'],
  readiness: 0.5,
};
