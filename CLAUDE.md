# Stackopolis: notes for Claude

A game that teaches system design. Expo (React Native + React Native Web) app, pure-TypeScript simulation engine, YAML content pipeline. The full plan is in `docs/`; read the section you need rather than the whole set.

## Art direction (decided)
**Studio** (December 2026, replaces Block Town): a premium dark pro tool in the spirit of Linear, Raycast and Brilliant. Near-black ground, hairline borders, Geist for text and Geist Mono for numbers, one light primary button per screen, no bevels, shadows, gradients or bouncy motion. The design canvas "Stackopolis Premium Redesign", row A, is the reference (https://claude.ai/artifact/7tJ1zqie4JW8yZNXYWwipM). Spec: `docs/01-game-design.md` section 10.
- **City view** is a dot-grid system diagram; the **Map view** and an optional **3D view** show the same system.
- **Nightly session** stays: "Start session" with a focus timer and rain sounds, part of the daily streak.
- The **Interview Dojo** uses the Studio look too (no separate whiteboard style).

Request color code everywhere (roads, map lines, marker pens): reads red `#E8473B`, writes blue `#2563EB`, queues green `#16A34A`, copies purple `#7C3AED`, alerts amber `#F5B700`. Always pair color with a label or icon.

## Layout
- `apps/app`: Expo Router app (iOS, Android, Web).
- `packages/sim-engine`: deterministic simulation. Pure TS, no React, no I/O.
- `packages/content-schema`: Zod schemas for all content.
- `tools/content-cli`: validate and compile content.
- `content/`: authored YAML levels.
- `services/api`: the API server (Node 22 on Cloud Run): sync, leagues, community, AI routes. Postgres adapters in `src/pg/`, Firebase token checks in `src/runtime/auth.ts`.
- `db/migrations/`: plain SQL migrations for Cloud SQL Postgres, applied by `services/api` `dist/migrate.js`.
- `infra/`: Terraform for Google Cloud, Firebase Hosting config. Setup guide: `docs/08-gcp-setup.md`.
- Backend (decided Dec 2026): Google Cloud. Cloud SQL Postgres, Firebase Auth (guest plus email link), Cloud Run, Cloud Scheduler. Supabase is gone. Local demos and e2e use fake auth plus `apps/app/mock/server.ts`.
- `prototypes/`: throwaway HTML prototypes.

## Commands
- `pnpm install` at the root.
- `pnpm test`, `pnpm typecheck` (Turborepo runs every package).
- `pnpm content validate` checks every YAML file under `content/`.

## Saving tokens: delegate to cheaper models
The project defines helper agents in `.claude/agents/`. Use them automatically:
- **builder** (Sonnet): scoped implementation once the design is decided.
- **checker** (Haiku): running tests, typechecks and builds, and quick repo searches.
- **content-writer** (Sonnet): drafting level YAML against the schema.

Keep architecture, product, design and review decisions in the main session. Give each agent a short, self-contained brief with the files to touch and the done criteria.

## Conventions
- Strict TypeScript, ES modules, Vitest for tests.
- No emoji in UI copy, content or docs.
- Plain words first: city metaphor, then the real term.
- Never skip or delete a test to make CI pass.
