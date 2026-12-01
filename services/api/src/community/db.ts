import type { SupabaseLike } from '../supabase-repo';

/** A table row. Columns are snake_case, exactly as in the migrations. */
export type Row = Record<string, any>;
export type Scalar = string | number | boolean | null;
/** Column equals a value, is null, is one of a list, or is at least a value. All entries must match. */
export type Where = Record<string, Scalar | { in: readonly Scalar[] } | { gte: number | string }>;
export interface SelectOptions {
  order?: { col: string; asc?: boolean }[];
  limit?: number;
}

export class UniqueViolation extends Error {
  constructor(table: string) {
    super(`unique violation on ${table}`);
    this.name = 'UniqueViolation';
  }
}
/** Raised when a database rule (check constraint or trigger) refuses a row, for example a full guild. */
export class RuleViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleViolation';
  }
}

/**
 * The persistence port for the community features. Deliberately table-shaped: the rules live in the handlers
 * (tested with the in-memory implementation) and the constraints live in SQL (tested with PGlite).
 */
export interface Db {
  select(table: string, where?: Where, opts?: SelectOptions): Promise<Row[]>;
  /** Insert one row and return it. Throws UniqueViolation when a unique key is taken. */
  insert(table: string, row: Row): Promise<Row>;
  /** Insert or update by `onConflict` columns. */
  upsert(table: string, row: Row, onConflict: readonly string[]): Promise<Row>;
  update(table: string, where: Where, patch: Row): Promise<Row[]>;
  delete(table: string, where: Where): Promise<number>;
}

export async function selectOne(db: Db, table: string, where: Where): Promise<Row | null> {
  return (await db.select(table, where, { limit: 1 }))[0] ?? null;
}

/** Unique column sets per table (primary keys and unique constraints), mirrored from the migrations. */
export const UNIQUE_KEYS: Record<string, string[][]> = {
  blueprints: [['id'], ['share_token']],
  seasonal_events: [['id']],
  seasonal_event_entries: [['event_id', 'user_id']],
  entitlements: [['user_id']],
  billing_events: [['provider', 'event_id']],
  moderators: [['user_id']],
  social_profiles: [['user_id'], ['friend_code']],
  friendships: [['id']],
  blocks: [['id'], ['blocker_id', 'blocked_id']],
  guilds: [['id'], ['join_code']],
  guild_members: [['id'], ['user_id']],
  review_requests: [['id']],
  design_reviews: [['id'], ['request_id', 'reviewer_id']],
  reports: [['id'], ['reporter_id', 'target_type', 'target_id']],
  orgs: [['id']],
  org_members: [['id'], ['org_id', 'user_id']],
  org_invites: [['id'], ['token_hash']],
  profiles: [['user_id']],
  daily_incident_submissions: [['user_id', 'date']],
};

const matches = (row: Row, where: Where): boolean =>
  Object.entries(where).every(([k, v]) => {
    const x = row[k] ?? null;
    if (v === null || typeof v !== 'object') return x === v;
    return 'in' in v ? v.in.includes(x) : x !== null && x >= v.gte;
  });

/** In-memory tables for tests. Enforces the unique keys above and nothing else (no cascades: handlers do their own). */
export class InMemoryDb implements Db {
  readonly tables = new Map<string, Row[]>();

  table(name: string): Row[] {
    let t = this.tables.get(name);
    if (!t) this.tables.set(name, (t = []));
    return t;
  }
  private conflicts(table: string, row: Row, ignore?: Row): boolean {
    return (UNIQUE_KEYS[table] ?? []).some((cols) => {
      if (cols.some((c) => (row[c] ?? null) === null)) return false;
      return this.table(table).some((r) => r !== ignore && cols.every((c) => r[c] === row[c]));
    });
  }
  async select(table: string, where: Where = {}, opts: SelectOptions = {}): Promise<Row[]> {
    let rows = this.table(table).filter((r) => matches(r, where));
    for (const o of [...(opts.order ?? [])].reverse()) {
      const dir = o.asc === false ? -1 : 1;
      rows = [...rows].sort((a, b) => {
        const x = a[o.col] ?? null;
        const y = b[o.col] ?? null;
        return x === y ? 0 : x === null ? 1 : y === null ? -1 : (x < y ? -1 : 1) * dir;
      });
    }
    return (opts.limit === undefined ? rows : rows.slice(0, opts.limit)).map((r) => structuredClone(r));
  }
  async insert(table: string, row: Row): Promise<Row> {
    if (this.conflicts(table, row)) throw new UniqueViolation(table);
    const copy = structuredClone(row);
    this.table(table).push(copy);
    return structuredClone(copy);
  }
  async upsert(table: string, row: Row, onConflict: readonly string[]): Promise<Row> {
    const existing = this.table(table).find((r) => onConflict.every((c) => r[c] === row[c]));
    if (!existing) return this.insert(table, row);
    const next = { ...existing, ...structuredClone(row) };
    if (this.conflicts(table, next, existing)) throw new UniqueViolation(table);
    Object.assign(existing, next);
    return structuredClone(existing);
  }
  async update(table: string, where: Where, patch: Row): Promise<Row[]> {
    const rows = this.table(table).filter((r) => matches(r, where));
    for (const r of rows) {
      const next = { ...r, ...structuredClone(patch) };
      if (this.conflicts(table, next, r)) throw new UniqueViolation(table);
      Object.assign(r, next);
    }
    return rows.map((r) => structuredClone(r));
  }
  async delete(table: string, where: Where): Promise<number> {
    const t = this.table(table);
    const keep = t.filter((r) => !matches(r, where));
    const n = t.length - keep.length;
    this.tables.set(table, keep);
    return n;
  }
}

interface PgError {
  code?: string;
  message: string;
}

function fail(table: string, err: PgError): never {
  if (err.code === '23505') throw new UniqueViolation(table);
  if (err.code === '23514') throw new RuleViolation(err.message);
  throw new Error(`${table}: ${err.message}`);
}

/** Service-role adapter over supabase-js. The same operations are exercised against PGlite in the SQL tests. */
export class SupabaseDb implements Db {
  constructor(private readonly db: SupabaseLike) {}

  private filter(q: any, where: Where): any {
    for (const [k, v] of Object.entries(where)) {
      q = v === null ? q.is(k, null) : typeof v === 'object' ? ('in' in v ? q.in(k, [...v.in]) : q.gte(k, v.gte)) : q.eq(k, v);
    }
    return q;
  }
  async select(table: string, where: Where = {}, opts: SelectOptions = {}): Promise<Row[]> {
    let q = this.filter(this.db.from(table).select('*'), where);
    for (const o of opts.order ?? []) q = q.order(o.col, { ascending: o.asc !== false });
    if (opts.limit !== undefined) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) fail(table, error);
    return (data ?? []) as Row[];
  }
  async insert(table: string, row: Row): Promise<Row> {
    const { data, error } = await this.db.from(table).insert(row).select('*').single();
    if (error) fail(table, error);
    return data as Row;
  }
  async upsert(table: string, row: Row, onConflict: readonly string[]): Promise<Row> {
    const { data, error } = await this.db.from(table).upsert(row, { onConflict: onConflict.join(',') }).select('*').single();
    if (error) fail(table, error);
    return data as Row;
  }
  async update(table: string, where: Where, patch: Row): Promise<Row[]> {
    const { data, error } = await this.filter(this.db.from(table).update(patch), where).select('*');
    if (error) fail(table, error);
    return (data ?? []) as Row[];
  }
  async delete(table: string, where: Where): Promise<number> {
    const { data, error } = await this.filter(this.db.from(table).delete(), where).select('*');
    if (error) fail(table, error);
    return ((data ?? []) as Row[]).length;
  }
}
