import { z } from 'zod';
import { claimMatches, claimedSchema, compareScores, graphSchema, verifySubmission } from '../daily-incident';
import type { DailyScenario, Score, VerifiedResult } from '../daily-incident';
import type { Graph } from '@stackopolis/sim-engine';
import type { Ctx } from './context';
import { UniqueViolation, selectOne } from './db';
import type { Db, Row } from './db';
import { displayNames } from './moderation';
import { fail, iso, notFound, ok, parse } from './util';
import type { Reply } from './util';

export const EVENT_LEADERBOARD_LIMIT = 50;

/** What `seasonal_events.rules` holds. `scenario` is the same shape as a Daily Incident scenario. */
export const rulesSchema = z
  .object({
    kind: z.literal('sim'),
    brief: z.string().max(500).default(''),
    scenario: z.object({ title: z.string(), brief: z.string(), sim: z.any(), goals: z.array(z.any()) }),
    seed: z.number().int(),
    /** Stars needed for the reward. */
    minStars: z.number().int().min(1).max(3).default(1),
  })
  .passthrough();
type Rules = z.infer<typeof rulesSchema>;

const submitSchema = z.object({ graph: graphSchema, claimed: claimedSchema });

const isActive = (e: Row, now: number) => Date.parse(e.starts_at) <= now && now < Date.parse(e.ends_at);

async function findEvent(db: Db, id: string): Promise<Row | null> {
  return /^[a-z0-9][a-z0-9-]{1,62}$/.test(id) ? selectOne(db, 'seasonal_events', { id }) : null;
}

const entryView = (e: Row | null) =>
  e && e.stars != null ? { stars: e.stars as number, costPerMonth: Number(e.cost_per_month), p99Ms: Number(e.p99_ms), attempts: e.attempts as number } : null;

/** GET /events/active. Events open right now, with the puzzle, the reward and my own entry. */
export async function listActiveEvents(c: Ctx): Promise<Reply> {
  const all = await c.deps.db.select('seasonal_events', {}, { order: [{ col: 'starts_at' }] });
  const active = all.filter((e) => isActive(e, c.now));
  const entries = active.length ? await c.deps.db.select('seasonal_event_entries', { user_id: c.userId, event_id: { in: active.map((e) => e.id) } }) : [];
  return ok({
    events: active.map((e) => {
      const mineRow = entries.find((x) => x.event_id === e.id) ?? null;
      return { id: e.id, name: e.name, startsAt: e.starts_at, endsAt: e.ends_at, rules: e.rules, reward: e.reward, joined: mineRow !== null, me: entryView(mineRow) };
    }),
  });
}

async function join(db: Db, eventId: string, userId: string, now: number): Promise<Row> {
  const existing = await selectOne(db, 'seasonal_event_entries', { event_id: eventId, user_id: userId });
  if (existing) return existing;
  try {
    return await db.insert('seasonal_event_entries', {
      event_id: eventId, user_id: userId, joined_at: iso(now), graph: null, stars: null, cost_per_month: null, p99_ms: null, error_rate: null, attempts: 0, updated_at: iso(now),
    });
  } catch (e) {
    if (e instanceof UniqueViolation) return (await selectOne(db, 'seasonal_event_entries', { event_id: eventId, user_id: userId }))!;
    throw e;
  }
}

export async function joinEvent(c: Ctx): Promise<Reply> {
  const ev = await findEvent(c.deps.db, c.params.id!);
  if (!ev) return notFound('that event');
  if (!isActive(ev, c.now)) return fail(409, 'event_not_open', 'That event is not open right now.');
  await join(c.deps.db, ev.id, c.userId, c.now);
  return ok({ joined: true });
}

interface Ranked extends Score {
  user_id: string;
}
const ranked = async (db: Db, eventId: string): Promise<(Ranked & Row)[]> =>
  (await db.select('seasonal_event_entries', { event_id: eventId, stars: { gte: 1 } }, { order: [{ col: 'stars', asc: false }, { col: 'cost_per_month' }, { col: 'p99_ms' }], limit: 10_000 }))
    .map((r) => ({ ...r, stars: r.stars, costPerMonth: Number(r.cost_per_month), p99Ms: Number(r.p99_ms) }) as Ranked & Row)
    .sort((a, b) => compareScores(a, b) || (a.user_id < b.user_id ? -1 : 1));

/** POST /events/:id/submit. Same as the Daily Incident: re-simulate, reject a claim that does not match, keep the best. */
export async function submitEvent(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const ev = await findEvent(db, c.params.id!);
  if (!ev) return notFound('that event');
  if (!isActive(ev, c.now)) return fail(409, 'event_not_open', 'That event is not open right now.');
  const p = parse(submitSchema, c.body);
  if (!p.ok) return p.reply;
  const rules = rulesSchema.safeParse(ev.rules);
  if (!rules.success) return fail(500, 'event_misconfigured', 'This event has no puzzle yet.');

  let verified: VerifiedResult;
  try {
    verified = (c.deps.verify ?? verifySubmission)(rules.data.scenario as DailyScenario, p.data.graph as Graph, rules.data.seed);
  } catch {
    return fail(422, 'not_simulatable', 'The design could not be simulated.');
  }
  if (!claimMatches(p.data.claimed, verified)) {
    return { status: 422, body: { error: 'claim_mismatch', message: 'The claimed result does not match the verified result.', verified } };
  }
  const prev = await join(db, ev.id, c.userId, c.now);
  const attempts = (prev.attempts as number) + 1;
  const score: Score = { stars: verified.stars, costPerMonth: verified.costPerMonth, p99Ms: verified.p99Ms };
  const had = prev.stars != null ? { stars: prev.stars as number, costPerMonth: Number(prev.cost_per_month), p99Ms: Number(prev.p99_ms) } : null;
  const better = verified.stars >= 1 && (!had || compareScores(score, had) < 0);
  await db.update(
    'seasonal_event_entries',
    { event_id: ev.id, user_id: c.userId },
    better
      ? { graph: p.data.graph, stars: score.stars, cost_per_month: score.costPerMonth, p99_ms: score.p99Ms, error_rate: verified.errorRate, attempts, updated_at: iso(c.now) }
      : { attempts, updated_at: iso(c.now) },
  );
  const rows = await ranked(db, ev.id);
  const idx = rows.findIndex((r) => r.user_id === c.userId);
  return ok({ verified, stored: better, rank: idx < 0 ? null : idx + 1 });
}

/** GET /events/:id/leaderboard. Display names only. */
export async function eventLeaderboard(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const ev = await findEvent(db, c.params.id!);
  if (!ev || Date.parse(ev.starts_at) > c.now) return notFound('that event');
  const rows = await ranked(db, ev.id);
  const names = await displayNames(db, rows.slice(0, EVENT_LEADERBOARD_LIMIT).map((r) => r.user_id));
  const entries = rows.slice(0, EVENT_LEADERBOARD_LIMIT).map((r, i) => ({
    rank: i + 1, displayName: names.get(r.user_id)!, stars: r.stars, costPerMonth: r.costPerMonth, p99Ms: r.p99Ms, isMe: r.user_id === c.userId,
  }));
  const idx = rows.findIndex((r) => r.user_id === c.userId);
  const mineRow = idx >= 0 ? rows[idx]! : null;
  const rules = rulesSchema.safeParse(ev.rules);
  const minStars = rules.success ? (rules.data as Rules).minStars : 1;
  return ok({
    eventId: ev.id,
    entries,
    me: mineRow && idx >= EVENT_LEADERBOARD_LIMIT ? { rank: idx + 1, displayName: 'You', stars: mineRow.stars, costPerMonth: mineRow.costPerMonth, p99Ms: mineRow.p99Ms, isMe: true } : null,
    reward: ev.reward,
    rewardEarned: mineRow !== null && mineRow.stars >= minStars,
    open: isActive(ev, c.now),
  });
}
