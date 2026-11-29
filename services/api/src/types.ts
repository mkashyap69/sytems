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

/** Persistence port. The sync handler never touches a database directly. */
export interface EventRepository {
  /** Insert events for the user, ignoring ids that already exist. Returns the ids actually inserted. */
  insertEvents(userId: string, events: readonly GameEvent[], receivedAt: number): Promise<string[]>;
  /** All stored events for the user (any order). */
  listEvents(userId: string): Promise<GameEvent[]>;
  /** Store the derived state cache. */
  saveState(userId: string, state: PlayerState, updatedAt: number): Promise<void>;
}
