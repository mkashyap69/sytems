import { replay } from '@stackopolis/game-core';
import type { EventPosition, EventRepository, PullResponse } from './types';

export const DEFAULT_PULL_LIMIT = 200;
export const MAX_PULL_LIMIT = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opaque cursor: base64url of "<at>|<id>". */
export function encodeCursor(p: EventPosition): string {
  return btoa(`${p.at}|${p.id}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeCursor(cursor: string): EventPosition | null {
  try {
    const b64 = cursor.replace(/-/g, '+').replace(/_/g, '/');
    const [at, id, extra] = atob(b64).split('|');
    if (extra !== undefined || at === undefined || id === undefined) return null;
    if (!/^\d{1,16}$/.test(at) || !UUID.test(id)) return null;
    return { at: Number(at), id: id.toLowerCase() };
  } catch {
    return null;
  }
}

export interface PullInput {
  userId: string;
  /** Raw query values (null when absent). */
  after: string | null;
  limit: string | null;
  repo: EventRepository;
  now: number;
}

export type PullResult = { status: 200; body: PullResponse } | { status: 400; body: { error: string } };

/** GET /sync/events?after=<cursor>&limit=<n>. Returns the caller's events in (at, id) order. */
export async function handlePull({ userId, after, limit, repo, now }: PullInput): Promise<PullResult> {
  let size = DEFAULT_PULL_LIMIT;
  if (limit !== null && limit !== '') {
    if (!/^\d+$/.test(limit) || Number(limit) < 1) return { status: 400, body: { error: 'limit must be a positive integer' } };
    size = Math.min(Number(limit), MAX_PULL_LIMIT);
  }
  let pos: EventPosition | null = null;
  if (after !== null && after !== '') {
    pos = decodeCursor(after);
    if (!pos) return { status: 400, body: { error: 'invalid cursor' } };
  }
  const rows = await repo.listEventsPage(userId, pos, size + 1);
  const events = rows.slice(0, size);
  const last = events[events.length - 1];
  const nextCursor = rows.length > size && last ? encodeCursor({ at: last.at, id: last.id }) : null;
  // Server state reflects the whole log, not just this page.
  const state = replay(await repo.listEvents(userId));
  return { status: 200, body: { events, nextCursor, state, serverTime: now } };
}
