// Wiring for the `ai` edge function. Not run in CI. The tested logic is in services/api/src/ai and packages/ai.
import Anthropic from '@anthropic-ai/sdk';
import { AnthropicLlmClient } from '@stackopolis/ai/anthropic';
import {
  DbEntitlementProvider,
  SupabaseEntitlementProvider,
  SupabaseInterviewSessionRepository,
  SupabaseQuotaRepository,
  createAiRequestHandler,
} from '@stackopolis/api';
import { LlmError } from '@stackopolis/ai';
import type { LlmClient } from '@stackopolis/ai';
import { admin, db, env, serve } from './app.ts';

export { serve };

// The key is a function secret. Never hardcode it, never send it to the app. Created on first use so a missing
// secret answers with the plain fallback (the app shows the model answer) instead of stopping the function from booting.
let client: LlmClient | null = null;
const llm: LlmClient = {
  async complete(req) {
    const apiKey = env('ANTHROPIC_API_KEY');
    if (!apiKey) throw new LlmError('ANTHROPIC_API_KEY is not set', 'auth');
    client ??= new AnthropicLlmClient(new Anthropic({ apiKey, maxRetries: 0 }));
    return client.complete(req);
  },
};

const handle = createAiRequestHandler({
  llm,
  now: () => Date.now(),
  quota: new SupabaseQuotaRepository(admin),
  sessions: new SupabaseInterviewSessionRepository(admin),
  // Pro (own subscription or a team seat) gets the pro quotas; ai_entitlements still overrides single routes.
  entitlements: new DbEntitlementProvider(db, new SupabaseEntitlementProvider(admin)),
  async authenticate(authorization: string | null): Promise<string | null> {
    const jwt = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1];
    if (!jwt) return null;
    const { data, error } = await admin.auth.getUser(jwt);
    return error || !data.user ? null : data.user.id;
  },
});

const CORS: Record<string, string> = {
  'access-control-allow-origin': env('SYNC_ALLOWED_ORIGIN') ?? '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};

export async function serveAi(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
}
