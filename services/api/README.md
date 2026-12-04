# @stackopolis/api

The server side of Stackopolis: one Node 22 process that serves every route at the root path, backed by plain
PostgreSQL 16 and Firebase Authentication. It runs on Cloud Run (see `docs/08-gcp-setup.md`).

- `src/server.ts` is the entry point (Node `http`, `$PORT`, `GET /healthz`, CORS, graceful SIGTERM).
- `src/migrate.ts` applies `db/migrations/*.sql` in order, each in a transaction, and records them in
  `schema_migrations`. Safe to rerun.
- `src/runtime/` wires the handlers to Postgres (`src/pg/`), Firebase (`auth.ts`) and the scheduler check (`jobs.ts`).
- `src/memory-*.ts` are the in-memory repositories used by the mock backend (`apps/app/mock`) and the handler tests.

## Routes

`POST /sync`, `GET /sync/events`, `GET /league`, `POST /league/opt`, `GET /daily-incident/{today,leaderboard}`,
`POST /daily-incident/submit`, `POST /ai/{teach-pip,hint,interview}`, the community routes (`/blueprints`, `/shared`,
`/events`, `/friends`, `/guilds`, `/reviews`, `/teams`, `/account`, `/webhooks/*`, ...), `GET /healthz`, and
`POST /jobs/league-weekly` (Cloud Scheduler only, Google-signed OIDC token).

## Run locally

You need Postgres 16 and a Firebase project (the API verifies Firebase ID tokens; for a quick demo without Firebase use
the mock backend in `apps/app/mock` instead).

```sh
docker run -d --name stackopolis-db -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=stackopolis -p 5432:5432 postgres:16
pnpm install

export DB_HOST=localhost DB_NAME=stackopolis DB_USER=postgres DB_PASSWORD=dev
export FIREBASE_PROJECT_ID=<your-firebase-project>
export GOOGLE_APPLICATION_CREDENTIALS=<path to a service-account json>   # local only; Cloud Run uses its own identity

pnpm --filter @stackopolis/api build
pnpm --filter @stackopolis/api migrate     # creates the schema (reruns are no-ops)
pnpm --filter @stackopolis/api start       # http://localhost:8080/healthz
```

## Environment variables

| Name | Meaning |
|---|---|
| `PORT` | Listen port (default 8080; Cloud Run sets it). |
| `DB_HOST` | Host, or `/cloudsql/<PROJECT>:<REGION>:<INSTANCE>` for the Cloud SQL Unix socket. Default `localhost`. |
| `DB_PORT` | TCP port when `DB_HOST` is a host name (default 5432). |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Database credentials (defaults `stackopolis`, `stackopolis-api`). |
| `FIREBASE_PROJECT_ID` | Project whose ID tokens are accepted (firebase-admin, Application Default Credentials). |
| `ALLOWED_ORIGIN` | CORS origin of the web app (default `*`). |
| `JOB_AUDIENCE`, `SCHEDULER_SA_EMAIL` | Audience and service-account email of the Cloud Scheduler OIDC token for `/jobs/*`. Without both, jobs answer 401. |
| `ANTHROPIC_API_KEY` | Optional. Without it the AI routes answer with the plain fallback. |
| `STRIPE_WEBHOOK_SECRET`, `REVENUECAT_WEBHOOK_SECRET` | Optional billing webhooks. |
| `MIGRATIONS_DIR` | Optional override of the migrations folder (migrate only). |

## Data model notes

- User ids are Firebase uids, stored as `text`. Table `users` anchors every per-player row; deleting a user cascades.
  The server inserts the `users` row the first time it sees a valid token (a trigger creates the profile).
- There is no row-level security: only the API connects to the database, and handlers use the user id from the verified
  token only.

## Tests

`pnpm --filter @stackopolis/api test` runs everything, including the SQL tests: the real adapters in `src/pg/` against
PGlite with `db/migrations` applied.

## Docker

Build from the repository root: `docker build -f services/api/Dockerfile -t stackopolis-api .`. The same image runs the
service (`node dist/server.js`) and the migration job (`node dist/migrate.js`).
