import { z } from 'zod';
import { graphSchema } from '../daily-incident';
import type { Ctx } from './context';
import { UniqueViolation, selectOne } from './db';
import type { Db, Row } from './db';
import { blockedPairs, checkText, displayNames } from './moderation';
import { fail, iso, newId, notFound, ok, parse, randomToken } from './util';
import type { Reply } from './util';

export const MAX_BLUEPRINTS_PER_USER = 100;
export const MAX_GRAPH_JSON_CHARS = 60_000;

const num = z.number().finite();
export const simSummarySchema = z
  .object({
    passed: z.boolean().optional(),
    stars: z.number().int().min(0).max(3).optional(),
    costPerMonth: num.min(0).max(1e9).optional(),
    p99Ms: num.min(0).max(1e7).optional(),
    errorRate: num.min(0).max(1).optional(),
  })
  .strict();

/** The graph must be a real graph: unique node ids, edges between existing nodes. Size limits are in graphSchema. */
const shapedGraph = graphSchema.superRefine((g, ctx) => {
  const ids = new Set<string>();
  for (const n of g.nodes) {
    if (ids.has(n.id)) ctx.addIssue({ code: 'custom', message: `duplicate node id ${n.id}` });
    ids.add(n.id);
  }
  for (const e of g.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) ctx.addIssue({ code: 'custom', message: 'an edge points at a node that does not exist' });
  }
});

export const saveSchema = z
  .object({
    title: z.string().max(200),
    origin: z.enum(['level', 'sandbox']),
    levelId: z.string().min(1).max(64).optional(),
    graph: shapedGraph,
    simSummary: simSummarySchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.origin === 'level' && !v.levelId) ctx.addIssue({ code: 'custom', path: ['levelId'], message: 'a level blueprint needs its levelId' });
    if (v.origin === 'sandbox' && v.levelId) ctx.addIssue({ code: 'custom', path: ['levelId'], message: 'a sandbox blueprint has no levelId' });
    if (JSON.stringify(v.graph).length > MAX_GRAPH_JSON_CHARS) ctx.addIssue({ code: 'custom', path: ['graph'], message: 'the design is too large' });
  });

const TOKEN = /^[A-Za-z0-9_-]{22,64}$/;

/** What the owner sees. The graph is only in the single-item view. */
function mine(r: Row, withGraph: boolean) {
  return {
    id: r.id as string,
    title: r.title as string,
    origin: r.origin as 'level' | 'sandbox',
    levelId: (r.level_id ?? null) as string | null,
    simSummary: r.sim_summary ?? null,
    shared: r.share_token != null,
    shareToken: (r.share_token ?? null) as string | null,
    remixedFrom: (r.remixed_from_name ?? null) as string | null,
    hidden: Boolean(r.hidden),
    createdAt: r.created_at as string,
    ...(withGraph ? { graph: r.graph } : {}),
  };
}

export async function ownBlueprint(db: Db, userId: string, id: string): Promise<Row | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  return selectOne(db, 'blueprints', { id, user_id: userId });
}

async function ensureRoom(db: Db, userId: string): Promise<Reply | null> {
  const count = (await db.select('blueprints', { user_id: userId })).length;
  return count >= MAX_BLUEPRINTS_PER_USER
    ? fail(409, 'gallery_full', `Your gallery holds ${MAX_BLUEPRINTS_PER_USER} blueprints. Delete one to save another.`)
    : null;
}

export async function saveBlueprint(c: Ctx): Promise<Reply> {
  const p = parse(saveSchema, c.body);
  if (!p.ok) return p.reply;
  const title = checkText(p.data.title, 'title');
  if (!title.ok) return fail(422, title.error, title.message);
  const full = await ensureRoom(c.deps.db, c.userId);
  if (full) return full;
  const row = await c.deps.db.insert('blueprints', {
    id: newId(),
    user_id: c.userId,
    title: title.text,
    origin: p.data.origin,
    level_id: p.data.levelId ?? null,
    graph: p.data.graph,
    sim_summary: p.data.simSummary ?? null,
    share_token: null,
    shared_at: null,
    remix_of: null,
    remixed_from_name: null,
    hidden: false,
    mod_decision: null,
    created_at: iso(c.now),
    updated_at: iso(c.now),
  });
  return ok(mine(row, false), 201);
}

export async function listBlueprints(c: Ctx): Promise<Reply> {
  const rows = await c.deps.db.select('blueprints', { user_id: c.userId }, { order: [{ col: 'created_at', asc: false }] });
  return ok({ blueprints: rows.map((r) => mine(r, false)) });
}

export async function getBlueprint(c: Ctx): Promise<Reply> {
  const row = await ownBlueprint(c.deps.db, c.userId, c.params.id!);
  return row ? ok(mine(row, true)) : notFound('that blueprint');
}

/** Remove a blueprint with its review requests, their reviews and the reports about them (SQL cascades do this too). */
export async function deleteBlueprintCascade(db: Db, bp: Row): Promise<void> {
  const requests = await db.select('review_requests', { blueprint_id: bp.id });
  for (const r of requests) {
    for (const rev of await db.select('design_reviews', { request_id: r.id })) await db.delete('reports', { target_type: 'review', target_id: rev.id });
    await db.delete('design_reviews', { request_id: r.id });
    await db.delete('reports', { target_type: 'review_request', target_id: r.id });
  }
  await db.delete('review_requests', { blueprint_id: bp.id });
  if (bp.share_token) await db.delete('reports', { target_type: 'blueprint', target_id: bp.share_token });
  await db.update('blueprints', { remix_of: bp.id }, { remix_of: null });
  await db.delete('blueprints', { id: bp.id });
}

export async function deleteBlueprint(c: Ctx): Promise<Reply> {
  const row = await ownBlueprint(c.deps.db, c.userId, c.params.id!);
  if (!row) return notFound('that blueprint');
  await deleteBlueprintCascade(c.deps.db, row);
  return ok({ deleted: true });
}

export async function shareBlueprint(c: Ctx): Promise<Reply> {
  const { db, hooks } = { db: c.deps.db, hooks: c.deps.hooks };
  const row = await ownBlueprint(db, c.userId, c.params.id!);
  if (!row) return notFound('that blueprint');
  if (row.mod_decision === 'removed') return fail(409, 'removed_by_moderator', 'A moderator removed this blueprint, so it cannot be shared.');
  if (hooks?.canPostFreeText && !(await hooks.canPostFreeText(c.userId))) {
    return fail(422, 'free_text_not_allowed', 'Sharing is not available on this account.');
  }
  if (row.share_token) return ok({ shareToken: row.share_token, sharePath: `/shared/${row.share_token}` });
  for (let i = 0; i < 3; i++) {
    const token = randomToken();
    try {
      await db.update('blueprints', { id: row.id }, { share_token: token, shared_at: iso(c.now), updated_at: iso(c.now) });
      return ok({ shareToken: token, sharePath: `/shared/${token}` });
    } catch (e) {
      if (!(e instanceof UniqueViolation)) throw e;
    }
  }
  return fail(500, 'token_collision', 'Could not create a link. Try again.');
}

export async function unshareBlueprint(c: Ctx): Promise<Reply> {
  const row = await ownBlueprint(c.deps.db, c.userId, c.params.id!);
  if (!row) return notFound('that blueprint');
  await c.deps.db.update('blueprints', { id: row.id }, { share_token: null, shared_at: null, updated_at: iso(c.now) });
  // Nobody can open it any more, so an open review request has nothing to show.
  await c.deps.db.update('review_requests', { blueprint_id: row.id, status: 'open' }, { status: 'closed' });
  return ok({ shared: false });
}

async function sharedByToken(db: Db, token: string): Promise<Row | null> {
  if (!TOKEN.test(token)) return null;
  const row = await selectOne(db, 'blueprints', { share_token: token });
  return row && !row.hidden ? row : null;
}

/** GET /shared/:token. No sign-in needed. The answer has the design and the author's display name, nothing else about them. */
export async function getShared(c: Ctx): Promise<Reply> {
  const row = await sharedByToken(c.deps.db, c.params.token!);
  if (!row) return notFound('that blueprint');
  const name = (await displayNames(c.deps.db, [row.user_id])).get(row.user_id)!;
  return ok({
    title: row.title,
    origin: row.origin,
    levelId: row.level_id ?? null,
    graph: row.graph,
    simSummary: row.sim_summary ?? null,
    authorName: name,
    remixedFrom: row.remixed_from_name ?? null,
    sharedAt: row.shared_at,
  });
}

const remixSchema = z.object({ title: z.string().max(200).optional() }).default({});

/** POST /shared/:token/remix. Copies the design into my gallery; the copy credits the author by display name only. */
export async function remixShared(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(remixSchema, c.body ?? {});
  if (!p.ok) return p.reply;
  const src = await sharedByToken(db, c.params.token!);
  if (!src || (await blockedPairs(db, c.userId)).has(src.user_id)) return notFound('that blueprint');
  const title = checkText(p.data.title ?? `Remix of ${src.title}`.slice(0, 80), 'title');
  if (!title.ok) return fail(422, title.error, title.message);
  const full = await ensureRoom(db, c.userId);
  if (full) return full;
  const author = (await displayNames(db, [src.user_id])).get(src.user_id)!;
  const row = await db.insert('blueprints', {
    id: newId(),
    user_id: c.userId,
    title: title.text,
    origin: src.origin,
    level_id: src.level_id ?? null,
    graph: src.graph,
    sim_summary: src.sim_summary ?? null,
    share_token: null,
    shared_at: null,
    remix_of: src.id,
    remixed_from_name: author,
    hidden: false,
    mod_decision: null,
    created_at: iso(c.now),
    updated_at: iso(c.now),
  });
  return ok(mine(row, false), 201);
}
