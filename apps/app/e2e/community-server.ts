// A tiny local API for the community e2e: services/api's real request handler, with the community routes, over its
// in-memory repositories. One seasonal event is open and two other players are already on its leaderboard.
// Started by community.cjs through tsx, because the workspace packages are TypeScript sources. Prints "READY <port>".
// Auth is the sync e2e's fake bearer token: "Bearer fake.<userId>". Every new user gets a profile named "Player N", so
// the screens show distinct names. There is no mailer, so team invites return their one-time token.
// Test-only door: POST /__e2e/grant-team-plan gives every team a plan with seats (billing does that in production).
import http from 'node:http';
import {
  InMemoryDb,
  InMemoryIncidentRepository,
  InMemoryLeagueRepository,
  InMemoryRepository,
  createApiRequestHandler,
  createCommunityHandler,
} from '@stackopolis/api';

const PORT = Number(process.env.COMMUNITY_PORT ?? 54341);
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
};

const repo = new InMemoryRepository();
const league = new InMemoryLeagueRepository();
const incidents = new InMemoryIncidentRepository();
const db = new InMemoryDb();
const deletedUsers: string[] = [];
let players = 0;

const DAY = 86_400_000;

async function main(): Promise<void> {
  const now = Date.now();
  await db.insert('seasonal_events', {
    id: 'winter-rush',
    name: 'Winter Rush',
    starts_at: new Date(now - DAY).toISOString(),
    ends_at: new Date(now + 3 * DAY).toISOString(),
    rules: {
      kind: 'sim',
      brief: 'The winter lunch queue is out of the door. Keep the slowest orders under 200 ms and almost none failing.',
      seed: 4242,
      minStars: 1,
      scenario: {
        title: 'Winter rush, served live',
        brief: 'The winter lunch queue is out of the door.',
        sim: { durationSec: 24, traffic: { readRps: 450, writeRps: 30, curve: 'spike', spike: { atSec: 10, durationSec: 8, multiplier: 1.6 } }, events: [] },
        goals: [
          { type: 'p99LatencyMs', max: 200 },
          { type: 'errorRate', max: 0.01 },
        ],
      },
    },
    reward: { bytes: 100, badge: 'winter-rush' },
  });
  // Two other players already on the leaderboard (their stored graph is never re-run, only ranked).
  for (const [id, name, stars, cost, p99] of [
    ['00000000-0000-4000-8000-0000000000a1', 'Ada', 3, 9000, 40],
    ['00000000-0000-4000-8000-0000000000b2', 'Cy', 1, 100, 150],
  ] as const) {
    await db.insert('profiles', { user_id: id, display_name: name });
    await db.insert('seasonal_event_entries', {
      event_id: 'winter-rush', user_id: id, joined_at: new Date(now).toISOString(), graph: { nodes: [], edges: [] }, stars, cost_per_month: cost, p99_ms: p99, error_rate: 0, attempts: 1, updated_at: new Date(now).toISOString(),
    });
  }

  const authenticate = async (authorization: string | null): Promise<string | null> => {
    const m = /^Bearer fake\.(.+)$/.exec(authorization ?? '');
    if (!m) return null;
    const id = m[1]!;
    if (deletedUsers.includes(id)) return null;
    if ((await db.select('profiles', { user_id: id })).length === 0) await db.insert('profiles', { user_id: id, display_name: `Player ${++players}` });
    return id;
  };

  const community = createCommunityHandler({
    db,
    events: repo,
    now: () => Date.now(),
    authenticate,
    async deleteAuthUser(id) {
      deletedUsers.push(id);
    },
  });
  const handler = createApiRequestHandler({ repo, league, incidents, now: () => Date.now(), authenticate, community });

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS).end();
      return;
    }
    if (req.method === 'POST' && req.url === '/__e2e/grant-team-plan') {
      for (const org of await db.select('orgs')) {
        await db.update('orgs', { id: org.id }, { seats: 5, plan_expires_at: new Date(Date.now() + 365 * DAY).toISOString() });
      }
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end('{"ok":true}');
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(`http://x${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: hasBody && body.length ? body : undefined,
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
