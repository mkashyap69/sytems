import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

export const MIGRATIONS_DIR = join(__dirname, '../../../db/migrations');

/** A fresh in-memory Postgres with every file in db/migrations applied, exactly as the migrate job does. */
export async function migratedDb(): Promise<PGlite> {
  const db = new PGlite();
  for (const f of readdirSync(MIGRATIONS_DIR).filter((n) => n.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, f), 'utf8'));
  }
  return db;
}

/** Firebase-style uids: short strings, not uuids. */
export const uid = (n: number): string => `uid${String(n).padStart(2, '0')}AbCdEfGhIjKlMnOpQrSt`;

export async function addUsers(db: PGlite, ids: string[]): Promise<void> {
  for (const id of ids) await db.query('insert into users (id) values ($1)', [id]);
}
