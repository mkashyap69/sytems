import { replay } from '@stackopolis/game-core';
import type { GameEvent } from '@stackopolis/game-core';
import {
  MAX_AGE_MS,
  MAX_BATCH,
  MAX_FUTURE_MS,
  SERVER_ONLY_TYPES,
  gameEventSchema,
  syncRequestSchema,
} from './schema';
import type { EventRepository, Rejection, SyncResponse } from './types';

export interface SyncInput {
  /** Authenticated user id (verified JWT subject). */
  userId: string;
  /** Parsed JSON body. */
  body: unknown;
  repo: EventRepository;
  /** Epoch ms. Injected for tests. */
  now: number;
}

export type SyncResult =
  | { status: 200; body: SyncResponse }
  | { status: 400 | 413; body: { error: string } };

function rawId(raw: unknown): string {
  if (raw && typeof raw === 'object' && 'id' in raw && typeof (raw as { id: unknown }).id === 'string') {
    return (raw as { id: string }).id.slice(0, 64);
  }
  return '';
}

/** Pure sync logic over an injected repository. POST /events. */
export async function handleSync({ userId, body, repo, now }: SyncInput): Promise<SyncResult> {
  const req = syncRequestSchema.safeParse(body);
  if (!req.success) return { status: 400, body: { error: 'body must be { events: [...] }' } };
  if (req.data.events.length > MAX_BATCH) {
    return { status: 413, body: { error: `at most ${MAX_BATCH} events per batch` } };
  }

  const rejected: Rejection[] = [];
  const duplicate: string[] = [];
  const candidates: GameEvent[] = [];
  const inBatch = new Set<string>();

  for (const raw of req.data.events) {
    const parsed = gameEventSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      rejected.push({ id: rawId(raw), reason: `invalid: ${issue?.path.join('.') || 'event'} ${issue?.message ?? ''}`.trim() });
      continue;
    }
    const e: GameEvent = parsed.data;
    if (SERVER_ONLY_TYPES.includes(e.type)) {
      rejected.push({ id: e.id, reason: `type ${e.type} is server-issued` });
    } else if (e.at > now + MAX_FUTURE_MS) {
      rejected.push({ id: e.id, reason: 'client_at is more than 48h in the future' });
    } else if (e.at < now - MAX_AGE_MS) {
      rejected.push({ id: e.id, reason: 'client_at is older than 30 days' });
    } else if (inBatch.has(e.id)) {
      duplicate.push(e.id);
    } else {
      inBatch.add(e.id);
      candidates.push(e);
    }
  }

  const inserted = new Set(candidates.length ? await repo.insertEvents(userId, candidates, now) : []);
  const accepted: string[] = [];
  for (const e of candidates) (inserted.has(e.id) ? accepted : duplicate).push(e.id);

  // Server is authoritative: rebuild from the full log, never from client-sent state.
  const state = replay(await repo.listEvents(userId));
  if (accepted.length > 0) await repo.saveState(userId, state, now);

  return { status: 200, body: { accepted, duplicate, rejected, state, serverTime: now } };
}
