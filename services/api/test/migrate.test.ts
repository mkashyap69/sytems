import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { applyMigrations, readMigrations } from '../src/migrate';
import { MIGRATIONS_DIR } from './pg-helpers';

/** One-connection adapter: PGlite runs multi-statement files through exec, single statements through query. */
const client = (db: PGlite) => ({
  query: async (text: string, params?: unknown[]) => (params || /^\s*select/i.test(text) ? db.query<any>(text, params) : (await db.exec(text), { rows: [] })),
});

describe('migrate', () => {
  it('applies every file in order, records them, and is safe to rerun', async () => {
    const db = new PGlite();
    const files = await readMigrations(MIGRATIONS_DIR);
    expect(files.map((f) => f.name)).toEqual([...files.map((f) => f.name)].sort());
    const first = await applyMigrations(client(db), files);
    expect(first).toEqual(files.map((f) => f.name));
    expect(await applyMigrations(client(db), files)).toEqual([]);
    const done = await db.query<{ name: string }>('select name from schema_migrations order by name');
    expect(done.rows.map((r) => r.name)).toEqual(files.map((f) => f.name));
    expect((await db.query('select count(*)::int as n from league_tiers')).rows[0]).toEqual({ n: 7 });
  });

  it('applies only the missing files and rolls a failing file back completely', async () => {
    const db = new PGlite();
    const files = await readMigrations(MIGRATIONS_DIR);
    await applyMigrations(client(db), files.slice(0, 2));
    const bad = { name: '0099_bad.sql', sql: 'create table half_done (id int); select 1/0;' };
    await expect(applyMigrations(client(db), [...files, bad])).rejects.toThrow(/0099_bad.sql failed/);
    expect((await db.query(`select to_regclass('half_done') as t`)).rows[0]).toEqual({ t: null });
    const done = await db.query<{ name: string }>('select name from schema_migrations order by name');
    expect(done.rows.map((r) => r.name)).toEqual(files.map((f) => f.name)); // 0003..0006 applied before the bad one
  });
});
