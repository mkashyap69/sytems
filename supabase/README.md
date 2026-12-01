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

## Phase 3 and 4: gallery, events, billing, social, teams, privacy

Migrations `20260501000000_phase3_blueprints_events_billing.sql` and `20260601000000_phase4_social_teams_privacy.sql`. Row-level security is on for every table; players can read only their own rows and write nothing directly (every write is by the service role through the handlers). Tables that mention other players (`friendships`, `guild_members`, `org_members`) hide the user id columns from players with column grants. Tested with PGlite in `services/api/test/sql-community.test.ts` (constraints, RLS, the guild size trigger under parallel joins, cascade and anonymise on user delete, and the real `SupabaseDb` adapter plus handlers against the SQL). Handler rules are tested in `services/api/test/community.test.ts`.

| Area | Tables |
|------|--------|
| Gallery and Sandbox | `blueprints` (origin `level` or `sandbox`, share token, remix credit by display name, moderation flags); public read function `get_shared_blueprint(token)` |
| Events | `seasonal_events` (id, name, starts_at, ends_at, rules, reward), `seasonal_event_entries` (best verified result per player) |
| Billing | `entitlements` (plan free or pro, source app_store, play, stripe or team, expires_at), `billing_events` (processed webhook ids) |
| Social | `social_profiles` (friend code, `is_minor` hook), `friendships`, `blocks`, `guilds`, `guild_members` |
| Reviews and moderation | `review_requests`, `design_reviews`, `reports`, `moderators` |
| Teams | `orgs` (seats and plan set by billing), `org_members`, `org_invites` (token and email stored as SHA-256 hashes) |

Edge functions. Each is the same router (`functions/_shared/app.ts`, logic in `services/api/src/community`), mounted by its first path segment, so deploy all of them:
`supabase functions deploy blueprints shared events me friends blocks guilds reviews reports moderation teams account webhooks`.
`shared` (public share links) and `webhooks` (signed by Stripe and RevenueCat) have `verify_jwt = false` in `config.toml`; all others keep JWT verification on.

| Route | Notes |
|-------|-------|
| `POST /blueprints`, `GET /blueprints`, `GET` and `DELETE /blueprints/:id` | Save (graph validated: at most 40 nodes, 160 edges, 60 KB), list mine, delete. Max 100 per player. |
| `POST /blueprints/:id/share`, `POST /blueprints/:id/unshare` | 192-bit random token; unsharing kills the link and closes open review requests |
| `GET /shared/:token` (no sign-in), `POST /shared/:token/remix` | Public read returns the design and author display name only. Remix copies it into my gallery with a display-name credit |
| `GET /events/active`, `POST /events/:id/join`, `POST /events/:id/submit`, `GET /events/:id/leaderboard` | Submit re-simulates with the event's scenario and seed (same `verifySubmission` and claim check as the Daily Incident) |
| `GET /me/entitlements` | Plan, source, expiry, per-feature flags, freeze cap |
| `POST /webhooks/stripe`, `POST /webhooks/revenuecat` | Signature verified, idempotent by event id, ignores older events |
| `GET /friends/code`, `POST /friends/requests {code}`, `GET /friends/requests`, `POST /friends/requests/:id/accept` or `decline`, `GET /friends`, `DELETE /friends/:id` | Friends list shows display name, weekly XP and streak only |
| `POST /blocks`, `GET /blocks`, `DELETE /blocks/:id` | Block by friendship id, review id or share token (never a user id) |
| `POST /guilds`, `POST /guilds/join {code}`, `GET /guilds/mine`, `POST /guilds/leave`, `DELETE /guilds/members/:memberId` | Max 30 members (enforced by a trigger), one guild per player, roles owner and member, weekly XP board |
| `POST /reviews/requests`, `GET /reviews/requests/open`, `GET /reviews/requests/mine`, `POST /reviews/requests/:id/reviews`, `POST /reviews/requests/:id/close` | Four criteria (clarity, scalability, reliability, cost) rated 1 to 5, plus 10 to 1000 characters of text |
| `POST /reports`, `GET /moderation/queue`, `POST /moderation/decisions` | Moderator endpoints answer 404 to everyone else |
| `POST /teams`, `GET /teams`, `POST /teams/:id/invites`, `GET /teams/:id/invites`, `DELETE /teams/:id/invites/:inviteId`, `POST /teams/invites/accept`, `GET /teams/:id/members`, `DELETE /teams/:id/members/:memberId`, `POST /teams/:id/members/:memberId/role`, `POST /teams/:id/leave`, `GET /teams/:id/progress` | Admin-only except create, list, accept and leave. Non-admins get 404 |
| `GET /account/export`, `DELETE /account {confirm: "DELETE MY ACCOUNT"}` | Export as JSON; delete wipes the player's rows |

### Gates (free versus pro)
The core path stays free forever. A subscription (or a team seat) unlocks: AI mock interviews (pro quotas in `QUOTA_TIERS`, through `DbEntitlementProvider`, which the `ai` function now uses), Expeditions, unlimited streak freezes (free players hold at most 2), and Sprint mode. `GET /me/entitlements` returns the flags; server code calls `requireFeature(db, userId, feature, now)` (402 `pro_required`) to enforce a gate. The Expedition and Sprint routes do not exist yet, so they are not enforced server-side yet; the free interview taste (1 start a day) is unchanged.

### Moderation rules
- Free text (blueprint titles, review text, review request notes, guild names, team names, report notes) is trimmed, length limited, and rejected if it holds a link, a bare domain or an email address, or a word from a small blocked list (leetspeak and spacing tolerant). Display names that fail the same filter are shown as "Anonymous citizen".
- Hooks in `CommunityDeps.hooks`: `canPostFreeText(userId)` (return false for minors; sharing and all public text then answers 422) and `extraTextCheck(text, kind)` for a classifier. `social_profiles.is_minor` is the column to drive it.
- `POST /reports` takes one report per player and target. The third distinct reporter hides the post (`AUTO_HIDE_AFTER_REPORTS = 3`, override with `autoHideAfter`); a hidden blueprint's link stops working.
- Moderators (rows in `moderators`, added by SQL: `insert into moderators (user_id) values ('<uuid>')`) see the queue and restore (visible again, never auto-hidden again) or remove (hidden for good, link dead).
- Blocks hide the blocked player's reviews, requests and shared blueprints from the blocker and stop friend requests both ways.
- No endpoint returns an email or another player's user id; other players appear as display names or opaque row ids.

### Secrets
- `STRIPE_WEBHOOK_SECRET`: the signing secret of the Stripe webhook endpoint (`whsec_...`). Point the endpoint at `<url>/functions/v1/webhooks/stripe` and send `customer.subscription.created`, `.updated` and `.deleted`. Create Checkout sessions with `subscription_data.metadata.user_id=<Supabase user id>`; for a team set `metadata.org_id=<org id>` instead (quantity becomes seats).
- `REVENUECAT_WEBHOOK_SECRET`: in RevenueCat set the webhook URL to `<url>/functions/v1/webhooks/revenuecat` and its Authorization header to this secret (or sign the body with HMAC-SHA256 in `X-RevenueCat-Signature`). Use the Supabase user id as the RevenueCat app user id.
- `supabase secrets set STRIPE_WEBHOOK_SECRET=... REVENUECAT_WEBHOOK_SECRET=...`. A webhook without its secret answers 503. No provider API keys are used.
- Team invite emails: wire `mailer` in `functions/_shared/app.ts` (not wired yet). Without it, `POST /teams/:id/invites` returns the one-time token to the admin who made the invite.

### Publishing an event and granting access by hand
- Event: `insert into seasonal_events (id, name, starts_at, ends_at, rules, reward) values ('black-friday-2026', 'Black Friday Rush', '2026-11-27', '2026-11-30', '{"kind":"sim","brief":"...","scenario":{"title":"...","brief":"...","sim":{...},"goals":[...]},"seed":1234,"minStars":1}', '{"bytes":100,"badge":"black-friday-2026"}')`. Reward granting is left to the client (a `FreezeEarned`-style event); the leaderboard reports `rewardEarned`.
- Team plan (until a Stripe org subscription does it): `update orgs set seats = 25, plan_expires_at = '2027-01-01' where id = '<org id>'`.

### Privacy
`GET /account/export` returns the player's rows, progress events and derived state as JSON. `DELETE /account` deletes their blueprints (with review requests and reports on them), friendships, blocks, guild seat (an owned guild passes to the longest-standing member or closes), entitlements, event entries and the rest, anonymises reviews they wrote (kept, shown as "Former citizen") and remix credits, then deletes the auth user, which removes progress events and the profile through the foreign keys. A last team admin with other members must hand over first (409 `transfer_admin`). Wire `deleteAuthUser` (done in `_shared/app.ts`). Rate limiting for these endpoints is not added yet.
