// A tiny local API for the dojo e2e: services/api's real AI request handler (quota, sessions, prompts) over in-memory
// repositories, with a scripted FakeLlmClient from @stackopolis/ai standing in for the model, plus the real community handler
// for GET /me/entitlements. Started by dojo.cjs through tsx, because the workspace packages are TypeScript sources.
// Prints "READY <port>" when it listens. Auth is the sync e2e's fake bearer token: "Bearer fake.<userId>".
// Control: POST /__script {steps: [...]} queues model answers. Steps are "turn", "scorecard" or "refusal".
import http from 'node:http';
import { FakeLlmClient, jsonResponse, refusalResponse } from '@stackopolis/ai';
import { InMemoryDb, InMemoryRepository, MemoryInterviewSessionRepository, MemoryQuotaRepository, createAiRequestHandler, createCommunityHandler } from '@stackopolis/api';

const PORT = Number(process.env.DOJO_PORT ?? 54371);
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const DOORS = ['clarify', 'estimate', 'contract', 'data', 'sketch', 'deep_dive', 'stress_test'] as const;
const turn = (reply: string) => jsonResponse({ reply, door: 'clarify', doorComplete: false, flags: [] });
const scorecard = () =>
  jsonResponse({
    scores: Object.fromEntries(DOORS.map((d, i) => [d, { score: i === 0 ? 3 : i < 3 ? 2 : 1, note: `Note for ${d}.` }])),
    strengths: ['You asked about scale before designing.'],
    gaps: ['Say what happens when the database is lost.'],
    readiness: 0.62,
  });
const STEPS = { turn: () => turn('Good start. Roughly how many links will people create each month?'), scorecard, refusal: () => refusalResponse() } as const;

const llm = new FakeLlmClient();
const fakeUser = async (authorization: string | null) => {
  const m = /^Bearer fake\.(.+)$/.exec(authorization ?? '');
  return m ? m[1]! : null;
};

const aiHandler = createAiRequestHandler({
  authenticate: fakeUser,
  now: () => Date.now(),
  llm,
  quota: new MemoryQuotaRepository(),
  sessions: new MemoryInterviewSessionRepository(),
  sleep: async () => {},
  log: () => {},
});
const community = createCommunityHandler({
  db: new InMemoryDb(),
  events: new InMemoryRepository(),
  now: () => Date.now(),
  authenticate: fakeUser,
  async deleteAuthUser() {},
  mailer: { sendInvite: async () => {} },
});

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = Buffer.concat(chunks);
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (path === '/__script' && req.method === 'POST') {
    const { steps } = JSON.parse(body.toString('utf8')) as { steps: (keyof typeof STEPS)[] };
    llm.push(...steps.map((s) => STEPS[s]()));
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end('{"ok":true}');
    return;
  }
  const request = new Request(`http://x${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'POST' ? body : undefined });
  const out = /\/ai\/(teach-pip|hint|interview)$/.test(path) ? await aiHandler(request) : ((await community(request)) ?? new Response('{"error":"not found"}', { status: 404 }));
  res.writeHead(out.status, { ...CORS, 'content-type': 'application/json', ...(out.headers.get('retry-after') ? { 'retry-after': out.headers.get('retry-after')! } : {}) }).end(await out.text());
});

server.listen(PORT, '127.0.0.1', () => console.log(`READY ${PORT}`));
