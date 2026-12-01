import { z } from 'zod';
import type { Ctx } from './context';
import { RuleViolation, UniqueViolation, selectOne } from './db';
import type { Db, Row } from './db';
import { blockedPairs, checkText, displayNames } from './moderation';
import { playerStats } from './stats';
import { fail, iso, newId, notFound, ok, parse, randomCode, UUID } from './util';
import type { Reply } from './util';

export const MAX_FRIENDS = 100;
export const MAX_PENDING_OUT = 50;
export const GUILD_MAX_SIZE = 30;

const CODE = /^[A-HJ-NP-Z2-9]{8}$/;
const normaliseCode = (s: string) => s.toUpperCase().replace(/[\s-]/g, '');
const codeSchema = z.object({ code: z.string().min(1).max(20) });

export async function ensureSocialProfile(db: Db, userId: string, now: number): Promise<Row> {
  const have = await selectOne(db, 'social_profiles', { user_id: userId });
  if (have) return have;
  for (let i = 0; i < 5; i++) {
    try {
      return await db.insert('social_profiles', { user_id: userId, friend_code: randomCode(), is_minor: false, created_at: iso(now) });
    } catch (e) {
      if (!(e instanceof UniqueViolation)) throw e;
      const raced = await selectOne(db, 'social_profiles', { user_id: userId });
      if (raced) return raced;
    }
  }
  throw new Error('could not allocate a friend code');
}

const freeTextOk = async (c: Ctx): Promise<Reply | null> =>
  c.deps.hooks?.canPostFreeText && !(await c.deps.hooks.canPostFreeText(c.userId))
    ? fail(422, 'free_text_not_allowed', 'Writing public text is not available on this account.')
    : null;

// ---- friends ----

export async function myFriendCode(c: Ctx): Promise<Reply> {
  return ok({ code: (await ensureSocialProfile(c.deps.db, c.userId, c.now)).friend_code });
}

const involves = (f: Row, a: string, b: string) => (f.requester_id === a && f.addressee_id === b) || (f.requester_id === b && f.addressee_id === a);

/** POST /friends/requests { code }. A request to someone who asked me first becomes a friendship at once. */
export async function requestFriend(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(codeSchema, c.body);
  if (!p.ok) return p.reply;
  const code = normaliseCode(p.data.code);
  const target = CODE.test(code) ? await selectOne(db, 'social_profiles', { friend_code: code }) : null;
  const blocked = target ? (await blockedPairs(db, c.userId)).has(target.user_id) : false;
  if (!target || blocked) return fail(404, 'no_such_code', 'We could not find a player with that friend code.');
  if (target.user_id === c.userId) return fail(400, 'own_code', 'That is your own friend code.');

  const mine = await db.select('friendships', { requester_id: c.userId });
  const theirs = await db.select('friendships', { requester_id: target.user_id });
  const existing = [...mine, ...theirs].find((f) => involves(f, c.userId, target.user_id));
  if (existing) {
    if (existing.status === 'accepted') return fail(409, 'already_friends', 'You are already friends.');
    if (existing.requester_id === c.userId) return fail(409, 'already_requested', 'You already sent that request.');
    await db.update('friendships', { id: existing.id }, { status: 'accepted' });
    return ok({ status: 'accepted', id: existing.id });
  }
  if (mine.filter((f) => f.status === 'pending').length >= MAX_PENDING_OUT) return fail(429, 'too_many_requests', 'Wait for some requests to be answered first.');
  const friends = await db.select('friendships', { status: 'accepted' });
  if (friends.filter((f) => f.requester_id === c.userId || f.addressee_id === c.userId).length >= MAX_FRIENDS) {
    return fail(409, 'friend_limit', `You can have ${MAX_FRIENDS} friends.`);
  }
  try {
    const row = await db.insert('friendships', { id: newId(), requester_id: c.userId, addressee_id: target.user_id, status: 'pending', created_at: iso(c.now) });
    return ok({ status: 'pending', id: row.id }, 201);
  } catch (e) {
    if (e instanceof UniqueViolation) return fail(409, 'already_requested', 'There is already a request between you.');
    throw e;
  }
}

export async function listFriendRequests(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const blocked = await blockedPairs(db, c.userId);
  const incoming = (await db.select('friendships', { addressee_id: c.userId, status: 'pending' }, { order: [{ col: 'created_at', asc: false }] })).filter((f) => !blocked.has(f.requester_id));
  const outgoing = await db.select('friendships', { requester_id: c.userId, status: 'pending' });
  const names = await displayNames(db, incoming.map((f) => f.requester_id));
  return ok({
    incoming: incoming.map((f) => ({ id: f.id, displayName: names.get(f.requester_id)!, createdAt: f.created_at })),
    outgoingCount: outgoing.length,
  });
}

async function answer(c: Ctx, accept: boolean): Promise<Reply> {
  const f = UUID.safeParse(c.params.id).success ? await selectOne(c.deps.db, 'friendships', { id: c.params.id! }) : null;
  if (!f || f.addressee_id !== c.userId || f.status !== 'pending') return notFound('that request');
  if (accept) await c.deps.db.update('friendships', { id: f.id }, { status: 'accepted' });
  else await c.deps.db.delete('friendships', { id: f.id });
  return ok({ status: accept ? 'accepted' : 'declined' });
}
export const acceptFriend = (c: Ctx) => answer(c, true);
export const declineFriend = (c: Ctx) => answer(c, false);

/** DELETE /friends/:id. Removes a friendship, or cancels a request I sent. */
export async function removeFriend(c: Ctx): Promise<Reply> {
  const f = UUID.safeParse(c.params.id).success ? await selectOne(c.deps.db, 'friendships', { id: c.params.id! }) : null;
  if (!f || (f.requester_id !== c.userId && f.addressee_id !== c.userId)) return notFound('that friend');
  await c.deps.db.delete('friendships', { id: f.id });
  return ok({ removed: true });
}

/** GET /friends. Name, weekly XP and streak. Nothing else about a friend is shared. */
export async function listFriends(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const all = [...(await db.select('friendships', { requester_id: c.userId, status: 'accepted' })), ...(await db.select('friendships', { addressee_id: c.userId, status: 'accepted' }))];
  const others = new Map(all.map((f) => [f.id as string, (f.requester_id === c.userId ? f.addressee_id : f.requester_id) as string]));
  const names = await displayNames(db, [...others.values()]);
  const friends = await Promise.all(
    [...others].map(async ([id, uid]) => {
      const s = await playerStats(c.deps, uid, c.now);
      return { id, displayName: names.get(uid)!, weeklyXp: s.weeklyXp, streak: s.streak };
    }),
  );
  friends.sort((a, b) => b.weeklyXp - a.weeklyXp || a.displayName.localeCompare(b.displayName));
  return ok({ friends });
}

// ---- blocks ----

const blockSchema = z
  .object({ friendshipId: UUID.optional(), reviewId: UUID.optional(), shareToken: z.string().min(22).max(64).optional() })
  .refine((v) => [v.friendshipId, v.reviewId, v.shareToken].filter(Boolean).length === 1, { message: 'give exactly one of friendshipId, reviewId, shareToken' });

/** POST /blocks. The target is named by something the player already sees (a friendship, a review, a shared link), never by user id. */
export async function addBlock(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(blockSchema, c.body);
  if (!p.ok) return p.reply;
  let target: string | null = null;
  if (p.data.friendshipId) {
    const f = await selectOne(db, 'friendships', { id: p.data.friendshipId });
    if (f && (f.requester_id === c.userId || f.addressee_id === c.userId)) target = f.requester_id === c.userId ? f.addressee_id : f.requester_id;
  } else if (p.data.reviewId) {
    target = (await selectOne(db, 'design_reviews', { id: p.data.reviewId }))?.reviewer_id ?? null;
  } else if (p.data.shareToken) {
    target = (await selectOne(db, 'blueprints', { share_token: p.data.shareToken }))?.user_id ?? null;
  }
  if (!target) return notFound('that player');
  if (target === c.userId) return fail(400, 'cannot_block_self', 'You cannot block yourself.');
  let block: Row;
  try {
    block = await db.insert('blocks', { id: newId(), blocker_id: c.userId, blocked_id: target, created_at: iso(c.now) });
  } catch (e) {
    if (!(e instanceof UniqueViolation)) throw e;
    block = (await selectOne(db, 'blocks', { blocker_id: c.userId, blocked_id: target }))!;
  }
  for (const f of [...(await db.select('friendships', { requester_id: c.userId })), ...(await db.select('friendships', { requester_id: target }))]) {
    if (involves(f, c.userId, target)) await db.delete('friendships', { id: f.id });
  }
  return ok({ id: block.id }, 201);
}

export async function listBlocks(c: Ctx): Promise<Reply> {
  const rows = await c.deps.db.select('blocks', { blocker_id: c.userId }, { order: [{ col: 'created_at', asc: false }] });
  const names = await displayNames(c.deps.db, rows.map((b) => b.blocked_id));
  return ok({ blocks: rows.map((b) => ({ id: b.id, displayName: names.get(b.blocked_id)!, createdAt: b.created_at })) });
}

export async function removeBlock(c: Ctx): Promise<Reply> {
  const n = UUID.safeParse(c.params.id).success ? await c.deps.db.delete('blocks', { id: c.params.id!, blocker_id: c.userId }) : 0;
  return n ? ok({ removed: true }) : notFound('that block');
}

// ---- guilds ----

const createGuildSchema = z.object({ name: z.string().max(100) });

async function membership(db: Db, userId: string): Promise<Row | null> {
  return selectOne(db, 'guild_members', { user_id: userId });
}

export async function createGuild(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(createGuildSchema, c.body);
  if (!p.ok) return p.reply;
  const refuse = await freeTextOk(c);
  if (refuse) return refuse;
  const name = checkText(p.data.name, 'guildName');
  if (!name.ok) return fail(422, name.error, name.message);
  if (await membership(db, c.userId)) return fail(409, 'already_in_guild', 'Leave your guild before starting another.');
  let guild: Row | null = null;
  for (let i = 0; i < 5 && !guild; i++) {
    try {
      guild = await db.insert('guilds', { id: newId(), name: name.text, join_code: randomCode(), owner_id: c.userId, max_size: GUILD_MAX_SIZE, created_at: iso(c.now) });
    } catch (e) {
      if (!(e instanceof UniqueViolation)) throw e;
    }
  }
  if (!guild) return fail(500, 'code_collision', 'Could not create the guild. Try again.');
  try {
    await db.insert('guild_members', { id: newId(), guild_id: guild.id, user_id: c.userId, role: 'owner', joined_at: iso(c.now) });
  } catch (e) {
    await db.delete('guilds', { id: guild.id });
    if (e instanceof UniqueViolation) return fail(409, 'already_in_guild', 'Leave your guild before starting another.');
    throw e;
  }
  return ok({ name: guild.name, joinCode: guild.join_code }, 201);
}

export async function joinGuild(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(codeSchema, c.body);
  if (!p.ok) return p.reply;
  const code = normaliseCode(p.data.code);
  const guild = CODE.test(code) ? await selectOne(db, 'guilds', { join_code: code }) : null;
  if (!guild) return fail(404, 'no_such_guild', 'We could not find a guild with that code.');
  if (await membership(db, c.userId)) return fail(409, 'already_in_guild', 'Leave your guild before joining another.');
  const members = await db.select('guild_members', { guild_id: guild.id });
  if (members.length >= guild.max_size) return fail(409, 'guild_full', 'That guild is full.');
  try {
    await db.insert('guild_members', { id: newId(), guild_id: guild.id, user_id: c.userId, role: 'member', joined_at: iso(c.now) });
  } catch (e) {
    if (e instanceof UniqueViolation) return fail(409, 'already_in_guild', 'Leave your guild before joining another.');
    if (e instanceof RuleViolation) return fail(409, 'guild_full', 'That guild is full.');
    throw e;
  }
  return ok({ name: guild.name }, 201);
}

/** GET /guilds/mine. My guild and its weekly XP board, or { guild: null }. */
export async function myGuild(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const m = await membership(db, c.userId);
  if (!m) return ok({ guild: null });
  const guild = (await selectOne(db, 'guilds', { id: m.guild_id }))!;
  const members = await db.select('guild_members', { guild_id: guild.id }, { order: [{ col: 'joined_at' }] });
  const names = await displayNames(db, members.map((x) => x.user_id));
  const board = await Promise.all(
    members.map(async (x) => ({
      memberId: x.id as string,
      displayName: names.get(x.user_id)!,
      role: x.role as 'owner' | 'member',
      weeklyXp: (await playerStats(c.deps, x.user_id, c.now)).weeklyXp,
      isMe: x.user_id === c.userId,
    })),
  );
  board.sort((a, b) => b.weeklyXp - a.weeklyXp || a.displayName.localeCompare(b.displayName));
  return ok({
    guild: {
      name: guild.name,
      joinCode: guild.join_code,
      role: m.role,
      size: members.length,
      maxSize: guild.max_size,
      board: board.map((b, i) => ({ rank: i + 1, ...b })),
      totalWeeklyXp: board.reduce((s, b) => s + b.weeklyXp, 0),
    },
  });
}

/** Take a member out; an owner leaving hands the guild to the longest-standing member, or closes an empty guild. */
export async function removeFromGuild(db: Db, member: Row): Promise<void> {
  await db.delete('guild_members', { id: member.id });
  if (member.role !== 'owner') return;
  const rest = await db.select('guild_members', { guild_id: member.guild_id }, { order: [{ col: 'joined_at' }, { col: 'id' }] });
  if (!rest.length) {
    await db.delete('guilds', { id: member.guild_id });
    return;
  }
  await db.update('guild_members', { id: rest[0]!.id }, { role: 'owner' });
  await db.update('guilds', { id: member.guild_id }, { owner_id: rest[0]!.user_id });
}

export async function leaveGuild(c: Ctx): Promise<Reply> {
  const m = await membership(c.deps.db, c.userId);
  if (!m) return fail(409, 'not_in_guild', 'You are not in a guild.');
  await removeFromGuild(c.deps.db, m);
  return ok({ left: true });
}

/** DELETE /guilds/members/:memberId. Owner only. */
export async function kickFromGuild(c: Ctx): Promise<Reply> {
  const me = await membership(c.deps.db, c.userId);
  const target = UUID.safeParse(c.params.memberId).success ? await selectOne(c.deps.db, 'guild_members', { id: c.params.memberId! }) : null;
  if (!me || me.role !== 'owner' || !target || target.guild_id !== me.guild_id) return notFound('that member');
  if (target.user_id === c.userId) return fail(400, 'cannot_kick_self', 'Use leave to step down.');
  await c.deps.db.delete('guild_members', { id: target.id });
  return ok({ removed: true });
}
