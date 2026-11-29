# Supabase

Phase 1 backend: `profiles`, `progress_events` (append-only, id = client idempotency key) and `player_state` (server-derived cache), all with Row-Level Security.

## Local development
1. Install the Supabase CLI and Docker.
2. `supabase start` (from the repo root; uses `supabase/`).
3. `supabase db reset` applies `migrations/` then `seed.sql`.
4. Serve the sync function (see `services/api`) with `supabase functions serve`.

## Applying migrations
- Local: `supabase db reset` (or `supabase migration up`).
- Hosted: `supabase link --project-ref <ref>` then `supabase db push`. CI runs this on main.

## Rules
- Never add update or delete policies to `progress_events`.
- `player_state` is written only by the service role (the sync function).
- The SQL is tested against PGlite in `services/api/test/sql.test.ts` with a minimal `auth` stub.
