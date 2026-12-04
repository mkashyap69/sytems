import pg from 'pg';
import type { Sql } from '../pg/sql';

export interface DbEnv {
  DB_HOST?: string;
  DB_NAME?: string;
  DB_USER?: string;
  DB_PASSWORD?: string;
  DB_PORT?: string;
}

/**
 * Pool from DB_* variables. DB_HOST starting with /cloudsql is the Cloud SQL Unix socket directory; pg wants a
 * directory in `host` and appends `.s.PGSQL.5432` itself.
 */
export function createPool(env: DbEnv, max = 10): pg.Pool {
  const host = env.DB_HOST || 'localhost';
  return new pg.Pool({
    host,
    ...(host.startsWith('/') ? {} : { port: Number(env.DB_PORT || 5432) }),
    database: env.DB_NAME || 'stackopolis',
    user: env.DB_USER || 'stackopolis-api',
    password: env.DB_PASSWORD,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}

export const poolSql = (pool: pg.Pool): Sql => ({
  query: (text, params) => pool.query(text, params as unknown[] | undefined) as Promise<{ rows: any[] }>,
});
