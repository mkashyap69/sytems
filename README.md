# Stackopolis *(working title)*

> **Learn system design by building a city.**
> A story-driven, daily-streak game where you design living systems on an interactive canvas, watch real traffic hit them, fix them when they break, and come out able to answer any system design interview question in plain words *and* precise terms.

One React Native codebase (Expo + React Native Web) ships to **iOS, Android and the Web**, with a **Block Town** 3D city (React Three Fiber) where you design systems by placing blocks and every request is a delivery drone you can watch. A flat **Map view** shows the same live system as a metro map, and interviews happen on a **whiteboard**.

**Try it:** [`prototypes/rush-hour.html`](prototypes/rush-hour.html) is a playable 3D prototype of one mission. Open it in a browser.

---

## Why this app, why now

Developers now spend more of their day directing AI agents than typing code. The skill that matters more every year is **judgment**: knowing how systems should fit together, what breaks at scale, and which trade-off to pick. Agents can write a queue consumer. You still need to know *whether you need a queue*.

Most system design learning is long videos, dense books, or flashcards. It's passive, it's boring, and people drop it. Stackopolis makes it **active** (you build and break things), **daily** (5 to 15 minute sessions with streaks), and **story-driven** (you care what happens next).

## The promise

When you finish a **World**, you can sit in an interview about that area and answer clearly.
When you finish a **Capstone or Expedition**, you can design that system end to end: requirements, numbers, API, data, architecture, deep dives, failures and trade-offs.

## Design pillars

| # | Pillar | What it means in practice |
|---|--------|---------------------------|
| 1 | **Plain words first, precise words always** | Every idea starts as a simple story or picture, then shows its real name, then the version you'd say in an interview. |
| 2 | **Learn by building and breaking** | The core activity is designing on a canvas and running a traffic simulation, not reading. |
| 3 | **Story pulls you forward** | A city with characters, crises and cliffhangers. Every lesson moves the story along. |
| 4 | **Daily habit, never a chore** | Short sessions, streaks, variety, gentle reminders, no punishing mechanics. |
| 5 | **Nothing is missed** | A concept graph with automated coverage checks makes sure every topic is taught, practiced, tested, reviewed and used in a capstone. |
| 6 | **Interview-ready by design** | Every level ends in an Interview Card. Every World ends in a Boss interview. Readiness is measured, not guessed. |
| 7 | **Works for everyone** | Beginners start at zero. Experienced engineers place out of what they already know, with proof, and still review it. |

## The plan, in six documents

| Doc | What's inside |
|-----|---------------|
| [01 · Game Design](docs/01-game-design.md) | Story, characters, core loop, the canvas and simulator, 15 mission types, progression, streaks, leagues, rewards, and how we keep people from getting bored or drifting away |
| [02 · Learning Design](docs/02-learning-design.md) | How each lesson is built, the three depth layers, plain-words style guide, the city metaphor dictionary, spaced repetition, placement tests, the "nothing missed" coverage system, the Seven Doors interview framework, and how answers are graded |
| [03 · Curriculum](docs/03-curriculum.md) | All 13 Worlds, every chapter and level, 28 capstones, 20 Grand Expeditions, the Interview Dojo, and the "numbers to remember" sheet |
| [04 · Technical Architecture](docs/04-technical-architecture.md) | Expo/RN Web stack, monorepo layout, canvas tech, the simulation engine, content pipeline, backend and data model, AI features, offline, notifications, testing, CI/CD |
| [05 · Roadmap](docs/05-roadmap.md) | Phases from vertical slice to full launch, content production pipeline, metrics, risks, and open decisions |

## At a glance

- **13 Worlds**, about **200 levels**, about **600 concepts**, **28 capstones**, **20 Grand Expeditions**
- **Topics covered:** foundations, networking, frontend, backend and APIs, databases, scaling, queues and events, distributed systems, monoliths vs microservices, reliability and observability, security and privacy, data engineering, AI/LLM systems
- **Daily loop:** review (2 to 3 min), then a new lesson (5 to 8 min), then an optional Daily Incident (2 to 4 min)
- **Platforms:** iOS, Android, Web (PWA), from one TypeScript codebase
