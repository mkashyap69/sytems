/**
 * The only thing the Postgres adapters need from a database driver. A `pg` Pool (through a one-line wrapper) and
 * PGlite both satisfy it, so the same adapters run in production and in the SQL tests.
 */
export interface Sql {
  query<T = any>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

/** Objects and arrays become JSON text (for jsonb columns); everything else is passed through. */
export const param = (v: unknown): unknown => (v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v);

/** Epoch ms or Date or ISO string to epoch ms (drivers return timestamptz as Date). */
export const toMs = (v: string | Date | number): number => (typeof v === 'number' ? v : v instanceof Date ? v.getTime() : Date.parse(v));

/** SQL identifiers only come from code, never from users; refuse anything that is not a plain name. */
export function ident(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`bad identifier: ${name}`);
  return name;
}
