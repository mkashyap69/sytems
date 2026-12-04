# 02 · Learning Design

How we turn "everything about system design" into something anyone can learn, retain, and explain in an interview.

## 1. Learning science we build on

| Principle | How Stackopolis uses it |
|-----------|-------------------------|
| **Concrete → abstract** | Every concept starts as a city analogy, then the real term, then the precise definition. |
| **Active learning** | Building, breaking, debugging, and explaining, not watching. |
| **Retrieval practice** | Quizzes and Speed Rounds make you *recall*, which is what makes memory stick. |
| **Spaced repetition** | Morning Rounds schedule each concept just before you'd forget it (FSRS algorithm). |
| **Interleaving** | Reviews and capstones mix topics, so you learn *when* to use what, not just *what*. |
| **Worked examples → fading** | Early builds are guided step by step. Later ones give just the goal. |
| **Elaboration** | "Teach Pip" makes you explain in your own words, the strongest test of understanding. |
| **Desirable difficulty** | Challenges sit just above current skill (adaptive), with Hard Mode for those who want more. |
| **Narrative memory** | Concepts tied to characters and events ("the day the Gremlin caused the retry storm") are easier to recall. |

## 2. Anatomy of a lesson: the 7 Story Beats

Every level (5 to 8 minutes) follows this template. Authors can reorder beats 4 to 6, but all 7 must be present.

| Beat | Name | What happens | Typical mission types |
|------|------|--------------|----------------------|
| 1 | **Hook** | A citizen has a problem. ("The bakery's site takes 9 seconds to load!") | Story Scene |
| 2 | **Picture** | The plain-words analogy. ("Imagine keeping the most popular cakes on a shelf right by the counter...") | Picture Cards |
| 3 | **Name It** | The real term revealed with a one-sentence definition. ("That shelf is a **cache**.") | Picture Cards, glossary unlock |
| 4 | **Play** | Hands-on: build it, follow Pip through it, configure it | Build, Follow Pip, Config Puzzle, Sort It |
| 5 | **Break It** | The Gremlin shows the failure mode or edge case. ("The cache served yesterday's prices!") | Gremlin Attack, Spot the Flaw |
| 6 | **Choose** | Trade-offs: when to use it, when not, what the alternatives are | Trade-off Duel, Estimation Sprint |
| 7 | **Pocket It** | 3-bullet recap + **Interview Card** + "Say it like a pro" phrase. Concepts enter your review deck. | Recap, Interview Card |

**Cliffhanger:** the end screen teases the next lesson's problem. ("...but then the shelf ran out of space.")

## 3. Three depth layers (one concept, three voices)

Every concept is written at three depths. Players can tap **"Go deeper"** at any time. Experienced players can set **Pro Mode** to start at the Builder layer.

| Layer | Voice | Example: *Cache* |
|-------|-------|------------------|
| **Plain** | A friend explaining over coffee. No jargon, analogy-led. | "A shelf by the counter with the most popular items, so you don't walk to the storeroom every time." |
| **Builder** | A senior engineer explaining at work. Real terms, how it actually works. | "An in-memory key-value store (like Redis) in front of the database. On a read, check the cache first. On a miss, read the DB and store the result with a TTL. This is called cache-aside." |
| **Interview** | What you'd say in an interview. Precise, with numbers and trade-offs. | "I'd use cache-aside with Redis. Reads are about 100× more frequent than writes, and with 80/20 key popularity a cache of about 20% of the working set should give a hit rate above 80%. On writes I'd invalidate the key rather than update it, to avoid races. TTL with jitter prevents synchronized expiry. Risks: stale reads, cache stampede on hot keys (mitigate with request coalescing), and cold-start after a cache restart." |

## 4. Plain-words style guide (rules for every content author)

1. **No jargon before its reveal.** A term may only be used after the lesson that introduces it. The content linter enforces this using the concept graph.
2. **Every new term gets an analogy** from the city metaphor dictionary (§5). Stay inside the city. Don't mix metaphors across lessons.
3. **Sentences ≤ 20 words** in the Plain layer. Target reading level: about grade 8.
4. **One idea per step.** If a step needs "and also", split it.
5. **Show, then tell.** Prefer an animation or interaction over a paragraph.
6. **Always say why.** Every concept answers "what problem does this solve?" before "how does it work?"
7. **Name the trade-off.** Nothing is free. Every solution lists at least one cost.
8. **Numbers have a picture.** "1 million requests a day is about 12 per second, like a busy coffee shop."
9. **Tested with a non-engineer.** Plain-layer text must be understood by a non-technical reader in review.
10. **Kind tone.** Wrong answers get "Close! Here's the missing piece..." and never "Wrong."

## 5. City metaphor dictionary (canonical, kept consistent across the whole game)

| Real concept | Stackopolis picture |
|--------------|---------------------|
| Client | A customer |
| Server | A shop worker / the kitchen |
| Request / Response | An order slip carried by Pip / the delivered order |
| IP address · Port | A street address · the apartment or door number |
| Packet | A postcard (a long letter is cut into numbered postcards) |
| TCP · UDP | Registered mail with receipts · postcards with no receipt |
| DNS | The city directory (phone book) |
| TLS / HTTPS · Certificate | A sealed envelope with a wax seal · a notarized ID card |
| Firewall · Proxy | The city gate guard · a personal assistant who sends letters for you |
| API · API Gateway | The menu and order form · the front desk |
| Load balancer | The host at the restaurant door seating guests at free tables |
| Cache | The ready shelf by the counter |
| CDN | Neighborhood kiosks stocked with copies of popular items |
| Database · Index | The warehouse ledger · the index at the back of a book |
| Transaction | "All or nothing" handshake deal |
| Replication | Photocopies of the ledger kept in other branches |
| Sharding | Splitting the ledger across warehouses (A–H, I–P, Q–Z) |
| Object storage | Self-storage units with numbered lockers |
| Queue | The kitchen ticket rail / a mailbox |
| Pub/Sub | The town crier / a newsletter |
| Event log / stream | The town chronicle, an append-only diary |
| Worker | Back-room staff |
| Rate limiter | A turnstile that hands out tokens |
| Circuit breaker | The fuse box |
| Bulkhead | Watertight compartments on a ship |
| Backpressure | A "kitchen full, please wait" sign |
| Thundering herd | Everyone rushing the door the moment the shop opens |
| Hot key | The celebrity everyone asks about at once |
| Monolith · Microservices | A department store · a street of specialized shops |
| Service mesh | The city's private courier network between shops |
| Containers · Orchestrator | Shipping containers · the harbor master |
| Autoscaling | Calling in extra staff when the line gets long |
| Consensus / Raft | The town council voting on the official record |
| Leader election · Split brain | Electing a mayor · two people both think they're mayor |
| CAP theorem | The bridge between districts collapses. Keep shops open with possibly stale info, or close until the bridge is fixed? |
| Eventual consistency | Gossip spreading through town |
| Vector clock | Everyone keeping a diary of "who told me what, when" |
| Bloom filter | The bouncer's "definitely NOT on the list" checklist |
| Observability | The watchtower and city sensors |
| SLO / SLA | A promise to citizens / a contract with penalties |
| Chaos engineering | Fire drills |
| Encryption at rest · KMS | Valuables in a safe · the keymaster |
| DDoS | A flash mob blocking the entrance |
| LLM · RAG | The Oracle · the Oracle checking the library before answering |

## 6. Placement & Fast-Track Gates

Goal: **experts don't get bored, and nobody skips a detail they don't actually know.**

1. **Onboarding placement** (optional, about 3 min): an adaptive quiz of 8 to 12 items drawn across Worlds. Each answer moves difficulty up or down. Output: a recommended starting World and chapter.
2. **Fast-Track Gate** per chapter: a 2 to 4 minute challenge (a mini-build + 5 mixed questions) that covers every concept in the chapter.
   - **Pass:** the chapter is marked *Tested Out*. Its concepts enter your review deck at "Practiced" level, so you still get reviewed on them.
   - **Fail:** only the levels whose concepts you missed are assigned. Not the whole chapter.
3. **Capstones are never skippable.** Experienced players still have to design each World's systems end to end to be marked Interview-Ready.
4. **Self-correcting:** if a tested-out concept fails reviews repeatedly, the original lesson is re-suggested.

## 7. Mastery model & spaced repetition

- **Unit of memory = concept** (e.g. `net.dns.resolution-steps`), not lesson.
- Each concept has a **review pool** of at least 5 items in varied formats (recall, application, scenario, diagram, estimation), so reviews never repeat the exact same question.
- **Scheduler:** FSRS (Free Spaced Repetition Scheduler), an open algorithm that models memory stability and difficulty per item and outperforms older SM-2 scheduling. Ratings are inferred from correctness and response time, so there are no self-rating buttons to slow players down.
- **Mastery states:**

| State | Rule (initial, to be tuned with data) |
|-------|---------------------------------------|
| New | Not yet taught |
| Learning | Taught, fewer than 2 successful reviews |
| Practiced | ≥ 2 successful spaced reviews, or tested out |
| Mastered | Memory stability ≥ 21 days and used correctly in a Build or Incident |
| Interview-Ready | Mastered, and covered correctly in a Boss interview or Teach Pip at ≥ 80% rubric score |

- **Morning Rounds** pulls due concepts, interleaved across Worlds, capped at about 3 minutes so reviews never take over the session.

## 8. "Nothing is missed": the Coverage Guarantee

This is how we make sure **every topic and every stage is covered thoroughly**.

### 8.1 The Concept Graph
- About **600 concept nodes**, each with an ID, a one-line definition, prerequisites, and tags (World, difficulty, interview frequency: high/medium/low).
- Prerequisite edges drive lesson order. A level may only use concepts that were taught earlier.

### 8.2 Required artifacts per concept (enforced by a CI content linter)

| Artifact | Minimum |
|----------|---------|
| Taught in a lesson beat (Plain + Builder + Interview layers) | 1 |
| Practice items in different formats | 3 |
| Review pool items | 5 |
| Interview Card entry (question + model answer + common mistakes) | 1 |
| Glossary entry | 1 |
| Used in at least one Build, Incident, or Capstone | 1 |
| Analogy from the metaphor dictionary | 1 |

The build **fails** if any concept is missing an artifact, if any lesson uses a concept before it's taught, or if any capstone references a concept with no lesson.

### 8.3 Coverage matrix
An auto-generated matrix of **concepts × capstones** shows where each idea is applied. Concepts with high interview frequency must appear in at least 2 capstones.

### 8.4 External cross-check
Before each World ships, a senior engineer reviews the concept list against widely used interview topic lists, well-known reference books, and real interview experience, and logs any gaps as issues. The concept graph is the single source of truth. Gaps are fixed by adding nodes, which the linter then forces content for.

## 9. The Seven Doors: our interview framework

Taught in the **Interview Dojo** (opens after World 3) and used in every Boss and Expedition. A 45-minute system design interview walked through seven doors:

| Door | Name | What you do | Time (45-min interview) |
|------|------|-------------|------------------------|
| 1 | **Clarify** | Functional requirements (what it does), non-functional (scale, latency, availability, consistency), what's out of scope | 5 min |
| 2 | **Estimate** | Users, read/write QPS (average and peak), storage, bandwidth, cache size | 3 to 5 min |
| 3 | **Contract** | API endpoints / events: inputs, outputs, idempotency | 3 to 5 min |
| 4 | **Data** | Data model, storage choice, access patterns, keys and indexes | 5 min |
| 5 | **Sketch** | High-level architecture: the main boxes and arrows, request flows for the key use cases | 8 to 10 min |
| 6 | **Deep Dive** | 2 or 3 hardest components in depth (the interviewer often picks) | 10 to 12 min |
| 7 | **Stress Test** | Bottlenecks, failure modes, scaling the next 10×, monitoring, trade-offs made, what you'd do differently | 5 min |

Each door unlocks as an in-game skill with its own drills (e.g. "Clarify drill: you have 60 seconds to ask Mayor Hale the 5 most important questions").

## 10. Assessment & grading

### 10.1 Auto-graded (most steps)
Quizzes, sorting, sequencing, configs, estimations (graded on order of magnitude, ±2× for full credit), and builds (simulation results + structural rules).

### 10.2 Build grading
- **Goal checks** from the simulator: SLO met, budget met, error rate, survived the Gremlin.
- **Structural rules:** no single point of failure, the cache sits on the read path, writes are idempotent, and so on.
- **Stars:** 1 star meets goals, 2 stars meets goals under budget, 3 stars Hard-Mode-level resilience or elegance.

### 10.3 Boss rubric (per Door, each scored 0 to 3)

| Door | 0 | 1 | 2 | 3 |
|------|---|---|---|---|
| Clarify | Jumped straight in | Some functional reqs | Functional + non-functional | Prioritized, scoped, quantified |
| Estimate | None | Rough, with errors | Right order of magnitude | Right, and used to drive decisions |
| Contract | None | Partial endpoints | Complete for core flows | Plus idempotency, pagination, errors |
| Data | None | Tables listed | Model fits access patterns | Plus keys, indexes, partitioning reasoning |
| Sketch | Missing core parts | Works for the happy path | Scales to the target | Clean, justified, no single point of failure |
| Deep Dive | None | Surface-level | Correct mechanics | Mechanics + alternatives + trade-offs |
| Stress Test | None | Names one risk | Failure modes + mitigations | Plus monitoring, evolution, honest trade-offs |

Boss scorecards show strengths, the top 3 improvements, and a link to the exact lessons to revisit.

### 10.4 Free-text and spoken answers (Teach Pip, Mock Interviews)
- Graded by an AI model against a **concept-specific rubric**: must-mention points, common misconceptions, precision.
- Returns structured scores + plain-words feedback + which lessons to revisit.
- Calibrated against human-graded samples before launch. See [Technical Architecture §8](04-technical-architecture.md#8-ai-features).
- **Works without AI:** if the AI is unavailable or the user opts out, players compare their answer with the model answer using a checklist (self-assessment).

## 11. Inclusivity & accessibility
- Screen reader support, the list-mode canvas builder, adjustable text size, reduced motion, color-blind-safe palettes, captions for any audio.
- Analogies chosen to be culturally broad (shops, mail, roads), with localized variants where needed.
- No timed pressure in core lessons. Timers only in optional Speed Rounds and Daily Incidents.
