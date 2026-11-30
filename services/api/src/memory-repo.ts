import type { GameEvent, PlayerState } from '@stackopolis/game-core';
import type { EventPosition, EventRepository } from './types';

/** In-memory repository for tests and local experiments. Ids are unique across users, like the table. */
export class InMemoryRepository implements EventRepository {
  readonly events = new Map<string, { userId: string; event: GameEvent; receivedAt: number }>();
  readonly states = new Map<string, PlayerState>();

  async insertEvents(userId: string, events: readonly GameEvent[], receivedAt: number): Promise<string[]> {
    const out: string[] = [];
    for (const event of events) {
      if (this.events.has(event.id)) continue;
      this.events.set(event.id, { userId, event, receivedAt });
      out.push(event.id);
    }
    return out;
  }
  async listEvents(userId: string): Promise<GameEvent[]> {
    return [...this.events.values()].filter((r) => r.userId === userId).map((r) => r.event);
  }
  async listEventsPage(userId: string, after: EventPosition | null, limit: number): Promise<GameEvent[]> {
    const all = await this.listEvents(userId);
    all.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const rest = after ? all.filter((e) => e.at > after.at || (e.at === after.at && e.id > after.id)) : all;
    return rest.slice(0, limit);
  }
  async saveState(userId: string, state: PlayerState): Promise<void> {
    this.states.set(userId, state);
  }
}
