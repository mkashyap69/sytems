import { replay } from '@stackopolis/game-core';
import { z } from 'zod';
import { deleteBlueprintCascade } from './blueprints';
import type { Ctx } from './context';
import type { Db } from './db';
import { FORMER_REVIEWER } from './reviews';
import { removeFromGuild } from './social';
import { displayNames } from './moderation';
import { fail, iso, ok, parse } from './util';
import type { Reply } from './util';

/** Tables that hold one player's own rows, and the column that points at them. Export reads them, deletion clears them. */
const OWN_TABLES: { key: string; table: string; col: string }[] = [
  { key: 'profile', table: 'profiles', col: 'user_id' },
  { key: 'socialProfile', table: 'social_profiles', col: 'user_id' },
  { key: 'blueprints', table: 'blueprints', col: 'user_id' },
  { key: 'reviewRequests', table: 'review_requests', col: 'owner_id' },
  { key: 'reviewsWritten', table: 'design_reviews', col: 'reviewer_id' },
  { key: 'reportsFiled', table: 'reports', col: 'reporter_id' },
  { key: 'seasonalEventEntries', table: 'seasonal_event_entries', col: 'user_id' },
  { key: 'entitlement', table: 'entitlements', col: 'user_id' },
  { key: 'guildMembership', table: 'guild_members', col: 'user_id' },
  { key: 'teamMemberships', table: 'org_members', col: 'user_id' },
  { key: 'dailyIncidentSubmissions', table: 'daily_incident_submissions', col: 'user_id' },
  { key: 'leaguePlayer', table: 'league_players', col: 'user_id' },
  { key: 'leagueMemberships', table: 'league_members', col: 'user_id' },
  { key: 'aiUsage', table: 'ai_usage', col: 'user_id' },
  { key: 'aiEntitlement', table: 'ai_entitlements', col: 'user_id' },
  { key: 'aiInterviewSessions', table: 'ai_interview_sessions', col: 'user_id' },
  { key: 'moderatorGrant', table: 'moderators', col: 'user_id' },
];

/** GET /account/export. Everything we hold about the caller, as JSON. Other players appear by display name only. */
export async function exportAccount(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const data: Record<string, unknown> = { format: 1, exportedAt: iso(c.now) };
  for (const t of OWN_TABLES) data[t.key] = await db.select(t.table, { [t.col]: c.userId });

  const events = await c.deps.events.listEvents(c.userId);
  data.progress = { events, state: replay(events) };

  const friendships = [...(await db.select('friendships', { requester_id: c.userId })), ...(await db.select('friendships', { addressee_id: c.userId }))];
  const blocks = await db.select('blocks', { blocker_id: c.userId });
  const names = await displayNames(db, [...friendships.map((f) => (f.requester_id === c.userId ? f.addressee_id : f.requester_id)), ...blocks.map((b) => b.blocked_id)]);
  data.friendships = friendships.map((f) => ({
    status: f.status,
    direction: f.requester_id === c.userId ? 'sent' : 'received',
    with: names.get(f.requester_id === c.userId ? f.addressee_id : f.requester_id),
    createdAt: f.created_at,
  }));
  data.blocks = blocks.map((b) => ({ blocked: names.get(b.blocked_id), createdAt: b.created_at }));
  return ok(data);
}

const deleteSchema = z.object({ confirm: z.literal('DELETE MY ACCOUNT') });

/**
 * DELETE /account { confirm: "DELETE MY ACCOUNT" }.
 * - Blueprints, review requests, friendships, blocks, guild seat, progress and every other row of mine are deleted.
 * - Reviews I wrote stay for the people they help, but lose their author (shown as "Former citizen").
 * - Remix credits that name me are reset to "Former citizen".
 * - A guild I own passes to its longest-standing member (or closes); a team I am the last admin of must pass on admin
 *   first (409), unless I am its only member, in which case it closes.
 * The auth user is deleted last, which also removes progress events and the profile through the foreign keys.
 */
export async function deleteAccount(c: Ctx): Promise<Reply> {
  const { db } = c.deps;
  const p = parse(deleteSchema, c.body);
  if (!p.ok) return p.reply;
  if (!c.deps.deleteAuthUser) return fail(501, 'not_configured', 'Account deletion is not configured on this server.');

  const myOrgs = await db.select('org_members', { user_id: c.userId });
  for (const m of myOrgs) {
    if (m.role !== 'admin') continue;
    const others = (await db.select('org_members', { org_id: m.org_id })).filter((x) => x.user_id !== c.userId);
    if (others.length && !others.some((x) => x.role === 'admin')) {
      return fail(409, 'transfer_admin', 'You are the only admin of a team that has other members. Make someone else an admin first.');
    }
  }
  for (const m of myOrgs) {
    const others = (await db.select('org_members', { org_id: m.org_id })).filter((x) => x.user_id !== c.userId);
    if (!others.length) {
      await db.delete('org_invites', { org_id: m.org_id });
      await db.delete('org_members', { org_id: m.org_id });
      await db.delete('orgs', { id: m.org_id });
    }
  }

  const guild = await db.select('guild_members', { user_id: c.userId });
  for (const m of guild) await removeFromGuild(db, m);

  await anonymise(db, c.userId);
  for (const bp of await db.select('blueprints', { user_id: c.userId })) await deleteBlueprintCascade(db, bp);
  for (const f of [...(await db.select('friendships', { requester_id: c.userId })), ...(await db.select('friendships', { addressee_id: c.userId }))]) {
    await db.delete('friendships', { id: f.id });
  }
  await db.delete('blocks', { blocker_id: c.userId });
  await db.delete('blocks', { blocked_id: c.userId });
  for (const t of OWN_TABLES) {
    if (t.table === 'design_reviews' || t.table === 'reports') continue; // already anonymised above
    await db.delete(t.table, { [t.col]: c.userId });
  }
  await c.deps.deleteAuthUser(c.userId);
  return ok({ deleted: true });
}

/** Detach my authored reviews and reports from me, and scrub my name from remix credits. */
async function anonymise(db: Db, userId: string): Promise<void> {
  const mineReviews = await db.select('design_reviews', { reviewer_id: userId });
  if (mineReviews.length) await db.update('design_reviews', { reviewer_id: userId }, { reviewer_id: null });
  const mineReports = await db.select('reports', { reporter_id: userId });
  if (mineReports.length) await db.update('reports', { reporter_id: userId }, { reporter_id: null });
  for (const bp of await db.select('blueprints', { user_id: userId })) {
    await db.update('blueprints', { remix_of: bp.id }, { remixed_from_name: FORMER_REVIEWER });
  }
}
