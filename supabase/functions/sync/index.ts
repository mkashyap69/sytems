// Supabase Edge Function (Deno): POST /functions/v1/sync (upload), GET /functions/v1/sync/events (download).
// Same router as the league and daily-incident functions (../_shared/app.ts). Not run in CI; see supabase/README.md.
import { serve, serveApi } from '../_shared/app.ts';

serve(serveApi);
