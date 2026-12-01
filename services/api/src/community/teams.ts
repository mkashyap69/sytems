import { z } from 'zod';
import type { Ctx } from './context';
import { UniqueViolation, selectOne } from './db';
import type { Db, Row } from './db';
import { checkText, displayNames } from './moderation';
import { playerStats } from './stats';
import { fail, iso, newId, notFound, ok, parse, randomToken, sha256Hex, UUID } from './util';
import type { Reply } from './util';

export const INVITE_TTL_MS = 7 * 24 * 3_600_000;
export const MAX_ORGS_PER_USER = 5;

const planActive = (org: Row, now: number) => org.seats > 0 && org.plan_expires_at != null && Date.parse(org.plan_expires_at) > now;
const emailHash = (email: string) => sha256Hex(email.trim().toLowerCase());

async function memberOf(db: Db, orgId: string, userId: string): Promise<Row | null> {
  return UUID.safeParse(orgId).success ? selectOne(db, 'org_members', { org_id: orgId, user_id: userId }) : null;
}

/** The org and my membership, when I am an admin of it. Anything else is a plain 404 (members cannot probe for orgs). */
async function adminOf(c: Ctx): Promise<{ org: Row; me: Row } | null> {
  const me = await memberOf(c.deps.db, c.params.id!, c.userId);
  if (!me || me.role !== 'admin') return null;
  const org = await selectOne(c.deps.db, 'orgs', { id: me.org_id });
  return org ? { org, me } : null;
}

const adminCount = async (db: Db, orgId: string) => (await db.select('org_members', { org_id: orgId, role: 'admin' })).length;

/** POST /teams. The creator is its first admin. Seats and the plan come from billing, so a new team has none. */
export async function createOrg(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(z.object({ name: z.string().max(200) }), c.body);
  if (!p.ok) return p.reply;
  const name = checkText(p.data.name, 'orgName');
  if (!name.ok) return fail(422, name.error, name.message);
  if ((await db.select('org_members', { user_id: c.userId, role: 'admin' })).length >= MAX_ORGS_PER_USER) {
    return fail(409, 'org_limit', `You can administer ${MAX_ORGS_PER_USER} teams.`);
  }
  const org = await db.insert('orgs', { id: newId(), name: name.text, seats: 0, plan_expires_at: null, created_by: c.userId, created_at: iso(c.now) });
  await db.insert('org_members', { id: newId(), org_id: org.id, user_id: c.userId, role: 'admin', joined_at: iso(c.now) });
  return ok({ id: org.id, name: org.name }, 201);
}

export async function listMyOrgs(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const mine = await db.select('org_members', { user_id: c.userId });
  const teams = [];
  for (const m of mine) {
    const org = await selectOne(db, 'orgs', { id: m.org_id });
    if (!org) continue;
    const members = await db.select('org_members', { org_id: org.id });
    teams.push({
      id: org.id as string,
      name: org.name as string,
      role: m.role as 'admin' | 'member',
      memberCount: members.length,
      planActive: planActive(org, c.now),
      ...(m.role === 'admin' ? { seats: org.seats as number, planExpiresAt: (org.plan_expires_at ?? null) as string | null } : {}),
    });
  }
  return ok({ teams });
}

const inviteSchema = z.object({ email: z.string().trim().email().max(254), role: z.enum(['admin', 'member']).default('member') });

/**
 * POST /teams/:id/invites { email, role }. Stores only hashes of the token and of the email. With a mailer the
 * token goes by email and is never returned; without one it is returned once to the admin (development).
 */
export async function inviteMember(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const a = await adminOf(c);
  if (!a) return notFound('that team');
  const p = parse(inviteSchema, c.body);
  if (!p.ok) return p.reply;
  if (!planActive(a.org, c.now)) return fail(402, 'team_plan_inactive', 'This team has no active plan. Ask us to set up seats.');
  const members = await db.select('org_members', { org_id: a.org.id });
  const pending = (await db.select('org_invites', { org_id: a.org.id, accepted_at: null })).filter((i) => Date.parse(i.expires_at) > c.now);
  const eh = await emailHash(p.data.email);
  if (pending.some((i) => i.email_hash === eh)) return fail(409, 'already_invited', 'That address already has an open invite.');
  if (members.length + pending.length >= a.org.seats) return fail(402, 'no_seats', 'All seats are taken. Remove a member or an invite first.');

  const token = randomToken(32);
  const expiresAt = iso(c.now + INVITE_TTL_MS);
  const row = await db.insert('org_invites', {
    id: newId(), org_id: a.org.id, email_hash: eh, token_hash: await sha256Hex(token), role: p.data.role, expires_at: expiresAt, accepted_at: null, created_by: c.userId, created_at: iso(c.now),
  });
  if (!c.deps.mailer) return ok({ id: row.id, expiresAt, token }, 201);
  try {
    await c.deps.mailer.sendInvite({ email: p.data.email.trim(), token, orgName: a.org.name, role: p.data.role, expiresAt });
  } catch {
    await db.delete('org_invites', { id: row.id });
    return fail(502, 'mail_failed', 'The invite email could not be sent. Try again.');
  }
  return ok({ id: row.id, expiresAt }, 201);
}

export async function listInvites(c: Ctx): Promise<Reply> {
  const a = await adminOf(c);
  if (!a) return notFound('that team');
  const rows = await c.deps.db.select('org_invites', { org_id: a.org.id, accepted_at: null }, { order: [{ col: 'created_at', asc: false }] });
  return ok({ invites: rows.filter((i) => Date.parse(i.expires_at) > c.now).map((i) => ({ id: i.id, role: i.role, expiresAt: i.expires_at, createdAt: i.created_at })) });
}

export async function revokeInvite(c: Ctx): Promise<Reply> {
  const a = await adminOf(c);
  if (!a || !UUID.safeParse(c.params.inviteId).success) return notFound('that invite');
  const n = await c.deps.db.delete('org_invites', { id: c.params.inviteId!, org_id: a.org.id });
  return n ? ok({ revoked: true }) : notFound('that invite');
}

/** POST /teams/invites/accept { token }. */
export async function acceptInvite(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(z.object({ token: z.string().min(20).max(200) }), c.body);
  if (!p.ok) return p.reply;
  const inv = await selectOne(db, 'org_invites', { token_hash: await sha256Hex(p.data.token) });
  if (!inv || inv.accepted_at || Date.parse(inv.expires_at) <= c.now) return notFound('that invite');
  if (c.deps.userEmail) {
    const email = await c.deps.userEmail(c.userId);
    if (!email || (await emailHash(email)) !== inv.email_hash) return notFound('that invite');
  }
  const org = await selectOne(db, 'orgs', { id: inv.org_id });
  if (!org) return notFound('that invite');
  if (!(await memberOf(db, org.id, c.userId))) {
    // The invite already holds a seat; only a plan that shrank since can refuse.
    const members = await db.select('org_members', { org_id: org.id });
    if (planActive(org, c.now) && members.length >= org.seats) return fail(402, 'no_seats', 'This team has no free seat right now.');
    try {
      await db.insert('org_members', { id: newId(), org_id: org.id, user_id: c.userId, role: inv.role, joined_at: iso(c.now) });
    } catch (e) {
      if (!(e instanceof UniqueViolation)) throw e;
    }
  }
  await db.update('org_invites', { id: inv.id }, { accepted_at: iso(c.now) });
  return ok({ id: org.id, name: org.name });
}

export async function listMembers(c: Ctx): Promise<Reply> {
  const a = await adminOf(c);
  if (!a) return notFound('that team');
  const members = await c.deps.db.select('org_members', { org_id: a.org.id }, { order: [{ col: 'joined_at' }, { col: 'id' }] });
  const names = await displayNames(c.deps.db, members.map((m) => m.user_id));
  return ok({ members: members.map((m) => ({ memberId: m.id, displayName: names.get(m.user_id)!, role: m.role, joinedAt: m.joined_at, isMe: m.user_id === c.userId })) });
}

async function guardLastAdmin(db: Db, target: Row): Promise<Reply | null> {
  return target.role === 'admin' && (await adminCount(db, target.org_id)) <= 1
    ? fail(409, 'last_admin', 'A team needs at least one admin. Make someone else an admin first.')
    : null;
}

export async function removeMember(c: Ctx): Promise<Reply> {
  const a = await adminOf(c);
  const target = a && UUID.safeParse(c.params.memberId).success ? await selectOne(c.deps.db, 'org_members', { id: c.params.memberId!, org_id: a.org.id }) : null;
  if (!a || !target) return notFound('that member');
  const last = await guardLastAdmin(c.deps.db, target);
  if (last) return last;
  await c.deps.db.delete('org_members', { id: target.id });
  return ok({ removed: true });
}

export async function leaveOrg(c: Ctx): Promise<Reply> {
  const me = await memberOf(c.deps.db, c.params.id!, c.userId);
  if (!me) return notFound('that team');
  const last = await guardLastAdmin(c.deps.db, me);
  if (last) return last;
  await c.deps.db.delete('org_members', { id: me.id });
  return ok({ left: true });
}

export async function setMemberRole(c: Ctx): Promise<Reply> {
  const a = await adminOf(c);
  const p = parse(z.object({ role: z.enum(['admin', 'member']) }), c.body);
  if (!p.ok) return p.reply;
  const target = a && UUID.safeParse(c.params.memberId).success ? await selectOne(c.deps.db, 'org_members', { id: c.params.memberId!, org_id: a.org.id }) : null;
  if (!a || !target) return notFound('that member');
  if (p.data.role === 'member') {
    const last = await guardLastAdmin(c.deps.db, target);
    if (last) return last;
  }
  await c.deps.db.update('org_members', { id: target.id }, { role: p.data.role });
  return ok({ role: p.data.role });
}

/**
 * GET /teams/:id/progress. Admins only. Per member: levels done, readiness (0 to 100) and last active time.
 * No emails, no user ids, no answers. The same figures are shown to the member in the app's team screen.
 */
export async function teamProgress(c: Ctx): Promise<Reply> {
  const a = await adminOf(c);
  if (!a) return notFound('that team');
  const members = await c.deps.db.select('org_members', { org_id: a.org.id }, { order: [{ col: 'joined_at' }, { col: 'id' }] });
  const names = await displayNames(c.deps.db, members.map((m) => m.user_id));
  const rows = await Promise.all(
    members.map(async (m) => {
      const s = await playerStats(c.deps, m.user_id, c.now);
      return {
        memberId: m.id as string,
        displayName: names.get(m.user_id)!,
        role: m.role as 'admin' | 'member',
        levelsDone: s.levelsDone,
        readiness: s.readiness,
        lastActiveAt: s.lastActiveAt === null ? null : iso(s.lastActiveAt),
      };
    }),
  );
  const n = rows.length || 1;
  const weekAgo = c.now - 7 * 24 * 3_600_000;
  return ok({
    team: { id: a.org.id, name: a.org.name },
    members: rows,
    summary: {
      memberCount: rows.length,
      activeLast7Days: rows.filter((r) => r.lastActiveAt !== null && Date.parse(r.lastActiveAt) >= weekAgo).length,
      averageLevelsDone: Math.round((rows.reduce((s, r) => s + r.levelsDone, 0) / n) * 10) / 10,
      averageReadiness: Math.round(rows.reduce((s, r) => s + r.readiness, 0) / n),
    },
  });
}
