import { handlePull } from './pull';
import { handleSync } from './sync';
import type { EventRepository } from './types';

export interface HttpDeps {
  /** Verify the bearer token and return the user id, or null. */
  authenticate(authorization: string | null): Promise<string | null>;
  repo: EventRepository;
  now(): number;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * Web-standard Request -> Response, usable from any fetch-style runtime (Node 18+, Cloud Run).
 * POST .../sync uploads events; GET .../sync/events?after=&limit= downloads them.
 */
export function createSyncRequestHandler(deps: HttpDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    const url = new URL(req.url);
    const isPull = req.method === 'GET' && /\/events\/?$/.test(url.pathname);
    if (req.method !== 'POST' && !isPull) return json(405, { error: 'POST /sync or GET /sync/events only' });
    const userId = await deps.authenticate(req.headers.get('authorization'));
    if (!userId) return json(401, { error: 'unauthorized' });
    if (isPull) {
      const res = await handlePull({
        userId,
        after: url.searchParams.get('after'),
        limit: url.searchParams.get('limit'),
        repo: deps.repo,
        now: deps.now(),
      });
      return json(res.status, res.body);
    }
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json(400, { error: 'invalid JSON' });
    }
    const res = await handleSync({ userId, body, repo: deps.repo, now: deps.now() });
    return json(res.status, res.body);
  };
}
