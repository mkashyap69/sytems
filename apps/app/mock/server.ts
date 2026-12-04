// One local mock backend for the whole product, so every online feature can be tried without a cloud backend.
// It mounts services/api's real request handlers (sync, pull, league, Daily Incident, community, AI) over in-memory
// repositories, seeded with believable data, and answers AI calls with an automatic canned model (no network, no secrets).
// Run it with tsx (the workspace packages are TypeScript sources):  pnpm --filter @stackopolis/app mock
// Prints "READY <port>" when it listens. Auth is the fake bearer token the app's fake auth sends: "Bearer fake.<userId>".
//
// Dev-only routes (never in the real backend), all under /__mock/:
//   GET  /__mock/state                     what is loaded, and the clock offset
//   POST /__mock/grant-pro        {userId} give a user Stackopolis Pro (the entitlement a purchase would create)
//   POST /__mock/revoke-pro       {userId} back to the free plan
//   POST /__mock/grant-team-plan           give every team a plan with seats (billing does this for real)
//   POST /__mock/ai-refusal       {count?} the next AI calls are refused by the model (to see the fallback screens)
//   POST /__mock/ai-error         {count?} the next AI calls fail as if the model were down
//   POST /__mock/offset           {days}   move the server's "today" by whole days (the app still uses the device clock)
//   POST /__mock/reset                     forget everything and re-seed
import http from 'node:http';
import { LlmError, FakeLlmClient, jsonResponse, refusalResponse } from '@stackopolis/ai';
import type { LlmRequest, LlmResponse } from '@stackopolis/ai';
import {
  DbEntitlementProvider,
  InMemoryDb,
  InMemoryIncidentRepository,
  InMemoryLeagueRepository,
  InMemoryRepository,
  MemoryInterviewSessionRepository,
  MemoryQuotaRepository,
  createAiRequestHandler,
  createApiRequestHandler,
  createCommunityHandler,
  leagueWeekStart,
} from '@stackopolis/api';

const PORT = Number(process.env.MOCK_PORT ?? process.env.PORT ?? 8787);
/** Loopback by default. `demo:native` sets MOCK_HOST=0.0.0.0 so a phone on the same Wi-Fi can reach it. */
const HOST = process.env.MOCK_HOST ?? '127.0.0.1';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
};
const DAY = 86_400_000;
const DOORS = ['clarify', 'estimate', 'contract', 'data', 'sketch', 'deep_dive', 'stress_test'] as const;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);

// ---- Seed people ----
const PEOPLE = {
  maya: { id: uuid(101), name: 'Maya', code: 'DEMOMAYA' },
  noor: { id: uuid(102), name: 'Noor', code: 'DEMONOOR' },
  ada: { id: uuid(201), name: 'Ada' },
  bo: { id: uuid(202), name: 'Bo' },
  cy: { id: uuid(203), name: 'Cy' },
};
const LEAGUE_MATES: [string, string, number][] = [
  ['lg-ada', 'Ada', 410],
  ['lg-bo', 'Bo', 330],
  ['lg-cy', 'Cy', 255],
  ['lg-dee', 'Dee', 180],
  ['lg-eli', 'Eli', 120],
  ['lg-fay', 'Fay', 75],
  ['lg-gus', 'Gus', 40],
  ['lg-hana', 'Hana', 10],
];

const node = (id: string, kind: 'client' | 'server' | 'database' | 'cache', plain: string, real: string, capacityRps: number, baseLatencyMs: number) =>
  kind === 'cache' ? { id, kind, plainName: plain, realName: real, capacityRps, baseLatencyMs, hitRatioTarget: 0.8, warmupTauSec: 5 } : { id, kind, plainName: plain, realName: real, capacityRps, baseLatencyMs };
const CLIENT = node('client', 'client', 'Customers', 'Clients', 1e9, 0);
const DESIGNS = {
  twoRoom: { nodes: [CLIENT, node('kitchen', 'server', 'Kitchen', 'Server', 120, 20), node('storeroom', 'database', 'Storeroom', 'Database', 80, 40)], edges: [{ from: 'client', to: 'kitchen' }, { from: 'kitchen', to: 'storeroom' }] },
  shelf: {
    nodes: [CLIENT, node('kitchen', 'server', 'Kitchen', 'Server', 120, 20), node('shelf', 'cache', 'Ready shelf', 'Cache', 2000, 2), node('storeroom', 'database', 'Storeroom', 'Database', 80, 40)],
    edges: [{ from: 'client', to: 'kitchen' }, { from: 'kitchen', to: 'shelf' }, { from: 'shelf', to: 'storeroom' }],
  },
};

// ---- The canned model: valid, plausible structured output for every AI call type ----
const lastText = (req: LlmRequest): string => {
  const m = req.messages[req.messages.length - 1];
  return !m ? '' : typeof m.content === 'string' ? m.content : m.content.map((b) => b.text).join('\n');
};
const DOOR_QUESTIONS: Record<(typeof DOORS)[number], string> = {
  clarify: 'Good. What scale should we plan for, and what must never break?',
  estimate: 'Nice. Roughly how many requests per second at peak, and how much data per month?',
  contract: 'Makes sense. Which calls does the service offer, and what happens if a client retries one?',
  data: 'Fair. What do you store, and how will it be looked up most often?',
  sketch: 'Okay. Sketch the main boxes and arrows for the busiest request.',
  deep_dive: 'Good picture. Pick the hardest part and tell me how it really works.',
  stress_test: 'Last door. What breaks first at ten times the traffic, and how would you notice?',
};
const SCORES = [3, 2, 2, 2, 2, 1, 1];

export function cannedModel(req: LlmRequest): LlmResponse {
  if (req.route === 'teachPip') {
    return jsonResponse({
      score: 0.8,
      rubric: [
        { criterion: 'core_idea', met: true, note: 'You said what it is and why it exists.' },
        { criterion: 'must_mention_points', met: true, note: 'The key points are there.' },
        { criterion: 'no_misconceptions', met: true, note: 'Nothing wrong.' },
        { criterion: 'precise_terms', met: false, note: 'Name the real term once, for example latency.' },
        { criterion: 'own_words', met: true, note: 'This reads like your own explanation.' },
      ],
      misconception: null,
      feedback: 'Pip understood that. You explained the idea in plain words and covered the main points. Next time, say the real term out loud as well.',
      followUp: 'What would change if ten times as many people showed up at once?',
    });
  }
  if (req.route === 'hint') {
    return jsonResponse({ hint: 'Look at where the slow orders wait. A ready shelf (a cache) between the kitchen and the storeroom could answer repeat orders without the long trip.' });
  }
  if (req.route === 'interviewTurn') {
    const text = lastText(req);
    const door = (/\((clarify|estimate|contract|data|sketch|deep_dive|stress_test)\)/.exec(text)?.[1] ?? 'clarify') as (typeof DOORS)[number];
    const turns = Number(/candidate turns so far: (\d+)/.exec(text)?.[1] ?? '1');
    // Every second answer finishes the door, so a whole interview takes fourteen answers and a short one still scores.
    const doorComplete = turns % 2 === 0;
    const next = DOORS[Math.min(DOORS.indexOf(door) + 1, DOORS.length - 1)]!;
    const reply = doorComplete ? (door === 'stress_test' ? 'That covers all seven doors. Thank you. Your scorecard is ready.' : DOOR_QUESTIONS[next]) : 'Good start. Can you be more specific, and give one number or one example?';
    return jsonResponse({ reply, door, doorComplete, flags: [] });
  }
  // interviewFinish
  return jsonResponse({
    scores: Object.fromEntries(DOORS.map((d, i) => [d, { score: SCORES[i]!, note: `Mock note for ${d.replace('_', ' ')}.` }])),
    strengths: ['You asked about scale before designing.', 'You explained the busiest request path clearly.'],
    gaps: ['Say what happens when the database is lost.', 'Give a number for peak requests per second.'],
    readiness: 0.64,
  });
}

// ---- One world: every repository, handler and the seed ----
interface World {
  handle(req: Request): Promise<Response>;
  llm: FakeLlmClient;
  db: InMemoryDb;
  setOffset(days: number): Promise<void>;
  offsetDays(): number;
  grantPro(userId: string, on: boolean): Promise<void>;
  grantTeamPlan(): Promise<number>;
  userCount(): number;
}

async function createWorld(): Promise<World> {
  let offsetMs = 0;
  const now = () => Date.now() + offsetMs;
  const repo = new InMemoryRepository();
  const league = new InMemoryLeagueRepository();
  const incidents = new InMemoryIncidentRepository();
  const db = new InMemoryDb();
  const llm = new FakeLlmClient([], cannedModel);
  const deletedUsers = new Set<string>();
  let players = 0;

  // Today's Daily Incident, with a few other players already on the leaderboard (their stored graphs are only ranked).
  const seedDaily = async () => {
    const stub = { nodes: [CLIENT], edges: [] } as never;
    for (let d = -2; d <= 2; d++) {
      const date = day(now() + d * DAY);
      if (incidents.incidents.has(date)) continue;
      incidents.incidents.set(date, {
        date,
        seed: 4242 + d,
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
      for (const [id, name, stars, cost, p99] of [
        ['mock-ada', 'Ada', 3, 9000, 40],
        ['mock-bo', 'Bo', 2, 3000, 90],
        ['mock-cy', 'Cy', 1, 100, 150],
      ] as const) {
        incidents.names.set(id, name);
        await incidents.saveSubmission({ userId: id, date, graph: stub, claimed: { stars, costPerMonth: cost, p99Ms: p99 }, stars, costPerMonth: cost, p99Ms: p99, errorRate: 0, attempts: 1 });
      }
    }
  };

  // A league cohort of eight other players; whoever opts in joins it.
  const seedLeague = async () => {
    const week = leagueWeekStart(now());
    for (const [id, name] of LEAGUE_MATES) {
      league.players.set(id, 1);
      league.names.set(id, name);
    }
    if (!(await league.getMembership('lg-ada', week))) {
      await league.createCohort(week, 1, await league.nextCohortNo(week, 1), LEAGUE_MATES.map(([id]) => id));
    }
    for (const [id, , xp] of LEAGUE_MATES) await league.setWeeklyXp(id, week, xp);
  };

  // People other than the player, and one open seasonal event with a leaderboard.
  const seedCommunity = async () => {
    const t = now();
    for (const p of Object.values(PEOPLE)) await db.insert('profiles', { user_id: p.id, display_name: p.name });
    for (const p of [PEOPLE.maya, PEOPLE.noor]) await db.insert('social_profiles', { user_id: p.id, friend_code: p.code, is_minor: false, created_at: iso(t) });
    await db.insert('seasonal_events', {
      id: 'winter-rush',
      name: 'Winter Rush',
      starts_at: iso(t - DAY),
      ends_at: iso(t + 3 * DAY),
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
    for (const [p, stars, cost, p99] of [
      [PEOPLE.ada, 3, 9000, 40],
      [PEOPLE.bo, 2, 3000, 90],
      [PEOPLE.cy, 1, 100, 150],
    ] as const) {
      await db.insert('seasonal_event_entries', { event_id: 'winter-rush', user_id: p.id, joined_at: iso(t), graph: { nodes: [CLIENT], edges: [] }, stars, cost_per_month: cost, p99_ms: p99, error_rate: 0, attempts: 1, updated_at: iso(t) });
    }
    // Two designs shared by Maya and Noor, reachable by link: /shared/<token>.
    for (const [owner, title, token, graph, sim] of [
      [PEOPLE.maya, 'Maya: two-room town', 'demo-shared-design-maya-0001', DESIGNS.twoRoom, { passed: true, stars: 1, costPerMonth: 100, p99Ms: 150, errorRate: 0 }],
      [PEOPLE.noor, 'Noor: ready shelf', 'demo-shared-design-noor-0002', DESIGNS.shelf, { passed: true, stars: 3, costPerMonth: 160, p99Ms: 40, errorRate: 0 }],
    ] as const) {
      await db.insert('blueprints', { id: uuid(owner === PEOPLE.maya ? 301 : 302), user_id: owner.id, title, origin: 'sandbox', level_id: null, graph, sim_summary: sim, share_token: token, shared_at: iso(t - DAY), remix_of: null, remixed_from_name: null, hidden: false, mod_decision: null, created_at: iso(t - DAY), updated_at: iso(t - DAY) });
    }
  };

  // First time a user shows up: a name, two designs in their gallery, Maya as a friend and a request from Noor.
  const welcome = async (userId: string) => {
    const t = now();
    await db.insert('profiles', { user_id: userId, display_name: `Player ${++players}` });
    await db.insert('blueprints', { id: crypto.randomUUID(), user_id: userId, title: 'Starter lunch town', origin: 'sandbox', level_id: null, graph: DESIGNS.twoRoom, sim_summary: { passed: true, stars: 1, costPerMonth: 100, p99Ms: 150, errorRate: 0 }, share_token: null, shared_at: null, remix_of: null, remixed_from_name: null, hidden: false, mod_decision: null, created_at: iso(t - 2 * DAY), updated_at: iso(t - 2 * DAY) });
    await db.insert('blueprints', { id: crypto.randomUUID(), user_id: userId, title: 'Lunch town with a ready shelf', origin: 'sandbox', level_id: null, graph: DESIGNS.shelf, sim_summary: { passed: true, stars: 3, costPerMonth: 160, p99Ms: 40, errorRate: 0 }, share_token: null, shared_at: null, remix_of: null, remixed_from_name: null, hidden: false, mod_decision: null, created_at: iso(t - DAY), updated_at: iso(t - DAY) });
    await db.insert('friendships', { id: crypto.randomUUID(), requester_id: PEOPLE.maya.id, addressee_id: userId, status: 'accepted', created_at: iso(t - DAY) });
    await db.insert('friendships', { id: crypto.randomUUID(), requester_id: PEOPLE.noor.id, addressee_id: userId, status: 'pending', created_at: iso(t) });
  };

  const authenticate = async (authorization: string | null): Promise<string | null> => {
    const m = /^Bearer fake\.(.+)$/.exec(authorization ?? '');
    if (!m) return null;
    const id = m[1]!;
    if (deletedUsers.has(id)) return null;
    if ((await db.select('profiles', { user_id: id })).length === 0) await welcome(id);
    return id;
  };

  await seedDaily();
  await seedLeague();
  await seedCommunity();

  const community = createCommunityHandler({
    db,
    events: repo,
    now,
    authenticate,
    async deleteAuthUser(id) {
      deletedUsers.add(id);
    },
  });
  const api = createApiRequestHandler({ repo, league, incidents, now, authenticate, community });
  const ai = createAiRequestHandler({
    authenticate,
    now,
    llm,
    quota: new MemoryQuotaRepository(),
    sessions: new MemoryInterviewSessionRepository(),
    entitlements: new DbEntitlementProvider(db),
    sleep: async () => {},
    log: () => {},
  });

  return {
    llm,
    db,
    handle: (req) => (/\/ai\/(teach-pip|hint|interview)$/.test(new URL(req.url).pathname) ? ai(req) : api(req)),
    async setOffset(days) {
      offsetMs = Math.round(days) * DAY;
      await seedDaily();
      await seedLeague();
    },
    offsetDays: () => offsetMs / DAY,
    async grantPro(userId, on) {
      await db.upsert('entitlements', { user_id: userId, plan: on ? 'pro' : 'free', source: on ? 'stripe' : null, expires_at: null, provider_event_at: iso(Date.now()), updated_at: iso(Date.now()) }, ['user_id']);
    },
    async grantTeamPlan() {
      const orgs = await db.select('orgs');
      for (const org of orgs) await db.update('orgs', { id: org.id }, { seats: 5, plan_expires_at: iso(now() + 365 * DAY) });
      return orgs.length;
    },
    userCount: () => players,
  };
}

const json = (res: http.ServerResponse, status: number, body: unknown) => res.writeHead(status, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify(body));

async function main(): Promise<void> {
  let world = await createWorld();

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, CORS).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = Buffer.concat(chunks);
      const path = new URL(req.url ?? '/', 'http://x').pathname;

      if (path.startsWith('/__mock/')) {
        const input = (body.length ? JSON.parse(body.toString('utf8')) : {}) as { userId?: string; count?: number; days?: number };
        const route = path.slice('/__mock/'.length);
        if (route === 'state') return json(res, 200, { ok: true, offsetDays: world.offsetDays(), users: world.userCount() });
        if (route === 'reset') {
          world = await createWorld();
          return json(res, 200, { ok: true });
        }
        if (route === 'grant-pro' || route === 'revoke-pro') {
          if (!input.userId) return json(res, 400, { error: 'userId is required' });
          await world.grantPro(input.userId, route === 'grant-pro');
          return json(res, 200, { ok: true });
        }
        if (route === 'grant-team-plan') return json(res, 200, { ok: true, teams: await world.grantTeamPlan() });
        if (route === 'ai-refusal' || route === 'ai-error') {
          const n = Math.max(1, Math.min(20, input.count ?? 1));
          for (let i = 0; i < n; i++) world.llm.push(route === 'ai-refusal' ? refusalResponse() : new LlmError('mock model is down', 'server', 500));
          return json(res, 200, { ok: true, queued: n });
        }
        if (route === 'offset') {
          await world.setOffset(Number(input.days ?? 0));
          return json(res, 200, { ok: true, offsetDays: world.offsetDays() });
        }
        return json(res, 404, { error: 'unknown mock route' });
      }

      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const request = new Request(`http://x${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: hasBody && body.length ? body : undefined });
      const out = await world.handle(request);
      const retry = out.headers.get('retry-after');
      res.writeHead(out.status, { ...CORS, 'content-type': 'application/json', ...(retry ? { 'retry-after': retry } : {}) }).end(await out.text());
    } catch (e) {
      console.error('mock server error', e instanceof Error ? e.message : e);
      json(res, 500, { error: 'mock server error' });
    }
  });

  server.listen(PORT, HOST, () => console.log(`READY ${PORT}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
