// Supabase Edge Function (Deno): POST /functions/v1/sync (upload), GET /functions/v1/sync/events (download)
// Wires the tested handler in services/api to a service-role client. Not run in CI; see supabase/README.md.
import { createClient } from 'npm:@supabase/supabase-js@2';
// Mapped to services/api/src/index.ts in ./deno.json (the repo's own code, bundled at deploy time).
import { createSyncRequestHandler, SupabaseRepository } from '@stackopolis/api';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Response | Promise<Response>): void };

const url = Deno.env.get('SUPABASE_URL');
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!url || !serviceKey) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');

// Service role: bypasses RLS, so this function must verify the caller itself (authenticate below) and
// only ever read or write rows for the user id it got from the verified token.
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const handle = createSyncRequestHandler({
  repo: new SupabaseRepository(admin),
  now: () => Date.now(),
  async authenticate(authorization: string | null): Promise<string | null> {
    const jwt = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1];
    if (!jwt) return null;
    const { data, error } = await admin.auth.getUser(jwt);
    return error || !data.user ? null : data.user.id;
  },
});

// The web app calls this from another origin, so answer the browser's preflight and allow the headers it sends.
const CORS: Record<string, string> = {
  'access-control-allow-origin': Deno.env.get('SYNC_ALLOWED_ORIGIN') ?? '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
});
