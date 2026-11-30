// Supabase Edge Function (Deno): POST /functions/v1/ai/teach-pip, /ai/hint and /ai/interview.
// Needs the secret ANTHROPIC_API_KEY (supabase secrets set ANTHROPIC_API_KEY=...). See supabase/README.md.
import { serve, serveAi } from '../_shared/ai-app.ts';

serve(serveAi);
