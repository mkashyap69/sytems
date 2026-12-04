// Cloud Run entry point: one Node HTTP server for every route (see README.md). Bundled to dist/server.js.
import { createServer } from 'node:http';
import { createServerApp } from './runtime/app';
import { createFirebaseAuth } from './runtime/auth';
import { createOidcJobVerifier } from './runtime/jobs';
import { handleNode } from './runtime/node';
import { createPool, poolSql } from './runtime/pool';

const env = process.env;
const pool = createPool(env);
pool.on('error', (e) => console.error('idle db client error', e.message));

const app = createServerApp({
  sql: poolSql(pool),
  auth: createFirebaseAuth(env.FIREBASE_PROJECT_ID),
  jobVerifier: createOidcJobVerifier({ audience: env.JOB_AUDIENCE, schedulerEmail: env.SCHEDULER_SA_EMAIL }),
  allowedOrigin: env.ALLOWED_ORIGIN,
  stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
  revenueCatWebhookSecret: env.REVENUECAT_WEBHOOK_SECRET,
});

const server = createServer((req, res) => void handleNode(app, req, res));
const port = Number(env.PORT || 8080);
server.listen(port, () => console.log(JSON.stringify({ msg: 'listening', port })));

let stopping = false;
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  console.log(JSON.stringify({ msg: 'shutting down', signal }));
  // Stop accepting, let in-flight requests finish, then close the pool. Cloud Run kills us after 10 seconds anyway.
  const force = setTimeout(() => process.exit(1), 9_000);
  force.unref();
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  server.closeIdleConnections?.();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
