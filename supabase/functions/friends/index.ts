// Supabase Edge Function (Deno): /functions/v1/friends/... is served by the shared router (../_shared/app.ts, services/api/src/community).
import { serve, serveApi } from '../_shared/app.ts';

serve(serveApi);
