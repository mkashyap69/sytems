// Shared wiring for the edge functions (sync, league, daily-incident, league-weekly). Not run in CI.
// Imports resolve through each function's deno.json import map.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  SupabaseIncidentRepository,
  SupabaseLeagueRepository,
  SupabaseRepository,
  createApiRequestHandler,
} from '@stackopolis/api';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

export const serve = (handler: (req: Request) => Response | Promise<Response>): void => Deno.serve(handler);
export const env = (name: string): string | undefined => Deno.env.get(name);

const url = Deno.env.get('SUPABASE_URL');
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!url || !serviceKey) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');

// Service role: bypasses RLS, so every handler must use the user id from the verified token only.
export const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
export const eventRepo = new SupabaseRepository(admin);
export const leagueRepo = new SupabaseLeagueRepository(admin);

const handle = createApiRequestHandler({
  repo: eventRepo,
  league: leagueRepo,
  incidents: new SupabaseIncidentRepository(admin),
  now: () => Date.now(),
  async authenticate(authorization: string | null): Promise<string | null> {
    const jwt = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1];
    if (!jwt) return null;
    const { data, error } = await admin.auth.getUser(jwt);
    return error || !data.user ? null : data.user.id;
  },
});

const CORS: Record<string, string> = {
  'access-control-allow-origin': Deno.env.get('SYNC_ALLOWED_ORIGIN') ?? '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

export async function serveApi(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
}
