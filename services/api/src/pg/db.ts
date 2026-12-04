import { RuleViolation, UniqueViolation } from '../community/db';
import type { Db, Row, SelectOptions, Where } from '../community/db';
import { ident, param } from './sql';
import type { Sql } from './sql';

interface PgError {
  code?: string;
  message: string;
}

function fail(table: string, err: PgError): never {
  if (err.code === '23505') throw new UniqueViolation(table);
  if (err.code === '23514') throw new RuleViolation(err.message);
  throw new Error(`${table}: ${err.message}`);
}

/**
 * Table-shaped Postgres adapter for the community features. Rows come back as `to_jsonb(row)`, so timestamps are ISO
 * strings, dates are 'YYYY-MM-DD', and numerics and bigints are numbers: the same shapes the in-memory Db holds.
 * Table and column names come from code only and are checked to be plain identifiers.
 */
export class PgDb implements Db {
  constructor(private readonly sql: Sql) {}

  private where(where: Where, params: unknown[]): string {
    const parts: string[] = [];
    const p = (v: unknown): string => (params.push(param(v)), `$${params.length}`);
    for (const [k, v] of Object.entries(where)) {
      const col = ident(k);
      if (v === null) parts.push(`${col} is null`);
      else if (typeof v === 'object') {
        if ('in' in v) parts.push(v.in.length ? `${col} in (${v.in.map((x) => p(x)).join(', ')})` : 'false');
        else parts.push(`${col} >= ${p(v.gte)}`);
      } else parts.push(`${col} = ${p(v)}`);
    }
    return parts.length ? ` where ${parts.join(' and ')}` : '';
  }

  private async run(table: string, text: string, params: unknown[]): Promise<Row[]> {
    try {
      return (await this.sql.query<{ r: Row }>(text, params)).rows.map((x) => x.r);
    } catch (e) {
      return fail(table, e as PgError);
    }
  }

  async select(table: string, where: Where = {}, opts: SelectOptions = {}): Promise<Row[]> {
    const t = ident(table);
    const params: unknown[] = [];
    const w = this.where(where, params);
    const order = opts.order?.length ? ` order by ${opts.order.map((o) => `${ident(o.col)} ${o.asc === false ? 'desc' : 'asc'} nulls last`).join(', ')}` : '';
    const limit = opts.limit !== undefined ? ` limit ${Math.max(0, Math.floor(opts.limit))}` : '';
    return this.run(t, `select to_jsonb(${t}) as r from ${t}${w}${order}${limit}`, params);
  }
  async insert(table: string, row: Row): Promise<Row> {
    const t = ident(table);
    const cols = Object.keys(row).map(ident);
    const params = Object.values(row).map(param);
    const sql = cols.length
      ? `insert into ${t} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning to_jsonb(${t}) as r`
      : `insert into ${t} default values returning to_jsonb(${t}) as r`;
    return (await this.run(t, sql, params))[0]!;
  }
  async upsert(table: string, row: Row, onConflict: readonly string[]): Promise<Row> {
    const t = ident(table);
    const cols = Object.keys(row).map(ident);
    const keys = onConflict.map(ident);
    const params = Object.values(row).map(param);
    const sets = cols.filter((c) => !keys.includes(c)).map((c) => `${c} = excluded.${c}`);
    const action = sets.length ? `do update set ${sets.join(', ')}` : 'do nothing';
    const sql = `insert into ${t} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})
      on conflict (${keys.join(', ')}) ${action} returning to_jsonb(${t}) as r`;
    const rows = await this.run(t, sql, params);
    return rows[0] ?? (await this.select(t, Object.fromEntries(keys.map((k) => [k, row[k]]))))[0]!;
  }
  async update(table: string, where: Where, patch: Row): Promise<Row[]> {
    const t = ident(table);
    const params: unknown[] = [];
    const sets = Object.entries(patch).map(([k, v]) => (params.push(param(v)), `${ident(k)} = $${params.length}`));
    if (!sets.length) return this.select(t, where);
    const w = this.where(where, params);
    return this.run(t, `update ${t} set ${sets.join(', ')}${w} returning to_jsonb(${t}) as r`, params);
  }
  async delete(table: string, where: Where): Promise<number> {
    const t = ident(table);
    const params: unknown[] = [];
    const w = this.where(where, params);
    return (await this.run(t, `delete from ${t}${w} returning to_jsonb(${t}) as r`, params)).length;
  }
}
