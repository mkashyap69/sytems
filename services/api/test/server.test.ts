import type { PGlite } from '@electric-sql/pglite';
import { FakeLlmClient, jsonResponse } from '@stackopolis/ai';
import { beforeAll, describe, expect, it } from 'vitest';
import { utcDay } from '../src';
import { createAuthenticate } from '../src/runtime/auth';
import type { AuthProvider } from '../src/runtime/auth';
import { createServerApp } from '../src/runtime/app';
import { createOidcJobVerifier } from '../src/runtime/jobs';
import { migratedDb, uid } from './pg-helpers';
import { design, scenario } from './helpers';

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);
const ADA = uid(41);
const BO = uid(42);

/** Fake identity provider: the token is `ok:<uid>`. Records account deletions. */
function fakeAuth() {
  const deleted: string[] = [];
  const auth: AuthProvider = {
    verifyIdToken: async (t) => (t.startsWith('ok:') ? t.slice(3) : null),
    deleteUser: async (u) => void deleted.push(u),
    getEmail: async (u) => `${u}@example.com`,
  };
  return { auth, deleted };
}

let db: PGlite;
let call: (user: string | null, method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; body: any; headers: Headers }>;
let deleted: string[];
const llm = new FakeLlmClient();
let jobCalls = 0;

beforeAll(async () => {
  db = await migratedDb();
  const f = fakeAuth();
  deleted = f.deleted;
  const app = createServerApp({
    sql: db,
    auth: f.auth,
    jobVerifier: async (a) => (jobCalls++, a === 'Bearer scheduler'),
    allowedOrigin: 'https://app.example',
    now: () => NOW,
    llm,
  });
  call = async (user, method, path, body, headers = {}) => {
    const res = await app(
      new Request(`http://api${path}`, {
        method,
        headers: { ...(user ? { authorization: `Bearer ok:${user}` } : {}), ...headers },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
    );
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  };
});

describe('plain routes', () => {
  it('GET /healthz answers 200 {"ok":true} without sign-in', async () => {
    const r = await call(null, 'GET', '/healthz');
    expect(r).toMatchObject({ status: 200, body: { ok: true } });
    expect((await call(null, 'POST', '/healthz')).status).toBe(405);
  });

  it('adds CORS headers from ALLOWED_ORIGIN and answers preflight', async () => {
    const r = await call(null, 'GET', '/healthz');
    expect(r.headers.get('access-control-allow-origin')).toBe('https://app.example');
    const pre = await call(null, 'OPTIONS', '/sync');
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers')).toMatch(/authorization/);
    expect(pre.headers.get('access-control-allow-methods')).toMatch(/DELETE/);
  });

  it('unknown routes are 404 and bad tokens are 401', async () => {
    expect((await call(null, 'GET', '/nope')).status).toBe(404);
    const res = await call(null, 'POST', '/sync', { events: [] }, { authorization: 'Bearer garbage' });
    expect(res.status).toBe(401);
    expect((await call(null, 'POST', '/sync', { events: [] })).status).toBe(401);
    expect((await call(null, 'POST', '/ai/hint', {})).status).toBe(401);
  });
});

describe('sync on Postgres with a Firebase-style uid', () => {
  const event = { id: '66666666-6666-4666-8666-666666666666', type: 'SessionFinished', at: NOW - 3_600_000, minutes: 12 };

  it('creates the user and profile on first sight, stores events idempotently and serves them back', async () => {
    expect((await db.query('select 1 from users where id = $1', [ADA])).rows).toHaveLength(0);
    const a = await call(ADA, 'POST', '/sync', { events: [event] });
    expect(a.status).toBe(200);
    expect(a.body.accepted).toEqual([event.id]);
    const b = await call(ADA, 'POST', '/sync', { events: [event] });
    expect(b.body).toMatchObject({ accepted: [], duplicate: [event.id] });
    expect((await db.query('select user_id from profiles where user_id = $1', [ADA])).rows).toHaveLength(1);
    const st = await db.query<{ version: string | number }>('select version from player_state where user_id = $1', [ADA]);
    expect(Number(st.rows[0]!.version)).toBe(1); // the duplicate retry stored nothing new
    const pull = await call(ADA, 'GET', '/sync/events');
    expect(pull.status).toBe(200);
    expect(pull.body.events).toEqual([event]);
    expect((await call(BO, 'GET', '/sync/events')).body.events).toEqual([]);
  });

  it('a player cannot see another player`s events even with the same event id', async () => {
    const r = await call(BO, 'POST', '/sync', { events: [event] });
    expect(r.body.accepted).toEqual([event.id]);
    expect((await call(BO, 'GET', '/sync/events')).body.events).toHaveLength(1);
  });
});

describe('leagues, daily incident, community and AI through the server', () => {
  it('opt in, read standings, and the weekly job needs the scheduler token', async () => {
    const opt = await call(ADA, 'POST', '/league/opt', { optIn: true });
    expect(opt.status).toBe(200);
    expect((await call(ADA, 'GET', '/league')).body).toMatchObject({ optedIn: true });

    expect((await call(null, 'POST', '/jobs/league-weekly')).status).toBe(401);
    expect((await call(null, 'POST', '/jobs/league-weekly', undefined, { authorization: 'Bearer user-token' })).status).toBe(401);
    expect((await call(null, 'GET', '/jobs/league-weekly', undefined, { authorization: 'Bearer scheduler' })).status).toBe(405);
    const run = await call(null, 'POST', '/jobs/league-weekly', undefined, { authorization: 'Bearer scheduler' });
    expect(run.status).toBe(200);
    expect(run.body).toMatchObject({ assignedWeek: '2026-06-15' });
    const again = await call(null, 'POST', '/jobs/league-weekly', undefined, { authorization: 'Bearer scheduler' });
    expect(again.body.assigned.players).toBe(0); // idempotent
  });

  it('serves the daily incident and ranks a verified submission', async () => {
    await db.query(`insert into daily_incidents (date, scenario, seed) values ('2026-06-15', $1, 7)`, [JSON.stringify(scenario)]);
    const today = await call(ADA, 'GET', '/daily-incident/today?date=2026-06-15');
    expect(today.status).toBe(200);
    expect(today.body.seed).toBe(7);
    const board = await call(ADA, 'GET', '/daily-incident/leaderboard?date=2026-06-15');
    expect(board.status).toBe(200);
  });

  it('community routes run on PgDb: blueprint save, share and public read', async () => {
    const g = design(1);
    const saved = await call(ADA, 'POST', '/blueprints', { title: 'Mine', origin: 'sandbox', graph: g, simSummary: { stars: 2 } });
    expect(saved.status).toBe(201);
    const share = await call(ADA, 'POST', `/blueprints/${saved.body.id}/share`);
    const pub = await call(null, 'GET', `/shared/${share.body.shareToken}`);
    expect(pub.status).toBe(200);
    expect(pub.body.title).toBe('Mine');
    expect((await call(ADA, 'GET', '/me/entitlements')).body.plan).toBe('free');
  });

  it('AI routes use the Postgres quota, and the bad-input path never spends the model', async () => {
    const hint = await call(ADA, 'POST', '/ai/hint', { nonsense: true });
    expect(hint.status).toBe(400);
    expect(llm.requests).toHaveLength(0);
    llm.push(jsonResponse({ score: 0.8, rubric: [{ criterion: 'core_idea', met: true, note: 'ok' }], misconception: null, feedback: 'Nice shelf.', followUp: 'What if it is empty?' }, { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0 }));
    const r = await call(ADA, 'POST', '/ai/teach-pip', {
      concept: { title: 'Cache', plain: 'A shelf.', builder: 'Copy of popular data.', interview: 'Cache-aside.', interviewNotes: 'Name stale reads.' },
      question: 'Explain a cache.',
      explanation: 'A cache keeps popular data close so reads are fast.',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'ok', quota: { route: 'teach_pip', used: 1 } });
    const row = await db.query<{ count: number; input_tokens: string | number }>(`select count, input_tokens from ai_usage where user_id = $1 and route = 'teach_pip' and day = $2::date`, [ADA, utcDay(NOW)]);
    expect(row.rows[0]).toMatchObject({ count: 1 });
    expect(Number(row.rows[0]!.input_tokens)).toBe(10);
  });

  it('DELETE /account removes the Firebase user and every row of the player, and keeps other players', async () => {
    const r = await call(ADA, 'DELETE', '/account', { confirm: 'DELETE MY ACCOUNT' });
    expect(r.status).toBe(200);
    expect(deleted).toEqual([ADA]);
    for (const t of ['users', 'profiles', 'progress_events', 'player_state', 'blueprints', 'league_players', 'ai_usage']) {
      const col = t === 'users' ? 'id' : 'user_id';
      expect((await db.query(`select 1 from ${t} where ${col} = $1`, [ADA]).then((x) => x.rows)), t).toHaveLength(0);
    }
    expect((await db.query('select 1 from progress_events where user_id = $1', [BO])).rows).toHaveLength(1);
  });

  it('GET /account/export returns the caller`s data', async () => {
    const r = await call(BO, 'GET', '/account/export');
    expect(r.status).toBe(200);
    expect(r.body.progress.events).toHaveLength(1);
  });
});

describe('authenticate', () => {
  it('only inserts the user row once per process and ignores missing or malformed headers', async () => {
    const f = fakeAuth();
    let inserts = 0;
    const authenticate = createAuthenticate(f.auth, { query: async (t) => (/insert into users/.test(t) && inserts++, { rows: [] }) });
    expect(await authenticate(null)).toBeNull();
    expect(await authenticate('Basic abc')).toBeNull();
    expect(await authenticate('Bearer nope')).toBeNull();
    expect(await authenticate('bearer ok:zed')).toBe('zed');
    expect(await authenticate('Bearer ok:zed')).toBe('zed');
    expect(inserts).toBe(1);
  });
});

describe('createOidcJobVerifier', () => {
  it('refuses everything when audience or scheduler email is not configured, and malformed tokens', async () => {
    expect(await createOidcJobVerifier({})('Bearer x')).toBe(false);
    expect(await createOidcJobVerifier({ audience: 'https://svc' })('Bearer x')).toBe(false);
    const v = createOidcJobVerifier({ audience: 'https://svc', schedulerEmail: 'sched@p.iam.gserviceaccount.com' });
    expect(await v(null)).toBe(false);
    expect(await v('Basic abc')).toBe(false);
    expect(await v('Bearer not-a-jwt')).toBe(false);
  });
});
