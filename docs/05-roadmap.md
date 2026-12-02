# 05 · Roadmap

Strategy: **prove the core loop with a small, polished slice first**, then scale content. The canvas + simulator + story + streak loop has to be fun before we write 200 levels for it.

*Durations below assume a small team (about 2 engineers, 1 content lead, 1 designer, part-time expert reviewers). A solo builder should roughly double them.*

## 1. Phases

### Phase 0: Foundations & Spikes (~2–3 weeks)
**Goal:** de-risk the hardest technical bets and set up the factory.
- Monorepo (pnpm + Turborepo), Expo app running on **iOS, Android, and Web**, CI pipeline.
- **3D spike:** the Rush Hour district in Block Town style (bevelled blocks, colored roads, instanced Pips) in React Three Fiber inside the Expo app. Measure frame rate, memory and load time on a mid-range Android phone, an iPhone, and Safari/Chrome on the web. **Go/no-go on the device tiers** (and when to fall back to the Map view).
- **Map view spike:** the same graph as a metro map, switching from the city with a pinch.
- **Art pipeline test:** one block character (Pip) modeled, rigged and exported to glTF with 3 animation clips and swappable face textures, loaded in the app.
- **Sim engine v0:** Client, Load Balancer, Server, Cache, Database, plus 10 golden scenarios.
- **Content schema + `content-cli` v0** with one sample level running end to end from YAML.
- Final Block Town style board (palette, block kit, color code, characters with expressions) and metaphor dictionary sign-off.

**Exit:** one level, authored in YAML, playable on all three platforms.

### Phase 1: Vertical Slice / MVP (~8 weeks)
**Goal:** prove people come back, have fun, and actually learn.
- **Content:** W0 complete, W1 chapters 1.1–1.3, plus 2 "Rush Hour preview" build levels (the wow moment of scaling).
- **Lesson player** with 8 mission types: Story, Picture Cards, Build, Gremlin Attack, Trade-off Duel, Sequence It, Sort It, Pocket It (+ standard quiz).
- **Canvas v1:** about 10 components, Run, explanations, stars, Hard Mode.
- **Game core:** XP, daily goal, streak + freeze, FSRS Morning Rounds, mastery states.
- **Onboarding:** the 60-second hook, goal, daily target, placement-lite.
- **Accounts:** guest → account upgrade, cloud sync via the event outbox.
- City map v1, profile, analytics, crash reporting.
- **Release:** public web beta link + TestFlight / Play internal testing.

**Exit criteria:** 30–50 testers for 2+ weeks. Lesson completion ≥ 80%. A healthy D7 retention signal. Testers can explain W0/W1 concepts in their own words (checked manually via Teach Pip prompts).

### Phase 2: Core Path & Public Launch (~10–12 weeks)
**Goal:** a complete, launchable beginner-to-intermediate journey.
- **Content:** W1–W5 complete with capstones (What happens when you type a URL, Typeahead UI, Infinite Feed, Rate Limiter, Food-Delivery API, URL Shortener, Pastebin, Photo-Sharing App, 1 → 10M Users).
- **Interview Dojo v1:** Seven Doors, Estimation gym, Boss interviews (non-AI: structured checklist + self-assessment against the model answer).
- **More mission types:** Estimation Sprint, Follow Pip, Spot the Flaw, Config Puzzle, Speed Round.
- **Fast-Track Gates** and full adaptive placement.
- **Engagement:** leagues, achievements, Bytes + shop, smart notifications, Daily Incident with server verification, share cards.
- City map v2 (districts light up, buildings grow).
- **Store launch:** iOS + Android + Web.

**Exit:** retention targets met (§4). Crash-free sessions ≥ 99.5%.

### Phase 3: Depth & AI (~10–12 weeks)
- **Content:** W6–W8 + first 6 Grand Expeditions (News Feed, Chat, Video Streaming, Cloud Storage, Ride-Hailing, Ticket Booking).
- **AI:** Teach Pip grading, AI mock interviewer, smart hints, each gated by golden-set evals, with quotas.
- **Interview Readiness score** and **Interview Sprint mode**.
- Blueprint gallery + sharing, Sandbox mode, first seasonal event.
- Monetization, if chosen (§6).

### Phase 4: Mastery & Scale (~12+ weeks)
- **Content:** W9–W12, remaining Expeditions, the **Launch Day** finale.
- **Community:** friends, guilds, community design reviews of shared blueprints (with moderation).
- **Teams / B2B:** companies use Stackopolis for engineer onboarding and interview prep.
- Localization (starting with the top requested languages).

### Ongoing live ops
- New Daily Incident every day (procedurally generated from templates, plus curated specials).
- Monthly content drop (new Expedition or event).
- Seasonal events ("Black Friday Rush", "Region Down Day").
- A continuous A/B testing program on onboarding, notifications, and difficulty.

## 2. Content production: the real long pole

About 200 levels + 28 capstones + 20 Expeditions is a large body of expert content. Engineering is not the bottleneck. Content is.

### Per-level pipeline
| Stage | Who | Est. time |
|-------|-----|-----------|
| 1. Outline from concept graph (concepts, beats, mission mix) | Content lead | 0.5 h |
| 2. Draft all 3 depth layers + items (AI-assisted drafting) | Content author | 2–3 h |
| 3. Build & tune simulation scenarios, reference solution | Content engineer | 1–2 h |
| 4. Technical accuracy review | Senior engineer | 1 h |
| 5. Plain-words review (read by a non-engineer) | Reviewer | 0.5 h |
| 6. Playtest + fix | Team | 0.5–1 h |
| **Total** | | **~6–8 h per level** |

**Rough totals:** levels ~1,400 h · capstones ~400 h (≈15 h each) · Expeditions ~400 h (≈20 h each). **About 2,200 hours of content work in total**, spread across phases. AI-assisted drafting cuts stage 2, but stages 4 and 5 (human review) are never skipped.

### Quality gates
- `content-cli` must pass: schema, prerequisites, coverage, solvability, readability.
- Each World gets a **pre-release external cross-check** against interview topic lists ([Learning Design §8.4](02-learning-design.md#84-external-cross-check)).
- After launch, **step-level analytics** flag confusing content for rework.

## 3. Milestone summary

| Milestone | What a user can do |
|-----------|--------------------|
| **M0** (end of Phase 0) | Play one sample level on phone and web |
| **M1** (end of Phase 1) | Full first week of daily play: W0 + part of W1, streaks, reviews, first canvas builds |
| **M2** (end of Phase 2) | Go from zero to designing a URL shortener and a photo-sharing app, with leagues and Daily Incidents. Public launch. |
| **M3** (end of Phase 3) | Distributed systems and microservices, famous-system Expeditions, AI mock interviews |
| **M4** (end of Phase 4) | The full journey through Launch Day, community and teams |

## 4. Success metrics

Targets are starting hypotheses to calibrate with real data, not promises.

### North star
**Weekly Habit Learners:** users who complete 3+ sessions in a week **and** move at least one concept to Mastered. It captures both habit and actual learning.

### Engagement
| Metric | Initial target |
|--------|----------------|
| D1 retention | ≥ 45% |
| D7 retention | ≥ 25% |
| D30 retention | ≥ 12% |
| Daily goal hit rate (of daily actives) | ≥ 70% |
| Lesson completion rate | ≥ 85% |
| Median session length | 8–15 min |
| Users with a 7+ day streak (of weekly actives) | ≥ 30% |

### Learning
| Metric | Initial target |
|--------|----------------|
| Review recall rate | ≥ 85% |
| Boss first-attempt pass rate | 50–70% (hard but fair) |
| AI vs human grading agreement (golden set) | ≥ 85% within 1 rubric point |
| Self-reported interview outcome (opt-in survey) | Tracked, used for case studies |

### Content health (per step)
Drop-off rate, retries, hint usage, and time-vs-estimate. Any step with more than 2× the median drop-off is automatically flagged for review.

### Technical
Crash-free sessions ≥ 99.5% · canvas at 60 fps on target devices · API p95 < 300 ms · AI cost per active user within budget.

## 5. Risks & mitigations

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Content volume / accuracy | Very high | Concept graph + CI coverage linter, AI-assisted drafting with mandatory expert review, vertical-slice-first, analytics-driven rework |
| 3D performance on low-end Android and older iPhones | High | Phase 0 spike on real devices. Simple block geometry, device tiers, instancing, and the Map view as a full fallback. |
| 3D art cost (5 characters, ~13 districts of buildings) | Medium | Block Town keeps it low: buildings are procedural bevelled blocks, characters are block-built with swappable face textures. Budget a part-time 3D artist from Phase 1 for the characters. |
| Looking childish or derivative | Medium | Smooth bevels, calm palette, clean UI, expressive characters; no pixel textures or voxel terrain. Test with working engineers in Phase 1. |
| App size from 3D assets | Medium | Stream each World's assets on demand. Only World 0–1 ship in the app. |
| Simulator feels "fake" or misleading | High | Explicitly "pedagogical, not production" with real-world anchors. Golden scenarios. Expert sign-off per World. |
| Boredom / drop-off mid-journey | High | Mission rotation rules, adaptive difficulty, story cliffhangers, events, step-level analytics ([Game Design §7](01-game-design.md#7-anti-boredom--anti-drift-playbook)) |
| Experts find it too basic | Medium | Placement, Fast-Track Gates, Pro Mode, Hard Mode, Expeditions |
| Beginners find it too hard | Medium | Plain layer, worked examples, hints, no punishing lives system |
| AI cost or quality | Medium | Quotas, caching, schema outputs, golden-set evals, full non-AI fallback |
| Scope creep | High | Strict phase exit criteria. Every new feature must serve the core loop or retention metrics. |
| Streak mechanics feel manipulative | Medium | Freezes, repair window, no guilt-tripping copy, easy opt-outs, notification caps |
| App store review / policy | Low | Standard compliance, age gate, privacy labels, data deletion |

## 6. Open decisions

These are your calls. My recommendation is listed for each.

| # | Decision | Options | Recommendation |
|---|----------|---------|----------------|
| 1 | **App name** | "Stackopolis" (working title) or another name | Decide before Phase 2 (store listing). Check trademark and domain availability. |
| 2 | **Art style** | ~~Blueprint Night · Toy Town · Pixel · Comic · Paper · Mission Control · Watercolor · Lo-fi · Transit · Whiteboard~~ | **Decided:** Block Town 3D city, plus the Map view (from Transit Map), the nightly session (from Lo-fi Café) and the whiteboard look for interviews (from Whiteboard Doodles). See [Game Design §10](01-game-design.md#10-feel--art-direction-block-town). |
| 3 | **Backend** | Supabase · custom Node + Postgres + Redis | Supabase for speed. Keep the domain logic in `game-core` so we can move later. |
| 4 | **Monetization** | Free · freemium subscription · one-time purchase · B2B only | Freemium: core path free forever; subscription unlocks AI mock interviews, Expeditions, unlimited freezes, Sprint mode. B2B teams later. |
| 5 | **AI timing** | In MVP · Phase 3 | Phase 3. Prove the core loop first, and build the golden-set eval before shipping AI grading. |
| 6 | **AI model per route** | Claude Opus 5.5 for everything · cheaper models (Sonnet 5.5 / Haiku 5.5) for hints or grading | Start with Opus 5.5 and per-route effort settings. Revisit with eval data and real cost numbers. |
| 7 | **Primary audience at launch** | Interview preppers · working devs leveling up · students | Interview preppers (clear, urgent motivation) without narrowing the content |
| 8 | **Localization** | English only · English + others | English at launch. Structure strings for i18n from day one. |
| 9 | **Who writes content** | You + AI-assisted drafting · hired experts · community contributors | You/content lead + AI drafting, with paid senior-engineer reviewers per World |
| 10 | **Social scope** | Leagues only · friends · guilds · community reviews | Leagues + friends at launch. Guilds and reviews in Phase 4. |

## 7. Immediate next steps (once the plan is approved)

1. Lock decisions 1–3 (name, art direction, backend).
2. Set up the monorepo, the Expo app (iOS/Android/Web), and CI.
3. Run the **Block Town 3D spike**, the **Map view spike** and the **sim engine v0**. Make the device-tier go/no-go call.
4. Write the **concept graph for W0–W1** and the first 3 levels in YAML.
5. Build the lesson player + 4 mission types and get one level playable end to end on all platforms.

## 8. Implementation notes: Interview Sprint and localization

### Interview Sprint (Phase 3, Pro)
Code: the scheduler is pure and lives in `packages/dojo/src/sprint.ts` (tests in `packages/dojo/test/sprint.test.ts`). The screen is
`apps/app/features/sprint` (route `/sprint`, inside the lazy practice chunk). Progress is never stored: it is read from the event log
(`ReviewGraded`, `LevelCompleted`/`BeatAnswered`, `InterviewScored` with a `drill:`/`ai:` marker, `ChapterTestedOut`), so doing the work
ticks the plan off. Only the plan choice (date, length) and a daily readiness snapshot are kept on the device. Access comes from
`getEntitlements()` (`features.sprint_mode`); a guest is asked to sign in, a free player sees the Pro upsell, offline can retry, and a
`pro_required` refusal is treated as the same upsell (the community `failureView` does the same for 402s).

Scheduler rules (same input, same plan):
1. The plan is the last 7, 14 or 30 days up to and including the interview date. If today is later than that start, it starts today and is
   shorter. If the start is still ahead the status is `upcoming`. A past date is `expired`.
2. Phases: build (concepts first, the first 60% of the days before the taper), sharpen (drills and mock interviews), taper (the day
   before: light), interview (the last day: 4 cards and rest).
3. Weak concepts are all concepts below "mastered", weakest first (ties by id). Build days take 1 to 3 each so the whole list is covered once;
   sharpen days take 1 and keep cycling. Taper and interview days take none.
4. Every day except the interview day has Morning Rounds (8 cards, 5 on the taper day).
5. One practice item per non-final day: the weakest system first (untried counts as 0), rotating. Mock interviews with Wren replace the
   drill on every third sharpen day and on the taper day.
6. Gate attempts (open gates only): the gate covering the most weak concepts goes on day 3, then every third day, one per day, never on
   the taper or interview day. Plans shorter than 5 days have none.
7. A day has at most 5 tasks. The readiness trend compares the first and latest daily snapshot since the Sprint began.

### Localization (decision 8)
- `apps/app/features/i18n`: `t(key, params)` with ICU-style `{name}`, `{n, number}`, `{n, plural, =0 {..} one {# day} other {# days}}` and
  `{x, select, ..}` (`icu.mjs`, using `Intl.PluralRules`); locale detection from `navigator.languages` / `Intl` (expo-localization is not a
  dependency); `formatNumber`, `formatPercent`, `formatDate` through `Intl`; RTL through `dir`/`lang` on web and `I18nManager` on native
  (`direction.ts`; native applies it at the next launch). The choice (System, English, Espanol, pseudo) is saved under
  `stackopolis.locale.v1` and set on Profile. Changing it remounts the navigator so every `t()` call is re-read.
- Strings live in `apps/app/locales/en.json` (flat keys, `namespace.component.slug`). `pnpm i18n:build` (part of `content:build`) splits
  English by namespace into `generated/i18n/ns/<ns>.ts` modules that register themselves; each chunk imports only its namespaces (common is
  eager, the rest ride with their route or lazy chunk). Other locales are one lazily loaded JSON each (`locales/es.json`); a missing key
  falls back to English. `en-XA` is generated from English (accented, about 30% longer, wrapped in brackets so clipping shows).
- Data tables that cannot call `t()` at import time use getters (`MASTERY_LABEL`, `GOAL_CHOICES`) or `k('key')` markers translated at render.
- `pnpm --filter @stackopolis/app i18n:check` (CI check job) fails on missing keys, unused keys, raw text in JSX (allowlist in
  `scripts/i18n-allowlist.json`), malformed ICU, and locale keys that do not exist in English or use different arguments. A key missing
  in another locale only warns (`--strict` fails). `es.json` is machine translated and marked `_needsReview`.
- Adding a language: copy `en.json` to `<code>.json`, translate, add the code to `features/i18n/locales.ts` and the loader in `index.ts`.

### Per-locale content (lessons)
Lesson YAML is not translated yet, but the compiler is ready: a folder `content/locales/<code>/` holds a full translated copy of the
content tree (same ids, same schema). `pnpm content validate` checks each bundle; `compile-content.mjs` writes `generated/content.<code>.json`
and `generated/content.locales.ts`; `loadContent()` merges the active language's bundle over the English one by id (kind by kind), so
anything left out stays English. Nothing changes while the folder does not exist. Not done: partial bundles (overlay files that skip
cross-reference checks) and translated level titles in the bundled content index.
