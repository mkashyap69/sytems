# Supabase

Phase 1 backend: `profiles`, `progress_events` (append-only, (user_id, id) = client idempotency key, per player) and `player_state` (server-derived cache), all with Row-Level Security.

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

## Phase 3: AI backend

Migration `20260301000000_phase3_ai.sql` adds `ai_usage` (per user, route and UTC day: calls plus input, output and cache-read tokens), `ai_entitlements` (optional tier and per-route overrides; empty until monetization), `ai_interview_sessions` (mock interviews, stored server-side) and three service-role-only functions (`ai_consume`, `ai_refund`, `ai_record_tokens`). `ai_consume` is a single upsert that only increments while `count < limit`, so parallel requests cannot pass the limit. Players can read their own rows and write nothing. Tested with PGlite in `services/api/test/sql-ai.test.ts`.

Edge function `ai` (`functions/ai`, wiring in `functions/_shared/ai-app.ts`, logic in `services/api/src/ai` and `packages/ai`):

| Route | Body | Notes |
|-------|------|-------|
| `POST /ai/teach-pip` | `{ concept, question, explanation }` | Structured grade: score, rubric, misconception, feedback, followUp |
| `POST /ai/hint` | `{ beat, graph, explainLines, level }` | One short hint, level 1 to 3 |
| `POST /ai/interview` | `{ action: "start", capstoneId }`, `{ action: "turn", sessionId, message }`, `{ action: "finish", sessionId }` | Wren, the Seven Doors; session kept on the server |

Responses: `200 {status:"ok", ...}`, `200 {status:"fallback", reason, message}` when the model refused, failed or is busy (show the model answer and checklist), `429 {error:"quota_exceeded", resetsAt, message}`, `413 input_too_long`, `400`, `401`, `404`, `409`.

Daily free-tier limits (UTC day, `services/api/src/ai/quota.ts`): Teach Pip 10, hints 20, interview starts 1, interview turns 40, scorecards 1. The `pro` tier and `ai_entitlements` rows raise them; the `EntitlementProvider` hook is where billing plugs in later. Model, effort and fallback per route live in `packages/ai/src/config.ts` (default `claude-opus-5-5`; grading high, interviewer medium, hints low).

### Secrets and deploy
1. `supabase secrets set ANTHROPIC_API_KEY=sk-ant-...` (the only new secret; never put it in the app or an `EXPO_PUBLIC_*` variable). Without it the function answers with the fallback message.
2. `supabase db push` to apply the migration.
3. `supabase functions deploy ai` (keep JWT verification on).
4. Watch spend: every call logs one JSON line `{ai: {route, outcome, usage, attempts}}` with `cacheReadTokens` (no player text), and `ai_usage` holds daily totals per user and route. Set a spend alert in the Anthropic console.

### Eval (costs real money)
The golden sets are in `packages/ai/golden` (15 Teach Pip, 5 hint, 3 interview scripts). From the repo root:
- `pnpm --filter @stackopolis/ai eval -- --dry-run` validates the sets and builds every prompt. Free, no key needed.
- `ANTHROPIC_API_KEY=... pnpm --filter @stackopolis/ai eval -- --confirm-cost` runs them against the real API and prints pass rate and token usage. It refuses to run without the key or without `--confirm-cost`.
- Options: `--set teach-pip|hint|interview`, `--limit N` (cases per set), `--min-pass-rate 0.8` (exit code 1 below it).
Run it before changing a prompt, a model or an effort setting, and keep the result with the change.
