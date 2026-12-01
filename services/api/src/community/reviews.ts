import { z } from 'zod';
import type { Ctx } from './context';
import { UniqueViolation, selectOne } from './db';
import type { Db, Row } from './db';
import { ownBlueprint } from './blueprints';
import { AUTO_HIDE_AFTER_REPORTS, blockedPairs, checkText, displayNames, isModerator } from './moderation';
import { fail, iso, newId, notFound, ok, parse, UUID } from './util';
import type { Reply } from './util';

export const CRITERIA = ['clarity', 'scalability', 'reliability', 'cost'] as const;
export const MAX_REVIEWS_PER_REQUEST = 20;
export const FORMER_REVIEWER = 'Former citizen';

const rating = z.number().int().min(1).max(5);
const reviewSchema = z.object({
  ratings: z.object({ clarity: rating, scalability: rating, reliability: rating, cost: rating }).strict(),
  text: z.string().max(5000),
});
const requestSchema = z.object({ blueprintId: UUID, note: z.string().max(1000).default('') });

const freeTextOk = async (c: Ctx): Promise<Reply | null> =>
  c.deps.hooks?.canPostFreeText && !(await c.deps.hooks.canPostFreeText(c.userId))
    ? fail(422, 'free_text_not_allowed', 'Writing public text is not available on this account.')
    : null;

async function extraCheck(c: Ctx, text: string, kind: 'note' | 'reviewBody'): Promise<Reply | null> {
  const msg = await c.deps.hooks?.extraTextCheck?.(text, kind);
  return msg ? fail(422, 'language_not_allowed', msg) : null;
}

const visibleBlueprint = (bp: Row | null) => bp !== null && bp.share_token != null && !bp.hidden;

/** POST /reviews/requests. Ask the community to review one of my shared blueprints. */
export async function createReviewRequest(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(requestSchema, c.body);
  if (!p.ok) return p.reply;
  const bp = await ownBlueprint(db, c.userId, p.data.blueprintId);
  if (!bp) return notFound('that blueprint');
  if (!visibleBlueprint(bp)) return fail(409, 'not_shared', 'Share the blueprint first, then ask for a review.');
  const refuse = await freeTextOk(c);
  if (refuse) return refuse;
  const note = checkText(p.data.note, 'note', { multiline: true });
  if (!note.ok) return fail(422, note.error, note.message);
  const extra = await extraCheck(c, note.text, 'note');
  if (extra) return extra;
  if ((await db.select('review_requests', { blueprint_id: bp.id, status: 'open' })).length) return fail(409, 'already_open', 'This blueprint already has an open review request.');
  try {
    const row = await db.insert('review_requests', {
      id: newId(), blueprint_id: bp.id, owner_id: c.userId, note: note.text, status: 'open', hidden: false, mod_decision: null, created_at: iso(c.now),
    });
    return ok({ id: row.id }, 201);
  } catch (e) {
    if (e instanceof UniqueViolation) return fail(409, 'already_open', 'This blueprint already has an open review request.');
    throw e;
  }
}

/** The feed other players review from. Hides my own, blocked authors, hidden posts and unshared blueprints. */
export async function listOpenRequests(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const blocked = await blockedPairs(db, c.userId);
  const open = (await db.select('review_requests', { status: 'open', hidden: false }, { order: [{ col: 'created_at', asc: false }], limit: 200 }))
    .filter((r) => r.owner_id !== c.userId && !blocked.has(r.owner_id))
    .slice(0, 50);
  if (!open.length) return ok({ requests: [] });
  const bps = await db.select('blueprints', { id: { in: open.map((r) => r.blueprint_id) } });
  const reviews = await db.select('design_reviews', { request_id: { in: open.map((r) => r.id) } });
  const names = await displayNames(db, open.map((r) => r.owner_id));
  const requests = open.flatMap((r) => {
    const bp = bps.find((b) => b.id === r.blueprint_id);
    if (!bp || !visibleBlueprint(bp)) return [];
    const mine = reviews.filter((x) => x.request_id === r.id);
    return [{
      id: r.id as string,
      title: bp.title as string,
      authorName: names.get(r.owner_id)!,
      shareToken: bp.share_token as string,
      note: r.note as string,
      reviewCount: mine.filter((x) => !x.hidden).length,
      reviewedByMe: mine.some((x) => x.reviewer_id === c.userId),
      createdAt: r.created_at as string,
    }];
  });
  return ok({ requests });
}

function reviewView(r: Row, names: Map<string, string>) {
  return {
    id: r.id as string,
    reviewerName: r.reviewer_id ? names.get(r.reviewer_id)! : FORMER_REVIEWER,
    ratings: r.ratings as Record<(typeof CRITERIA)[number], number>,
    text: r.body as string,
    createdAt: r.created_at as string,
  };
}

/** GET /reviews/requests/mine. My requests with the reviews they received (hidden and blocked ones left out). */
export async function myRequests(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const blocked = await blockedPairs(db, c.userId);
  const reqs = await db.select('review_requests', { owner_id: c.userId }, { order: [{ col: 'created_at', asc: false }] });
  const out = [];
  for (const r of reqs) {
    const bp = await selectOne(db, 'blueprints', { id: r.blueprint_id });
    const revs = (await db.select('design_reviews', { request_id: r.id }, { order: [{ col: 'created_at' }] })).filter((x) => !x.hidden && !(x.reviewer_id && blocked.has(x.reviewer_id)));
    const names = await displayNames(db, revs.flatMap((x) => (x.reviewer_id ? [x.reviewer_id] : [])));
    const average = Object.fromEntries(
      CRITERIA.map((k) => [k, revs.length ? Math.round((revs.reduce((s, x) => s + Number(x.ratings[k]), 0) / revs.length) * 10) / 10 : null]),
    );
    out.push({
      id: r.id as string,
      title: (bp?.title ?? '') as string,
      status: r.status as 'open' | 'closed',
      hidden: Boolean(r.hidden),
      note: r.note as string,
      createdAt: r.created_at as string,
      average,
      reviews: revs.map((x) => reviewView(x, names)),
    });
  }
  return ok({ requests: out });
}

export async function closeRequest(c: Ctx): Promise<Reply> {
  const r = UUID.safeParse(c.params.id).success ? await selectOne(c.deps.db, 'review_requests', { id: c.params.id!, owner_id: c.userId }) : null;
  if (!r) return notFound('that request');
  await c.deps.db.update('review_requests', { id: r.id }, { status: 'closed' });
  return ok({ status: 'closed' });
}

/** POST /reviews/requests/:id/reviews { ratings, text }. One review per player per request, never on my own. */
export async function leaveReview(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(reviewSchema, c.body);
  if (!p.ok) return p.reply;
  const req = UUID.safeParse(c.params.id).success ? await selectOne(db, 'review_requests', { id: c.params.id! }) : null;
  const bp = req ? await selectOne(db, 'blueprints', { id: req.blueprint_id }) : null;
  if (!req || req.hidden || !visibleBlueprint(bp) || (await blockedPairs(db, c.userId)).has(req.owner_id)) return notFound('that request');
  if (req.owner_id === c.userId) return fail(400, 'own_request', 'You cannot review your own blueprint.');
  if (req.status !== 'open') return fail(409, 'request_closed', 'That request is closed.');
  const refuse = await freeTextOk(c);
  if (refuse) return refuse;
  const text = checkText(p.data.text, 'reviewBody', { multiline: true });
  if (!text.ok) return fail(422, text.error, text.message);
  const extra = await extraCheck(c, text.text, 'reviewBody');
  if (extra) return extra;
  const existing = await db.select('design_reviews', { request_id: req.id });
  if (existing.some((x) => x.reviewer_id === c.userId)) return fail(409, 'already_reviewed', 'You already reviewed this blueprint.');
  if (existing.length >= MAX_REVIEWS_PER_REQUEST) return fail(409, 'review_limit', 'This blueprint has all the reviews it can take.');
  try {
    const row = await db.insert('design_reviews', {
      id: newId(), request_id: req.id, reviewer_id: c.userId, ratings: p.data.ratings, body: text.text, hidden: false, mod_decision: null, created_at: iso(c.now),
    });
    return ok({ id: row.id }, 201);
  } catch (e) {
    if (e instanceof UniqueViolation) return fail(409, 'already_reviewed', 'You already reviewed this blueprint.');
    throw e;
  }
}

// ---- reports and moderation ----

const reportSchema = z.object({
  targetType: z.enum(['blueprint', 'review', 'review_request']),
  targetId: z.string().min(1).max(64),
  reason: z.enum(['spam', 'abuse', 'offensive', 'other']),
  note: z.string().max(1000).default(''),
});

const TABLE = { blueprint: 'blueprints', review: 'design_reviews', review_request: 'review_requests' } as const;
type TargetType = keyof typeof TABLE;

/** Find a reported thing and who wrote it. Blueprints are reported by share token, the rest by id. */
async function resolveTarget(db: Db, type: TargetType, id: string): Promise<{ row: Row; author: string | null } | null> {
  if (type === 'blueprint') {
    const row = await selectOne(db, 'blueprints', { share_token: id });
    return row ? { row, author: row.user_id } : null;
  }
  if (!UUID.safeParse(id).success) return null;
  const row = await selectOne(db, TABLE[type], { id });
  return row ? { row, author: type === 'review' ? row.reviewer_id : row.owner_id } : null;
}

/** POST /reports. After enough different reporters the post is hidden until a moderator decides. */
export async function reportContent(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(reportSchema, c.body);
  if (!p.ok) return p.reply;
  const note = checkText(p.data.note, 'reportNote', { multiline: true });
  // A report is for moderators: store what was written, trimmed, even if it contains a link or words we filter elsewhere.
  const noteText = note.ok ? note.text : p.data.note.trim().slice(0, 300);
  const t = await resolveTarget(db, p.data.targetType, p.data.targetId);
  if (!t) return notFound('that');
  if (t.author === c.userId) return fail(400, 'own_content', 'You cannot report your own post.');
  const key = p.data.targetType === 'blueprint' ? p.data.targetId : t.row.id;
  try {
    await db.insert('reports', { id: newId(), reporter_id: c.userId, target_type: p.data.targetType, target_id: key, reason: p.data.reason, note: noteText, created_at: iso(c.now) });
  } catch (e) {
    if (e instanceof UniqueViolation) return ok({ status: 'already_reported' });
    throw e;
  }
  const reporters = new Set((await db.select('reports', { target_type: p.data.targetType, target_id: key })).map((r) => r.reporter_id).filter(Boolean));
  const threshold = c.deps.autoHideAfter ?? AUTO_HIDE_AFTER_REPORTS;
  // A moderator who restored a post has decided; more reports do not hide it again.
  if (reporters.size >= threshold && !t.row.hidden && !t.row.mod_decision) {
    await db.update(TABLE[p.data.targetType], { id: t.row.id }, { hidden: true });
  }
  return ok({ status: 'received' });
}

const decisionSchema = z.object({ targetType: z.enum(['blueprint', 'review', 'review_request']), targetId: UUID, action: z.enum(['restore', 'remove']) });

/** Moderator endpoints answer 404 to everyone else, so their existence is not advertised. */
async function moderatorOnly(c: Ctx): Promise<boolean> {
  return isModerator(c.deps.db, c.userId);
}

/** GET /moderation/queue. Reported posts not yet decided, most reported first. */
export async function moderationQueue(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  if (!(await moderatorOnly(c))) return notFound();
  const reports = await db.select('reports');
  const items = [];
  for (const type of Object.keys(TABLE) as TargetType[]) {
    const mine = reports.filter((r) => r.target_type === type);
    for (const key of new Set(mine.map((r) => r.target_id as string))) {
      const t = await resolveTarget(db, type, key);
      if (!t || t.row.mod_decision) continue;
      const rs = mine.filter((r) => r.target_id === key);
      items.push({
        targetType: type,
        targetId: t.row.id as string,
        hidden: Boolean(t.row.hidden),
        reportCount: rs.length,
        reasons: [...new Set(rs.map((r) => r.reason as string))],
        notes: rs.map((r) => r.note as string).filter(Boolean).slice(0, 5),
        preview: String(type === 'review' ? t.row.body : type === 'blueprint' ? t.row.title : t.row.note).slice(0, 200),
      });
    }
  }
  items.sort((a, b) => b.reportCount - a.reportCount);
  return ok({ items });
}

/** POST /moderation/decisions. restore: visible again and not auto-hidden again. remove: hidden for good. */
export async function moderationDecision(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  if (!(await moderatorOnly(c))) return notFound();
  const p = parse(decisionSchema, c.body);
  if (!p.ok) return p.reply;
  const table = TABLE[p.data.targetType];
  const row = await selectOne(db, table, { id: p.data.targetId });
  if (!row) return notFound('that');
  const restore = p.data.action === 'restore';
  await db.update(table, { id: row.id }, {
    hidden: !restore,
    mod_decision: restore ? 'restored' : 'removed',
    ...(!restore && table === 'blueprints' ? { share_token: null, shared_at: null } : {}),
  });
  if (!restore && table === 'blueprints') await db.update('review_requests', { blueprint_id: row.id }, { status: 'closed' });
  return ok({ status: restore ? 'restored' : 'removed' });
}
