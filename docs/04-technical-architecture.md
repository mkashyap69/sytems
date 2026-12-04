# 04 · Technical Architecture

One TypeScript codebase that ships to **iOS, Android, and the Web**, with a deterministic simulation engine at its core and a content pipeline that guarantees coverage.

## 1. Stack decisions

| Layer | Choice | Why |
|-------|--------|-----|
| App framework | **Expo (React Native) + React Native Web** | One codebase for iOS, Android, and Web. Expo gives managed builds (EAS), over-the-air updates, and first-class web support. |
| Routing | **Expo Router** | File-based routing that works the same on native and web, with deep links and URLs for free. |
| Language | **TypeScript (strict)** everywhere | Shared types between app, engine, content, and backend. |
| 3D world rendering | **React Three Fiber** (three.js) via **expo-gl** on iOS/Android and WebGL on web | One React scene graph for the optional 3D view on all three platforms. Buildings are procedural blocks (shared materials, night palette), so most of the world needs no hand-made models. Instanced meshes for Pips and customers. **Validated in a Phase 0 spike** on a mid-range Android phone. |
| 3D characters & assets | **Blender → glTF 2.0** (skeletal animation clips), **Meshopt** geometry, **KTX2** textures | Block-built characters with swappable face textures for expressions. Few, small assets; clips match each character sheet's state list. |
| 2D views & UI effects | **React Native Skia** + **Reanimated** + **Gesture Handler** | The **Map view** (metro map of the live system; also the fallback for low-end devices, small screens and screen readers), the **Board view** (marker strokes that draw themselves, for the Interview Dojo), HUD effects and lesson illustrations. |
| UI character moments | **Rive** | Lightweight 2D character moments (map badges, dialogs) where a full 3D scene isn't needed. |
| Session audio | **expo-audio** | Optional rain and city ambience during the nightly session. |
| Client state | **Zustand** (game/UI state) + **TanStack Query** (server state) | Simple, fast, minimal boilerplate. |
| Local persistence | Storage adapter: **MMKV** on native, **IndexedDB** on web | Offline-first progress, content cache, and an outbox of unsynced events. |
| Backend (recommended) | **Google Cloud**: Cloud SQL (Postgres 16), Firebase Auth (anonymous and email link), one Node API on Cloud Run, Cloud Scheduler, Secret Manager, Firebase Hosting for the web app | Managed services that scale to zero except the database. Only the API talks to Postgres, so access control lives in the handlers, not in Row-Level Security. Setup guide: [08-gcp-setup.md](08-gcp-setup.md). |
| Backend (alternative) | Node (Hono/Fastify) + Postgres + Redis on a container host | More control, more ops work. See open questions in [Roadmap §6](05-roadmap.md#6-open-decisions). |
| AI | **Claude API** via server-side functions | Answer grading, mock interviewer, hints, content tooling. See §8. |
| Analytics & flags | **PostHog** | Funnels, retention, per-step drop-off, feature flags, A/B tests. |
| Crash/error reporting | **Sentry** | Native + web crash and error tracking. |
| Push notifications | **Expo Notifications** (native) + **Web Push** (PWA) | One reminder service, two delivery paths. |
| Payments (if any) | **RevenueCat** (mobile stores) + **Stripe** (web), one entitlement model | Store compliance on mobile, normal checkout on web. |
| Monorepo | **pnpm workspaces + Turborepo** | Shared packages, cached builds. |

## 2. Repository layout

```
sytems/
├── apps/
│   └── app/                    # Expo app → iOS, Android, Web
│       ├── app/                # Expo Router screens (city, path, lesson, canvas, boss, review, ...)
│       ├── features/           # feature modules (lesson-player, canvas, incidents, leagues, ...)
│       └── platform/           # storage, notifications, analytics adapters per platform
├── packages/
│   ├── sim-engine/             # pure TS simulation engine (no React, no I/O)
│   ├── game-core/              # XP, streaks, SRS (FSRS), mastery, unlock rules: pure TS, shared with server
│   ├── content-schema/         # Zod schemas + generated types for all content
│   ├── ui/                     # design system: tokens, components, themes
│   └── api-client/             # typed client for backend endpoints
├── services/
│   └── api/                    # API server for Cloud Run (TypeScript)
├── db/migrations/              # plain SQL migrations, applied by the migrate job
├── infra/                      # Terraform (GCP), Firebase Hosting config
├── content/                    # authored learning content (YAML), the curriculum source of truth
│   ├── concepts/               # concept graph nodes
│   ├── worlds/<world>/         # world.yaml + levels/*.yaml
│   ├── components/             # canvas component catalog
│   ├── scenarios/              # simulation missions & incidents
│   ├── interview-cards/
│   └── glossary/
├── tools/
│   └── content-cli/            # validate · lint · coverage report · compile bundles
└── docs/                       # this plan
```

**Rule:** `sim-engine` and `game-core` are pure, deterministic, dependency-light TypeScript. They run in the app, in a Web Worker, in Node for tests, and in server functions for anti-cheat verification.

## 3. Client architecture

### 3.1 Feature modules
| Module | Responsibility |
|--------|----------------|
| `city` | Home map, districts, streak ring, "Next" button |
| `lesson-player` | Runs a level's step list. A **step registry** maps `step.type → React component`, so new mission types are plug-ins. |
| `canvas` | Graph editor (nodes, wires, knobs), simulation playback, Follow Pip mode, list-mode builder (accessibility) |
| `incidents` | Dashboard, log, and trace viewers driven by scenario data |
| `boss` | Seven Doors flow: notes per door, canvas, interviewer chat, scorecard |
| `review` | Morning Rounds (FSRS-scheduled review) |
| `dojo` | Interview drills, estimation gym, mock interviews, readiness |
| `social` | Leagues, friends, Daily Incident sharing, blueprint gallery |
| `profile` | Stats, mastery map, badges, settings |

### 3.2 Canvas design
- **Model** (pure data): `Graph { nodes: Node[], edges: Edge[] }` + per-node config. Lives in Zustand with undo/redo (command pattern).
- **Three renderers, one model:**
  - **3D renderer** (React Three Fiber, optional 3D view; the default City view is a 2D dot-grid diagram): each node type maps to a block building on grid slots. Roads are colored by request type. Requests are instanced Pips, users are an instanced customer queue, and load shows as rings, gauges, smoke and lights. Characters are glTF models with animation clips, driven by the mission script.
  - **Map renderer** (Skia): the system as a metro map. Stations, colored lines per request type, trains for sampled Pips, load rings on stations. Also the full fallback for accessibility, low-end devices and very small screens.
  - **Board renderer** (Skia): a marker-sketch view of the graph used in the Interview Dojo and boss interviews.
- **Visual sampler:** the simulation engine stays the source of truth. A thin layer samples it into visual events (spawn drone, drone waits N ms at node X, drone dropped at Y, cache hit) at a rate that looks right (not one drone per real request).
- **Device tiers:** high (shadows, 280 drones, full particles), mid (no soft shadows, 160 drones), low (falls back to the Map view). Chosen from a quick benchmark on first launch.
- **Reference implementation:** `prototypes/rush-hour.html` shows the scene layout, the sampler, camera controls, picking, Follow Pip, the Gremlin script and the HUD.
- **Interaction:** pan/zoom, drag from tray, snap-to-grid, wire by dragging between ports, long-press for knobs. Mouse + keyboard shortcuts on web.
- **Simulation playback:** the engine produces a timeline of frames. The renderer interpolates between frames, which decouples simulation speed from rendering speed.
- **Accessibility:** list-mode builder edits the same `Graph` model, and the simulation results are announced as text summaries.

### 3.3 Offline-first
- Content bundles for the current and next World are cached locally. W0 and W1 ship inside the app, so the first session works with no network.
- Every progress action is written locally first, as an **event with a client-generated idempotency key**, into a local **outbox**, then synced in batches when online. *(Yes, the app uses the outbox pattern it teaches in W6.)*
- The server is authoritative for streaks, XP totals, leagues, and wallet. The client shows optimistic values and reconciles.

## 4. The Simulation Engine (`packages/sim-engine`)

### 4.1 Goals
1. **Pedagogically accurate:** shows the right *direction* and *shape* of behavior (queues explode near 100% utilization, caches cut DB load, retries amplify outages). Numbers are stylized but anchored to real-world ballparks.
2. **Deterministic:** the same graph + scenario + seed always gives the same result. This enables fair leaderboards, reproducible bugs, and server-side verification.
3. **Fast:** a 60-second simulated scenario on a 30-node graph computes in under 200 ms on a mid-range phone.
4. **Explainable:** produces human-readable explanations, not just numbers.

### 4.2 Model (flow-based with sampled requests)
- **Traffic generator:** request classes (e.g. `read-profile`, `write-post`) with a mix, payload sizes, key popularity (Zipf distribution), and an arrival-rate curve (steady, daily wave, spike, viral ramp).
- **Tick loop** (e.g. 100 ms of simulated time per tick):
  1. Route flow along edges using each node's routing rule (LB algorithm, shard function, cache hit/miss split, queue buffering).
  2. Each node computes **utilization ρ = arrival rate / capacity**. Latency rises along a queueing curve (≈ base / (1 − ρ), capped). At ρ ≥ 1 the queue grows, then requests time out and error.
  3. **Caches:** hit ratio derived from cache size vs working set, key skew, and TTL. Misses flow downstream.
  4. **Replication:** writes to the primary, reads spread across replicas, replication lag produces a stale-read probability.
  5. **Sharding:** load split by the key distribution, so a hot key lands on one shard.
  6. **Retries & timeouts** on edges, which can amplify load (retry storms). Circuit breakers stop the amplification.
  7. **Queues:** buffer bursts, workers drain at their capacity, depth and lag are visible.
- **Sampled requests ("Pips"):** a small number of individual requests are traced through the graph for animation and Follow Pip mode, giving per-hop latency.
- **Percentiles:** per-node latency distributions are composed along paths to estimate p50/p95/p99.
- **Failures (Gremlin events):** node crash, AZ/region outage, network partition, latency injection, traffic spike, hot key, clock skew, bad deploy. All scheduled in the scenario's timeline.
- **Cost:** instance count × size × price table, plus storage and egress. Stylized but proportionate.

### 4.3 Public API (sketch)
```ts
simulate(graph: Graph, scenario: Scenario, opts: { seed: number; durationSec: number }): SimResult
evaluate(graph: Graph, result: SimResult, goals: Goal[]): Evaluation   // pass/fail, stars, feedback
explain(graph: Graph, result: SimResult): Explanation[]               // "DB at 140%: reads aren't cached"
```
- `SimResult`: per-tick metrics per node and globally, events, traced Pip paths.
- `Goal` examples: `p99_latency_ms < 200`, `error_rate < 0.1%`, `monthly_cost < 300`, `survives(event: "az-outage")`, `no_single_point_of_failure`, `read_path_includes(cache)`.
- **Structural rules** (graph checks) and **behavioral rules** (simulation metrics) are both declarative, so authors write goals in content files, not code.

### 4.4 Calibration & testing
- **Golden scenarios:** a suite of known setups with expected outcomes (e.g. "one server at 2× capacity → error rate > 40%", "adding a cache with 90% hit ratio cuts DB load ~10×").
- **Property-based tests:** invariants like "adding capacity never increases errors" and "same seed = same output".
- **Expert review:** a senior engineer signs off that each World's scenarios behave believably.
- Runs in a **Web Worker** on web and off the UI thread on native (time-sliced or a background runtime), so the UI stays smooth.

## 5. Content Pipeline

### 5.1 Authoring format (YAML, validated by Zod)
Example level (abridged):

```yaml
id: w5.c3.l1-cache-aside
world: w5
title: "The Ready Shelf"
concepts: [scale.cache.basics, scale.cache.cache-aside]
requires: [w4.c3.l1-indexes]
estMinutes: 7
steps:
  - type: story
    speaker: baker
    text: "Every customer asks for the cinnamon roll, and every time I run to the storeroom!"
  - type: picture-cards
    cards:
      - plain: "Keep the most popular items on a shelf right by the counter."
      - reveal: { term: Cache, definition: "A small, fast store that keeps copies of frequently used data." }
  - type: build
    scenario: scenarios/w5/bakery-read-heavy.yaml
    goals: [{ p99LatencyMs: { lt: 150 } }, { dbUtilization: { lt: 0.7 } }]
    hints: ["What if most reads never reached the warehouse?"]
  - type: gremlin
    scenario: scenarios/w5/stale-prices.yaml
    question: "Customers see yesterday's prices. What happened?"
  - type: tradeoff-duel
    prompt: "Invalidate on write, or update the cache on write?"
  - type: pocket-it
    recap: ["...", "...", "..."]
    interviewCard: interview-cards/cache-aside.yaml
```

### 5.2 `content-cli` checks (CI fails if any check fails)
- **Schema validation** of every file.
- **Prerequisite order:** a level only uses concepts that were taught before it in the path.
- **Coverage guarantee:** every concept has all required artifacts ([Learning Design §8](02-learning-design.md#82-required-artifacts-per-concept-enforced-by-a-ci-content-linter)).
- **Plain-layer readability:** sentence length and jargon checks against the not-yet-taught term list.
- **Scenario sanity:** each build mission is solvable (a reference solution passes its goals in the engine) and not trivially passed by an empty graph.
- **Coverage report:** a generated concept × capstone matrix, published as a build artifact.

### 5.3 Delivery
- Compiled into **one JSON bundle per World** + a **manifest** with version hashes.
- Served from a CDN. The app downloads lazily and caches. Content updates ship **without an app release**.
- Progress records store the `contentVersion` so changed levels can be migrated or re-offered.

## 6. Backend & Data

### 6.1 Services
| Function | Responsibility |
|----------|----------------|
| `events-ingest` | Accepts batched progress events (idempotent), updates XP ledger, mastery, daily activity |
| `streaks` | Computes the streak per user's local day. A scheduled job finalizes days and applies freezes. |
| `reviews` | Returns due review items (FSRS state lives server-side, mirrored locally) |
| `leagues` | Weekly cohort assignment, rankings, promotion/demotion at week end (scheduled) |
| `daily-incident` | Publishes the daily puzzle and **re-simulates submissions server-side** to verify scores |
| `ai-gateway` | All AI calls: grading, interviewer, hints. Quotas, caching, logging (§8) |
| `notifications` | Schedules reminders at each user's preferred local time |
| `blueprints` | Save/share designs, render share images |

### 6.2 Data model (core tables)
| Table | Key columns |
|-------|-------------|
| `users` | id, display_name, avatar, timezone, locale, created_at |
| `user_settings` | daily_goal_minutes, reminder_time, depth_mode, pro_mode, a11y prefs |
| `user_goals` | goal_type (interview / work / curiosity), target_date, self_level |
| `level_progress` | user_id, level_id, status, stars, best_score, attempts, content_version, completed_at |
| `concept_mastery` | user_id, concept_id, fsrs_stability, fsrs_difficulty, due_at, reps, lapses, mastery_state |
| `review_logs` | user_id, item_id, concept_id, correct, response_ms, rating, reviewed_at |
| `events` | id (client idempotency key), user_id, type, payload, client_ts, received_at |
| `xp_ledger` | id, user_id, source_event_id, amount, created_at *(append-only)* |
| `daily_activity` | user_id, local_date, xp, minutes, goal_met |
| `streaks` | user_id, current, longest, last_goal_date, freezes_available |
| `wallet_ledger` | id, user_id, amount, reason, created_at *(append-only, double-entry style)* |
| `leagues`, `league_members` | tier, week_start · league_id, user_id, weekly_xp, final_rank |
| `achievements`, `user_achievements` | badge definitions · unlocks |
| `blueprints` | id, user_id, mission_id, graph_json, sim_summary, visibility, created_at |
| `daily_incidents`, `daily_incident_results` | date, scenario_id, seed · user_id, graph_json, score, verified |
| `interview_sessions` | id, user_id, system_id, transcript, door_scores, feedback, created_at |
| `step_attempts` | user_id, step_id, correct, duration_ms, retries, abandoned *(analytics)* |
| `follows` | follower_id, followee_id |

- **Row-Level Security** on every user table: users can only read and write their own rows. Leaderboards are exposed through read-only views.
- **Ledgers are append-only.** Balances are derived, which makes them auditable and safe to replay.
- Streak "day" boundaries use the user's stored timezone. Timezone changes are rate-limited so travel can't be used to game streaks.

### 6.3 Scaling path
Postgres with good indexes handles leaderboards and progress for the first ~100k users. If needed later: Redis sorted sets for leagues, a queue for event ingestion, and read replicas. *(The app's own scaling story becomes a bonus Expedition: "Design Stackopolis".)*

## 7. API surface (sketch)

| Method & path | Purpose |
|---------------|---------|
| `GET /content/manifest` | Current content versions |
| `GET /me/state` | Profile, streak, XP, wallet, mastery summary, next level |
| `POST /events` | Batched, idempotent progress events |
| `GET /reviews/due` | Today's Morning Rounds items |
| `GET /leagues/current` | Current league standings |
| `GET /daily-incident/today` · `POST /daily-incident/:date/submit` | Daily puzzle and verified submission |
| `POST /ai/grade` | Grade a Teach Pip explanation |
| `POST /ai/interview/:id/turn` | Mock interviewer turn (streamed) |
| `POST /ai/hint` | Contextual hint for the current step |
| `POST /blueprints` · `GET /blueprints/:id` | Save and share designs |

## 8. AI features

AI makes practice richer, but **the app must work fully without it** (graceful degradation, as taught in W8).

### 8.1 Uses
| Feature | What the model does | Output |
|---------|---------------------|--------|
| **Teach Pip grading** | Scores a free-text or transcribed spoken explanation against the concept's rubric | Structured JSON: per-criterion scores, misconceptions found, missing points, plain-words feedback, lessons to revisit |
| **Mock interviewer** | Plays Wren conducting a Seven Doors interview for a specific system, asks follow-ups, then scores | Streamed conversation, then a structured scorecard |
| **Hints** | A short nudge based on the player's current graph and the mission goals, without giving the answer away | Short text |
| **Content tooling** *(internal, offline)* | Drafts practice items, distractors, and Plain-layer rewrites for human review. Checks content for jargon and errors | Drafts for authors (never published without human review) |

### 8.2 Implementation guidelines
- **Model:** Claude via the official TypeScript SDK (`@anthropic-ai/sdk`), called only from server functions. API keys never reach the client. Default model: **Claude Opus 5.5** (`claude-opus-5-5`), with `effort` set per route (low for hints, higher for interviewer and grading). Whether to move some routes to a cheaper model is a cost decision to make *after* we have an eval set to measure quality ([Roadmap §6](05-roadmap.md#6-open-decisions)).
- **Structured outputs** for grading and scorecards: a schema (Zod) enforced by the API, so the app always gets valid JSON.
- **Streaming** for the interviewer, so text appears as it's generated.
- **Prompt caching:** stable content (persona, Seven Doors rubric, the system's reference design, concept rubric) goes first and is cached. The user's answer and the conversation go last. This cuts cost and latency on repeated calls.
- **Refusal handling:** check the stop reason on every response and fall back gracefully.
- **Batch API** for offline content tooling (asynchronous, cheaper).
- **Prompt-injection safety:** user text is treated as data inside clear delimiters. Grading instructions live only in the system prompt. The output is constrained by the schema.
- **Cost controls:** per-user daily/weekly quotas (e.g. N mock interviews per week on the free tier), input length limits, output token caps, caching, per-feature usage dashboards, and alerts on spend.
- **Quality:** before launch, build a **golden set** of ~200 human-graded explanations and interview transcripts. Measure agreement between AI and human grades, and gate every prompt or model change on that eval in CI.
- **Fallback:** if AI is down, over quota, or opted out, show the model answer + a self-assessment checklist instead.

## 9. Notifications
- A scheduled job picks users whose preferred reminder time falls in the current window (per timezone) and whose goal isn't met yet.
- Copy is chosen from a story-flavored pool, avoiding repeats, at most 1 per day + an evening streak-saver.
- Auto-pauses after 3 ignored reminders. Fully controllable in settings.

## 10. Security & privacy
- Row-Level Security, least-privilege service roles, secrets only server-side.
- Rate limiting on all API endpoints *(the W3 capstone, applied for real)*.
- Minimal PII: email + display name. Data export and account deletion built in from day one (GDPR/CCPA-style).
- Free text sent to AI is not used for anything beyond grading. This is stated clearly in the privacy policy.
- Age gate and store-policy compliance for both app stores.

## 11. Quality: testing & CI/CD

| Layer | Tooling |
|-------|---------|
| Engine & game-core | Unit tests + property-based tests + golden scenario snapshots |
| Content | `content-cli` validation, coverage, solvability checks on every PR |
| App components | Jest + React Native Testing Library |
| E2E | Playwright (web), Maestro (iOS/Android) |
| Visual | Screenshot regression for canvas rendering on web |
| Accessibility | Automated a11y checks + manual screen-reader passes per release |
| AI | Golden-set evals as a CI gate for prompt/model changes |

**Pipelines (GitHub Actions):** lint → typecheck → test → content build → (on main) EAS Build for native, EAS Update for OTA channels (preview / production), static web export deployed to a CDN host, database migrations applied by the `stackopolis-migrate` Cloud Run job, then the API deployed to Cloud Run and the web export to Firebase Hosting (see [08-gcp-setup.md](08-gcp-setup.md)).

## 12. Performance budgets
| Metric | Target |
|--------|--------|
| Cold start to interactive city (mid-range Android) | < 2.5 s |
| 3D district (mid-range phone) | 60 fps target, 30 fps floor, with ~12 buildings, 5 characters, 160 drones, 30 customers |
| 3D assets per district | ≤ 4 MB compressed (glTF + KTX2), streamed per World |
| Map view (2D) | 60 fps with 30 nodes and ~500 particles |
| Simulation run (60 s scenario, 30 nodes) | < 200 ms compute |
| Web initial JS (excluding lazy canvas/Skia) | ≈ 300 KB gzipped or less |
| Step-to-step transition in lessons | < 100 ms |
| Offline | First session (W0) playable with no network |
