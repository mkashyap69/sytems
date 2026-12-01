// Shared wiring for the edge functions (sync, league, daily-incident, league-weekly). Not run in CI.
// Imports resolve through each function's deno.json import map.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  SupabaseDb,
  SupabaseIncidentRepository,
  SupabaseLeagueRepository,
  SupabaseRepository,
  createApiRequestHandler,
  createCommunityHandler,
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

const authenticate = async (authorization: string | null): Promise<string | null> => {
  const jwt = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1];
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  return error || !data.user ? null : data.user.id;
};

export const db = new SupabaseDb(admin);

// Gallery, events, billing webhooks, friends, guilds, reviews, teams, account. Secrets come from `supabase secrets set`.
const community = createCommunityHandler({
  db,
  events: eventRepo,
  now: () => Date.now(),
  authenticate,
  stripeWebhookSecret: Deno.env.get('STRIPE_WEBHOOK_SECRET'),
  revenueCatWebhookSecret: Deno.env.get('REVENUECAT_WEBHOOK_SECRET'),
  async deleteAuthUser(userId: string): Promise<void> {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new Error(`deleteUser: ${error.message}`);
  },
  async userEmail(userId: string): Promise<string | null> {
    const { data } = await admin.auth.admin.getUserById(userId);
    return data.user?.email ?? null;
  },
  // mailer: not wired yet. Without it team invites return the token to the admin who made them.
});

const handle = createApiRequestHandler({
  community,
  repo: eventRepo,
  league: leagueRepo,
  incidents: new SupabaseIncidentRepository(admin),
  now: () => Date.now(),
  authenticate,
});

const CORS: Record<string, string> = {
  'access-control-allow-origin': Deno.env.get('SYNC_ALLOWED_ORIGIN') ?? '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
};

export async function serveApi(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
}
