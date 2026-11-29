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

/** Web-standard Request -> Response, usable from a Supabase Edge Function (Deno) or Node 18+. */
export function createSyncRequestHandler(deps: HttpDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method !== 'POST') return json(405, { error: 'POST only' });
    const userId = await deps.authenticate(req.headers.get('authorization'));
    if (!userId) return json(401, { error: 'unauthorized' });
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
