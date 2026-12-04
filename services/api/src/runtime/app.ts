import { AnthropicLlmClient } from '@stackopolis/ai/anthropic';
import { LlmError } from '@stackopolis/ai';
import type { LlmClient } from '@stackopolis/ai';
import { createAiRequestHandler } from '../ai/handler';
import { DbEntitlementProvider } from '../community/billing';
import { createCommunityHandler } from '../community/router';
import { createApiRequestHandler } from '../app-handler';
import { runLeagueWeekly } from '../league';
import { PgDb } from '../pg/db';
import { PgEntitlementProvider, PgInterviewSessionRepository, PgQuotaRepository } from '../pg/ai';
import { PgIncidentRepository, PgLeagueRepository } from '../pg/engagement';
import { PgEventRepository } from '../pg/event-repo';
import type { Sql } from '../pg/sql';
import { createAuthenticate } from './auth';
import type { AuthProvider } from './auth';
import type { JobVerifier } from './jobs';

export interface ServerAppOptions {
  sql: Sql;
  auth: AuthProvider;
  /** Verifies Cloud Scheduler calls to /jobs/*. */
  jobVerifier: JobVerifier;
  /** CORS origin of the web app. Default '*'. */
  allowedOrigin?: string;
  now?: () => number;
  /** Defaults to the Anthropic SDK, which reads ANTHROPIC_API_KEY; without the key the AI routes fall back. */
  llm?: LlmClient;
  stripeWebhookSecret?: string;
  revenueCatWebhookSecret?: string;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Created on first use, so a missing key answers with the plain fallback instead of stopping the server from booting. */
function lazyAnthropic(): LlmClient {
  let client: LlmClient | null = null;
  return {
    async complete(req) {
      if (!process.env.ANTHROPIC_API_KEY) throw new LlmError('ANTHROPIC_API_KEY is not set', 'auth');
      client ??= new AnthropicLlmClient();
      return client.complete(req);
    },
  };
}

/** The whole HTTP surface as one fetch-style handler: health, scheduler job, AI, community and core API routes. */
export function createServerApp(opts: ServerAppOptions): (req: Request) => Promise<Response> {
  const { sql, auth } = opts;
  const now = opts.now ?? (() => Date.now());
  const authenticate = createAuthenticate(auth, sql);

  const db = new PgDb(sql);
  const events = new PgEventRepository(sql);
  const league = new PgLeagueRepository(sql);

  const community = createCommunityHandler({
    db,
    events,
    now,
    authenticate,
    stripeWebhookSecret: opts.stripeWebhookSecret,
    revenueCatWebhookSecret: opts.revenueCatWebhookSecret,
    async deleteAuthUser(userId) {
      await auth.deleteUser(userId);
      // Cascades to every row of the player that the handler has not already removed.
      await sql.query('delete from users where id = $1', [userId]);
    },
    userEmail: (userId) => auth.getEmail(userId),
    // mailer: not wired yet. Without it team invites return the token to the admin who made them.
  });

  const api = createApiRequestHandler({ community, repo: events, league, incidents: new PgIncidentRepository(sql), now, authenticate });

  const ai = createAiRequestHandler({
    llm: opts.llm ?? lazyAnthropic(),
    now,
    quota: new PgQuotaRepository(sql),
    sessions: new PgInterviewSessionRepository(sql),
    // Pro (own subscription or a team seat) gets the pro quotas; ai_entitlements still overrides single routes.
    entitlements: new DbEntitlementProvider(db, new PgEntitlementProvider(sql)),
    authenticate,
  });

  const cors: Record<string, string> = {
    'access-control-allow-origin': opts.allowedOrigin || '*',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-max-age': '600',
    vary: 'origin',
  };

  async function route(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
    if (path === '/healthz') return req.method === 'GET' || req.method === 'HEAD' ? json(200, { ok: true }) : json(405, { error: 'GET only' });
    if (path === '/jobs/league-weekly') {
      if (req.method !== 'POST') return json(405, { error: 'POST only' });
      if (!(await opts.jobVerifier(req.headers.get('authorization')))) return json(401, { error: 'unauthorized' });
      return json(200, await runLeagueWeekly({ league, events, now: now() }));
    }
    if (/^\/ai\//.test(path)) return ai(req);
    return api(req);
  }

  return async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      res = await route(req);
    } catch (e) {
      console.error('request failed', e instanceof Error ? e.message : e);
      res = json(500, { error: 'server_error' });
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
