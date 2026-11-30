import type { GameEvent, PlayerState } from '@stackopolis/game-core';

export interface Rejection {
  id: string;
  reason: string;
}

export interface SyncResponse {
  accepted: string[];
  duplicate: string[];
  rejected: Rejection[];
  state: PlayerState;
  /** Epoch ms on the server. */
  serverTime: number;
}

export interface PullResponse {
  /** Events in stable (at, id) order. */
  events: GameEvent[];
  /** Pass as `after` to get the next page; null when this was the last page. */
  nextCursor: string | null;
  state: PlayerState;
  serverTime: number;
}

/** Position in the (client_at, id) ordering. */
export interface EventPosition {
  at: number;
  id: string;
}

/** Persistence port. The sync handler never touches a database directly. */
export interface EventRepository {
  /** Insert events for the user, ignoring ids that already exist. Returns the ids actually inserted. */
  insertEvents(userId: string, events: readonly GameEvent[], receivedAt: number): Promise<string[]>;
  /** All stored events for the user (any order). */
  listEvents(userId: string): Promise<GameEvent[]>;
  /** Up to `limit` events strictly after `after` (null = from the start), ordered by (at, id). */
  listEventsPage(userId: string, after: EventPosition | null, limit: number): Promise<GameEvent[]>;
  /** Store the derived state cache. */
  saveState(userId: string, state: PlayerState, updatedAt: number): Promise<void>;
}
