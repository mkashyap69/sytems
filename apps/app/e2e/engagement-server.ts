// A tiny local API for the engagement e2e: services/api's real request handler over its in-memory repositories,
// with one Daily Incident published for today (UTC) and a league cohort of other players already waiting.
// Started by engagement.cjs through tsx, because the workspace packages are TypeScript sources.
// Prints one line, "READY <port>", when it listens. Auth is the sync e2e's fake bearer token: "Bearer fake.<userId>".
import http from 'node:http';
import { createApiRequestHandler, InMemoryIncidentRepository, InMemoryLeagueRepository, InMemoryRepository, leagueWeekStart } from '@stackopolis/api';

const PORT = Number(process.env.ENGAGEMENT_PORT ?? 54331);
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const repo = new InMemoryRepository();
const league = new InMemoryLeagueRepository();
const incidents = new InMemoryIncidentRepository();

const today = new Date().toISOString().slice(0, 10);
incidents.incidents.set(today, {
  date: today,
  seed: 4242,
  scenario: {
    title: 'Lunch rush, served live',
    brief: 'The lunch queue is out of the door. Keep the slowest orders under 200 ms and almost none failing.',
    sim: { durationSec: 24, traffic: { readRps: 450, writeRps: 30, curve: 'spike', spike: { atSec: 10, durationSec: 8, multiplier: 1.6 } }, events: [] },
    goals: [
      { type: 'p99LatencyMs', max: 200 },
      { type: 'errorRate', max: 0.01 },
    ],
  },
});

async function main(): Promise<void> {
  // Two other players already on today's leaderboard (the stored graph is never re-run, only ranked).
  const stub = { nodes: [{ id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients', capacityRps: 1e9, baseLatencyMs: 0 }], edges: [] } as never;
  for (const [id, name, stars, cost, p99] of [
    ['other-ada', 'Ada', 3, 9000, 40],
    ['other-bo', 'Bo', 1, 100, 150],
  ] as const) {
    incidents.names.set(id, name);
    await incidents.saveSubmission({ userId: id, date: today, graph: stub, claimed: { stars, costPerMonth: cost, p99Ms: p99 }, stars, costPerMonth: cost, p99Ms: p99, errorRate: 0, attempts: 1 });
  }

  // A league cohort of five other players; the e2e user joins it when they opt in.
  const week = leagueWeekStart(Date.now());
  const others: [string, string, number][] = [
    ['lg-ada', 'Ada', 400],
    ['lg-bo', 'Bo', 250],
    ['lg-cy', 'Cy', 120],
    ['lg-dee', 'Dee', 60],
    ['lg-eli', 'Eli', 5],
  ];
  for (const [id, name] of others) {
    league.players.set(id, 1);
    league.names.set(id, name);
  }
  await league.createCohort(week, 1, 1, others.map(([id]) => id));
  for (const [id, , xp] of others) await league.setWeeklyXp(id, week, xp);

  const handler = createApiRequestHandler({
    repo,
    league,
    incidents,
    now: () => Date.now(),
    async authenticate(authorization) {
      const m = /^Bearer fake\.(.+)$/.exec(authorization ?? '');
      return m ? m[1]! : null;
    },
  });

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const request = new Request(`http://x${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: req.method === 'POST' ? body : undefined,
    });
    const out = await handler(request);
    res.writeHead(out.status, { ...CORS, 'content-type': 'application/json' }).end(await out.text());
  });

  server.listen(PORT, '127.0.0.1', () => console.log(`READY ${PORT}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
