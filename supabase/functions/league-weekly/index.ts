// Supabase scheduled function: settle last week's leagues and place everyone for the new week.
// Schedule every Monday at 12:30 UTC (after every timezone has finished its Sunday); see supabase/README.md.
// Guarded by a shared secret so only the scheduler can call it. Idempotent: a second run changes nothing.
import { runLeagueWeekly } from '@stackopolis/api';
import { env, eventRepo, leagueRepo, serve } from '../_shared/app.ts';

serve(async (req: Request): Promise<Response> => {
  const secret = env('CRON_SECRET');
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } });
  }
  const result = await runLeagueWeekly({ league: leagueRepo, events: eventRepo, now: Date.now() });
  return new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json' } });
});
