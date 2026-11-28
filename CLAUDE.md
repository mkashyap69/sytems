# Stackopolis: notes for Claude

A game that teaches system design. Expo (React Native + React Native Web) app, pure-TypeScript simulation engine, YAML content pipeline. The full plan is in `docs/`; read the section you need rather than the whole set.

## Art direction (decided)
**Block Town** (bevelled 3D blocks on a grid, calm palette, expressive block characters) as the main world, plus three borrowed features:
- **Map view** from the Transit Map option: the same live system as a flat metro map. Also the fallback for older phones and accessibility.
- **Nightly session** from the Lo-fi Café option: "Start session" with a focus timer and rain sounds, part of the daily streak.
- **Whiteboard look** from the Whiteboard Doodles option: used only in the Interview Dojo and boss interviews.

Request color code everywhere (roads, map lines, marker pens): reads red `#E8473B`, writes blue `#2563EB`, queues green `#16A34A`, copies purple `#7C3AED`, alerts amber `#F5B700`. Always pair color with a label or icon.

## Layout
- `apps/app`: Expo Router app (iOS, Android, Web).
- `packages/sim-engine`: deterministic simulation. Pure TS, no React, no I/O.
- `packages/content-schema`: Zod schemas for all content.
- `tools/content-cli`: validate and compile content.
- `content/`: authored YAML levels.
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
