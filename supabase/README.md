# Supabase

Phase 1 backend: `profiles`, `progress_events` (append-only, id = client idempotency key) and `player_state` (server-derived cache), all with Row-Level Security.

## Local development
1. Install the Supabase CLI and Docker.
2. `supabase start` (from the repo root; uses `supabase/`).
3. `supabase db reset` applies `migrations/` then `seed.sql`.
4. Serve the sync function with `supabase functions serve sync` (code in `functions/sync/index.ts`, wrapping the tested handler in `services/api`).

## Applying migrations
- Local: `supabase db reset` (or `supabase migration up`).
- Hosted: `supabase link --project-ref <ref>` then `supabase db push`. CI runs this on main.

## Rules
- Never add update or delete policies to `progress_events`.
- `player_state` is written only by the service role (the sync function).
- The SQL is tested against PGlite in `services/api/test/sql.test.ts` with a minimal `auth` stub.

## Deploying the sync function
1. Create a project at supabase.com and note the project ref, the project URL and the anon key (Project Settings, API).
2. `supabase login`, then `supabase link --project-ref <ref>` and `supabase db push` to apply the migrations.
3. Auth settings (Dashboard, Authentication): turn on **Allow anonymous sign-ins** (guest play; `config.toml` has it on locally), add your web origin and the `stackopolis://` scheme to the redirect URLs (magic links come back there), and decide whether **Confirm email** is on. On, a guest upgrade finishes when the player opens the email link; off, it finishes at once.
4. `supabase functions deploy sync` (keep JWT verification on; the function also checks the token with `auth.getUser`).
5. Secrets: `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase into every function, so nothing is required. Optional: `supabase secrets set SYNC_ALLOWED_ORIGIN=https://your-web-origin` to replace the default `*` CORS origin. Never put the service-role key in the app or in any `EXPO_PUBLIC_*` variable.
6. In the app's build environment set `EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co` and `EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>`. The app posts to `<url>/functions/v1/sync` unless `EXPO_PUBLIC_SYNC_URL` points elsewhere.

Caveat: the function imports the repo's TypeScript (`services/api/src`) through `functions/sync/deno.json`, whose sources use extensionless imports, so it relies on Deno's `sloppy-imports`. This path has not been deployed yet. If the hosted bundler rejects it, bundle `services/api` to one file first (for example with esbuild) and import that file instead.

## Phase 2: leagues and Daily Incident

Migrations `20260201000000_phase2_leagues.sql` and `20260201000100_phase2_daily_incident.sql` add the league tables (`league_tiers`, `league_players`, `leagues`, `league_members`, `league_standings()`) and the incident tables (`daily_incidents`, `daily_incident_submissions`). Clients can only read; every write goes through the service role.

Edge functions (all mount the same router, `services/api/src/app-handler.ts`, via `functions/_shared/app.ts`):

| Function | Routes |
|----------|--------|
| `sync` | `POST /sync`, `GET /sync/events` |
| `league` | `GET /league`, `POST /league/opt` |
| `daily-incident` | `GET /daily-incident/today?date=`, `POST /daily-incident/submit`, `GET /daily-incident/leaderboard?date=` |
| `league-weekly` | scheduled; settles last week and assigns the new one |

Deploy: `supabase functions deploy sync league daily-incident league-weekly`, then `supabase secrets set CRON_SECRET=<random>`.

Weekly job: schedule a POST to `<url>/functions/v1/league-weekly` with `Authorization: Bearer <CRON_SECRET>` every Monday at 12:30 UTC (Supabase Dashboard, Integrations, Cron, or `pg_cron` with `pg_net`). It is idempotent, so a retry is safe. The league week rolls over at Monday 12:00 UTC.

Publishing an incident (service role or SQL editor):
`insert into daily_incidents (date, seed, scenario) values ('2026-06-01', 12345, '{"title":"...","brief":"...","sim":{...Scenario},"goals":[...Goal]}')`.
