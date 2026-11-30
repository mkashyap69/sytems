// Supabase Edge Function (Deno): mounts the shared router (see ../_shared/app.ts and services/api/src/app-handler.ts).
import { serve, serveApi } from '../_shared/app.ts';

serve(serveApi);
