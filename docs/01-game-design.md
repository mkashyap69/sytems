# 01 · Game Design

## 1. The fantasy

You arrive in **Stackopolis**, a city that runs entirely on systems. It's chaotic. Shops crash when crowds show up, letters get lost, the bank forgets balances. The old Chief Architect is retiring and picks **you** to rebuild the city before **Launch Day**: the Festival of a Billion, when the whole world will visit at once.

Each **World** is a district of the city with its own crisis. You fix it by designing systems, and the district lights up on your map. By the final chapter you've built everything needed to survive Launch Day, and you've learned all of system design along the way.

### Story arc

| Act | Worlds | Story beat |
|-----|--------|-----------|
| **Act I: The Stand** | W0 to W3 | You start with a tiny lemonade stand that goes online. You learn how requests travel, how the shop window (frontend) and kitchen (backend) work. |
| **Act II: The Rush** | W4 to W6 | The stand goes viral. Warehouses overflow, crowds jam the doors, orders pile up. You learn storage, scaling and async work. |
| **Act III: The Kingdom** | W7 to W9 | The business becomes a city-wide empire with branches everywhere. Branches disagree about the truth, the empire splits into shops, things fail at 3 a.m. Distributed systems, microservices, reliability. |
| **Act IV: Launch Day** | W10 to W12 + Expeditions | Thieves target the vault, data becomes a refinery, an Oracle (AI) arrives. Then the Festival of a Billion: the final multi-stage boss. |

**Callback design:** later Worlds revisit early creations. In W8 you break apart the very monolith you built in W0. Seeing your own early design grow up is the emotional payoff.

### Characters (all original)

| Character | Role | Teaching function |
|-----------|------|-------------------|
| **Wren** | Retiring Chief Architect, your mentor. Warm, dry humor. | Explains concepts in plain words, gives hints, asks interview-style questions. |
| **Pip** | A tiny delivery drone. Pip *is* a request. | "Follow Pip" mode lets you ride along with a single request through your system, hop by hop. Makes the invisible visible. |
| **Mayor Hale** | The city's demanding mayor. | Acts as the product manager. Sets requirements, budgets and deadlines ("10,000 visitors by Friday, under $500 a month"). Teaches requirement gathering. |
| **The Gremlin** | A mischievous chaos creature. | Injects failures: kills servers, cuts network links, floods traffic, corrupts caches. Every concept gets a "what goes wrong" moment. |
| **Vex** | A flashy rival architect. | Builds designs that look impressive but have hidden flaws. "Spot the Flaw in Vex's design" missions train design review and interview critique. |
| **Citizens** | Recurring shopkeepers (the Baker, the Banker, the Post Master, the Librarian...) | Each district has a client with a specific need, which makes each capstone feel like helping a person. |

## 2. Core loop

```
            ┌──────────────────────────────────────────────┐
            │                                              │
   Story hook ──► Learn (picture → name → play) ──► Build on canvas
            ▲                                              │
            │                                              ▼
    Rewards + city grows ◄── Interview Card ◄── Gremlin breaks it → you fix it
```

**Session loop (5 to 15 min):** open the app, see your city and streak, do 1 to 3 quick reviews, play 1 new lesson, get a cliffhanger, optionally play the Daily Incident.

**Meta loop (weeks):** finish chapters, beat World Bosses, unlock new districts and canvas components, climb leagues, raise your Interview Readiness score.

## 3. The Canvas & Simulator: the heart of the game

The **Drafting Table** is an interactive canvas where you design systems by dragging components and wiring them together, then press **Run** to send simulated traffic through.

### What you do
1. **Drag** components from a tray (Client, DNS, CDN, Load Balancer, App Server, Cache, Database, Queue, Worker, and so on). Components unlock as you learn them.
2. **Connect** them with wires. Wires carry a protocol (HTTP, gRPC, WebSocket, async message).
3. **Tune** knobs with progressive disclosure: instance count, cache TTL, replication mode, shard key, retry policy. Beginners see 1 or 2 knobs, advanced players see more.
4. **Run.** The district comes alive in 3D: Pip drones fly each request's route, drones circle busy buildings as queues build, customers line up outside, and rings glow mint, amber, then coral as load rises (see §10). Live meters show **latency (p50/p95/p99)**, **throughput**, **error rate**, **cost per month**, and **availability**.
5. **Get explanations, not just numbers.** "Your database hit 140% capacity because 90% of traffic is reads and nothing sits in front of it. A cache or read replicas would help."
6. **Survive the Gremlin.** Mid-run events: a server dies, a traffic spike, a region goes down, a hot key, a slow dependency.
7. **Earn stars** for meeting the mission goals (SLO, budget, resilience rules). Extra stars for elegance (fewer components, lower cost).

### Creative freedom
- Many valid solutions. The game grades against **goals and constraints**, not one "correct diagram".
- **Sandbox mode:** an unrestricted canvas with every unlocked component, custom traffic patterns, and a Gremlin you control.
- **Blueprint Gallery:** save designs, share them as images or links, remix other people's.
- **Cosmetic skins** for components (neon, pixel, blueprint-paper, holiday themes). Purely visual.

### Accessible alternative
A **list-mode builder** (structured form: "add component, connect A to B") with full screen-reader support. It produces the same graph, so it gets the same simulation and grading.

## 4. Mission types (variety is the anti-boredom engine)

Each lesson mixes 3 to 5 of these. No two lessons in a row share the same mix.

| # | Mission type | What happens | Trains |
|---|--------------|--------------|--------|
| 1 | **Story Scene** | 20 to 60 s dialogue with characters that sets up a problem | Motivation, context |
| 2 | **Picture Cards** | Swipe through an analogy, then the term is revealed | Concept formation |
| 3 | **Build** | Canvas challenge with goals ("handle 5k RPS, p99 < 200 ms, < $300/mo") | Design skill |
| 4 | **Gremlin Attack** (Incident) | Something is broken. Read dashboards, logs and traces, find the cause, apply a fix | Debugging, operations |
| 5 | **Trade-off Duel** | Two options, a scenario, you pick *and* pick the reasons | Judgment, interview reasoning |
| 6 | **Estimation Sprint** | Back-of-envelope math with sliders and visual aids. Scored on order of magnitude | Capacity estimation |
| 7 | **Sequence It** | Order the steps (e.g., the TLS handshake, the DNS lookup journey) | Process knowledge |
| 8 | **Follow Pip** | Ride a single request hop by hop and answer "what happens here?" at each hop | End-to-end understanding |
| 9 | **Spot the Flaw** | Tap the problems in Vex's design (single point of failure, missing index, hot shard) | Design review |
| 10 | **Sort It** | Drag items into buckets ("SQL or NoSQL?", "cache this or not?") | Classification |
| 11 | **Config Puzzle** | Set the right values (Cache-Control header, TTL, replica count, timeout) | Practical detail |
| 12 | **Teach Pip** (Explain It Back) | Explain a concept in your own words, typed or spoken, and get rubric feedback | Deep understanding, interview speaking |
| 13 | **Speed Round** | Timed rapid-fire recall, used in reviews | Retrieval practice |
| 14 | **Peek Under the Hood** (optional) | Tiny pseudo-code or a real config snippet for those who want it | Bridge to real code |
| 15 | **Boss Interview** | A full Seven Doors design session with Wren as interviewer, followed by a scorecard | Interview performance |

## 5. Progression system

### Structure
```
World (district) → Chapter → Level (one lesson, 5–8 min) → Steps (20–60 s each)
                          ↘ Chapter Gate (quick check)
World Boss = Capstone interview(s)
Grand Expeditions = endgame famous-system designs
```

### Currencies & rewards
| Thing | How you get it | What it's for |
|-------|----------------|---------------|
| **XP** | Completing steps, lessons, reviews, incidents | Leagues, levels, daily goal |
| **Bytes** (soft currency) | Lessons, chests, achievements, streak milestones | Streak freezes, cosmetic skins, extra hint tokens |
| **Stars** (1 to 3 per level) | Mission quality | Unlock bonus challenges, completionist goals |
| **Components** | Learning the concept | New canvas tools |
| **City buildings** | Finishing levels | Your city visibly grows. A shareable skyline. |
| **Badges** | Achievements | Bragging rights, profile |
| **Blueprints** | Completed capstones | Gallery, portfolio, share links |

### City map (the home screen)
The home screen is **your city**. Each World is a district that starts dark and lights up as you progress. Buildings evolve (stand → shop → store → tower). This gives a strong, visible sense of progress, unlike a plain progress bar.

### Mastery levels per concept
`New → Learning → Practiced → Mastered → Interview-Ready`
These come from spaced-repetition data and mission performance (see [Learning Design](02-learning-design.md)).

### Interview Readiness
- A readiness meter **per capstone system** ("URL Shortener: 92% ready") and **overall**.
- Combines concept mastery, Boss scorecards, and mock interview results.
- Profile shows: "You can confidently discuss 47 topics and design 8 systems end to end."

## 6. Daily habit & streak design

### Daily goal
Choose at onboarding (changeable later): **Casual 5 min · Regular 10 min · Serious 15 min · Intense 20 min**. The day counts once the goal is met.

### The daily session (about 10 min for "Regular")
1. **Morning Rounds** (2 to 3 min): spaced-repetition reviews framed as "inspect your city". Overdue concepts show as flickering buildings that need maintenance.
2. **New Lesson** (5 to 8 min): the next story beat.
3. **Daily Incident** (optional, 2 to 4 min): one global puzzle a day, the same for every player. Shareable result line (e.g. `Incident #142: fixed in 3 probes`, drawn as a row of pass/fail squares).

### Streak mechanics (habit-forming, not shaming)
- **Streak** = consecutive days with the daily goal met, computed in the user's local time zone.
- **Streak Freeze:** earned or bought with Bytes. Holds up to 2. Protects one missed day.
- **Streak Repair:** if you miss a day, a 24-hour window to repair it by doing a double session.
- **Milestones:** 7, 30, 100, 365 days give badges, Bytes and city decorations.
- **Weekend Shield** (opt-in): weekends count with a lighter goal.
- **Tone:** never guilt-trip. Reminders are in-story ("Pip is waiting at the Post Office with a strange package...") and never "You're letting us down."

### Leagues (weekly, opt-in)
- Groups of about 30 players with similar activity compete on weekly XP.
- Tiers named after network scale: **Localhost → LAN → Metro → Region → Continent → Global → Planet-Scale**.
- Top players promote, bottom players demote. Opting out is always available for people who don't like competition.

### Notifications (smart, capped)
- Sent at the user's habitual time (learned from their activity).
- At most 1 per day, plus a streak-at-risk nudge in the evening if the goal isn't met.
- Story-flavored copy, rotated so it doesn't get stale.
- Pause automatically after 3 ignored notifications, to avoid annoying people.

## 7. Anti-boredom & anti-drift playbook

The user asked specifically that **no one gets bored or drifts off the path**. These are the mechanisms:

| Risk | Mechanism |
|------|-----------|
| Lessons feel samey | **Mission rotation rules:** no repeated mission type mix in back-to-back lessons. Every lesson includes at least 1 hands-on step (Build, Incident, Follow Pip, or Spot the Flaw). |
| Too hard, so frustration | **Adaptive difficulty:** after 2 failed attempts, give a hint, then a simpler variant, then a worked example. No "lives" or hearts system that locks you out. |
| Too easy, so boredom | **Hard Mode variants:** tighter SLOs, smaller budget, Gremlin at full strength. Optional 3-star challenges. Placement lets experts skip ahead with proof. |
| Long sessions cause fatigue | Lessons capped at about 8 minutes. Steps of 20 to 60 seconds. Natural stopping points with a cliffhanger to pull you back. |
| "Why am I learning this?" | Every lesson opens with a **story problem** that the concept solves. Every lesson closes with **"How this shows up in interviews"**. |
| Losing the thread after a break | **Comeback Quest:** a "Previously in Stackopolis" recap and a quick refresher review before resuming. |
| Abstract theory (distributed systems) | Always grounded in the simulator: you *see* split-brain happen, *watch* clocks drift, *cause* a retry storm. |
| Plateau mid-journey | **Seasonal events** (e.g. "Black Friday Rush", "Viral Cat Day", "Region Down Day"), new Expeditions, cosmetic drops, league seasons. |
| Lonely learning | Friends, follow, compare blueprints, team Daily Incident, optional study groups ("Guilds"). Later: company teams for onboarding. |
| Path paralysis (too many choices) | One clear **"Next" button** always. Side content (Sandbox, Expeditions, Hard Mode) is optional and clearly marked. |
| Variable reward fatigue | Surprise elements: random Gremlin cameos, mystery chests after streak days, rare component skins. |

**Instrumentation:** every step logs completion, time, retries and abandonment. Any step with abnormal drop-off is flagged for rework. See [Roadmap: Metrics](05-roadmap.md#4-success-metrics).

## 8. Onboarding (first 3 minutes)

1. **Hook in 60 seconds:** a broken mini-system is on screen (server overloaded, angry customers). The player drags a cache into place, hits Run, and watches latency drop and customers smile. First win before signup.
2. **Goal:** "Why are you here?" Interview prep (with target date), level up at work, or curiosity.
3. **Experience:** "How familiar are you with system design?" Never heard of it / some / I build systems daily.
4. **Placement** (optional, about 3 min, adaptive): 8 to 12 questions that place the player at the right World and chapter. See [Learning Design §6](02-learning-design.md#6-placement--fast-track-gates).
5. **Daily goal + reminder time.**
6. **Account** (can be deferred; guest progress syncs later).
7. **Personalized path** shown on the city map, with a plan: "Interview in 30 days? Here's your 30-day route."

### Interview Sprint mode
If the user has an interview date, the path is compressed: high-yield concepts and capstones are prioritized, with a day-by-day plan and a countdown. Nothing is removed from the full path. Deferred topics stay available.

## 9. Screens map

| Screen | Purpose |
|--------|---------|
| **City (Home)** | Map of districts, streak, daily goal ring, "Next" button, Daily Incident card |
| **Path** | Detailed chapter and level list for the current World |
| **Lesson Player** | Runs the step sequence (story, cards, quizzes, mini-games) |
| **Drafting Table** | Canvas builder + simulator |
| **Incident Room** | Dashboards, logs, traces UI for Gremlin Attacks |
| **Boss Room** | Seven Doors interview flow (canvas + notes + interviewer) |
| **Morning Rounds** | Spaced-repetition review |
| **Interview Dojo** | Interview framework, practice drills, mock interviews, readiness |
| **Expeditions** | Famous system designs (endgame) |
| **Sandbox** | Free-play canvas |
| **Leagues** | Weekly leaderboard |
| **Profile** | Stats, mastery map, readiness, badges, blueprint gallery |
| **Glossary / Codex** | Every term in plain, builder and interview language, with links to lessons |
| **Shop** | Freezes, skins (soft currency) |
| **Settings** | Goal, reminders, depth mode, accessibility, account |

## 10. Feel & art direction: Studio

**Decision (final, December 2026):** Stackopolis looks like a **premium dark pro tool** that happens to be a game, in the spirit of Linear, Raycast and Brilliant. This replaces the earlier Block Town direction, which play-testing showed read as childish. The design canvas "Stackopolis Premium Redesign", row A, is the reference for every screen; the other rows (Transit, Mission Control, Instrument, Dusk) are explored alternatives.

### The look
- **Dark and precise.** Near-black ground (`#0B0C0F`), slightly lighter panels with 1 px hairline borders, no bevels, no drop shadows, no gradients. One primary action per screen, drawn as a light pill with dark text.
- **Light only where traffic flows.** The request colors below are the only saturated color in the app. Everything else is greys, so a red read line or a blue write line always stands out.
- **Real numbers, set in mono.** Latency, error rate, cost, XP, streaks and timers use Geist Mono; text uses Geist. Numbers are exact (142 ms, 0.4%), never cartoon meters.
- **The system is a diagram.** Building happens on a dot-grid canvas: components are labelled boxes (plain name, then the real term), connections are thin colored lines, the newly placed part has a white outline. A 3D view of the same system stays available as an option.
- **Characters are quiet.** Pip is a small rounded-square face glyph used as the app mark and avatar. Wren and the other cast speak through chat and monogram avatars, not big cartoon figures.
- **Calm motion.** Short fades and slides, requests moving along lines; no bouncing, confetti or wobble.

### One color code for requests
Used on the roads, the map lines and the marker pens, and always paired with a label or icon so it is color-blind safe:

| Color | Meaning |
|-------|---------|
| Red `#E8473B` | Reads |
| Blue `#2563EB` | Writes |
| Green `#16A34A` | Queues and async work |
| Purple `#7C3AED` | Copies (replication) |
| Amber `#F5B700` | Alerts, the Gremlin, and "you are here" |

### Three views of one system
| View | Style | Used for |
|------|-------|----------|
| **City** (default) | Dot-grid system diagram in the Studio look | Building, running and breaking systems; rush hours and Gremlin attacks |
| **Map** | Flat metro map: components are stations, request types are colored lines, each Pip is a train | Reading flow at a glance; review cards; big systems in later worlds; the fallback for small screens and screen readers |
| **3D** (optional) | The same system as night-time blocks with thin edges | For players who want the city feel; off by default on older phones |

The Interview Dojo uses the same Studio look as the rest of the app (chat with Wren, door progress, estimate cards), not a separate whiteboard style.

Pinch out of the city and it flattens into the map. All three views read the same simulation and use the same grading.

### The world *is* the simulation (3D view)
| System concept | What you see in the 3D view |
|----------------|----------------------------|
| Request | A **Pip** drone flying hop by hop along a red (read) or blue (write) road: host gate, kitchen, ready shelf, storeroom, back to the customer |
| Latency / queueing | Pips **circle and wait** above a busy block. The swarm grows as utilization nears 100% |
| Errors / timeouts | Pips **spark and drop** onto the road |
| User experience | A **queue of customers** at the gate that grows, stomps, or cheers |
| Server load | The block's ground ring turns from calm to amber and pulses; chimney smoke thickens |
| Database load | A **gauge** on the storeroom fills; an amber light pulses when overloaded |
| Cache warm-up | Shelf **pastries light up** one by one as the hit ratio climbs |
| Failure injection | The **Gremlin runs in**, pulls a plug or knocks a block off, and the lights go out |
| Scaling out | You **stack or clone blocks**: a second kitchen snaps in next to the first |
| Replication | Purple-roofed ledger-copy blocks linked to the storeroom, with lag on hover |

### Characters
- Wren, Pip, Mayor Hale, the Gremlin and Vex are **block-built 3D characters** with expressive faces (eyes, brows and mouths swap per mood), so they carry personality without costly sculpting.
- They live in the scene, gesture while talking, and speak in bubbles anchored to their heads. Animation clips: idle, talk, point, celebrate, worry, run, sabotage, flee.
- Each character also has a **map badge** (flat icon for the Map view, avatars and notifications) and a **doodle** form for the Board view.

### The nightly session (daily streak ritual)
- The home screen's main button is **Start session**: a focus timer (default 10 to 15 minutes), optional rain or city ambience, and the day's lesson, review cards and one rush hour.
- At dusk the district's windows light up as you finish. The streak counts sessions, not app opens.
- Sound is optional and off by default in public places; the timer works silently.

### Game feel
- **Camera:** drag to orbit, pinch or scroll to zoom, a short sweep on mission start, and **Follow Pip** to ride along with one request while its hop-by-hop latency builds up.
- **Juice:** blocks drop in with a soft bounce and a dust puff, stars burst on success, a toast confirms each action, and the Gremlin glitches when it appears.
- **Tap anything:** blocks open an inspector (load, latency, cost, Remove). Pips become followable.
- **Plain vs. real names:** one toggle switches every label between "Kitchen / Ready shelf / Storeroom" and "App server / Cache / Database".
- **Reduced-motion mode** (no camera sweeps, fewer particles) and a color-blind-safe palette from day one.
