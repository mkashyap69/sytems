// Applies db/migrations/*.sql in filename order, each file in its own transaction, and records it in
// schema_migrations. Safe to rerun. Run as the Cloud Run job `stackopolis-migrate` before each deploy. Bundled to dist/migrate.js.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from './runtime/pool';

interface Client {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

/** Apply pending migrations through any single connection (a pg client). Returns the names applied now. */
export async function applyMigrations(client: Client, files: { name: string; sql: string }[]): Promise<string[]> {
  await client.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  // One migrator at a time (two instances of the job, or a job racing a manual run).
  await client.query('select pg_advisory_lock(7263001)');
  const applied: string[] = [];
  try {
    const done = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name as string));
    for (const f of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (done.has(f.name)) continue;
      await client.query('begin');
      try {
        await client.query(f.sql);
        await client.query('insert into schema_migrations (name) values ($1)', [f.name]);
        await client.query('commit');
      } catch (e) {
        await client.query('rollback');
        throw new Error(`migration ${f.name} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      applied.push(f.name);
    }
  } finally {
    await client.query('select pg_advisory_unlock(7263001)');
  }
  return applied;
}

export async function readMigrations(dir: string): Promise<{ name: string; sql: string }[]> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort();
  return Promise.all(names.map(async (name) => ({ name, sql: await readFile(join(dir, name), 'utf8') })));
}

async function main(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  // Image: /app/dist/migrate.js with /app/db/migrations. Checkout: services/api/dist or services/api/src, three levels
  // below the repo root. MIGRATIONS_DIR overrides both.
  const candidates = [process.env.MIGRATIONS_DIR, resolve(here, '../db/migrations'), resolve(here, '../../../db/migrations')].filter((d): d is string => !!d);
  const dir = candidates.find((d) => existsSync(d));
  if (!dir) throw new Error(`migrations directory not found (tried ${candidates.join(', ')})`);
  const pool = createPool(process.env, 1);
  const client = await pool.connect();
  try {
    const applied = await applyMigrations(client, await readMigrations(dir));
    console.log(applied.length ? `applied: ${applied.join(', ')}` : 'database is up to date');
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
