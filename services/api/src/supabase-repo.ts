import type { GameEvent, PlayerState } from '@stackopolis/game-core';
import type { EventPosition, EventRepository } from './types';

/**
 * Minimal structural slice of supabase-js that the adapter needs, so this package does not
 * depend on it. Pass a service-role client (the function verifies the JWT itself, then
 * writes on the user's behalf and also owns player_state).
 */
export interface SupabaseLike {
  from(table: string): any;
}

const PAGE = 1000;

interface Row {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  client_at: string;
}

export function rowToEvent(row: Row): GameEvent {
  return { ...row.payload, id: row.id, type: row.type, at: Date.parse(row.client_at) } as GameEvent;
}

export function eventToRow(userId: string, e: GameEvent, receivedAt: number) {
  const { id, type, at, ...payload } = e;
  return {
    id,
    user_id: userId,
    type,
    payload,
    client_at: new Date(at).toISOString(),
    received_at: new Date(receivedAt).toISOString(),
  };
}

export class SupabaseRepository implements EventRepository {
  constructor(private readonly db: SupabaseLike) {}

  async insertEvents(userId: string, events: readonly GameEvent[], receivedAt: number): Promise<string[]> {
    const rows = events.map((e) => eventToRow(userId, e, receivedAt));
    // ignoreDuplicates => ON CONFLICT (user_id, id) DO NOTHING; ids are unique per user, not globally.
    // select returns only inserted rows.
    const { data, error } = await this.db
      .from('progress_events')
      .upsert(rows, { onConflict: 'user_id,id', ignoreDuplicates: true })
      .select('id');
    if (error) throw new Error(`insert events: ${error.message}`);
    return (data as { id: string }[]).map((r) => r.id);
  }

  async listEvents(userId: string): Promise<GameEvent[]> {
    const out: GameEvent[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.db
        .from('progress_events')
        .select('id,type,payload,client_at')
        .eq('user_id', userId)
        .order('client_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`list events: ${error.message}`);
      const rows = data as Row[];
      out.push(...rows.map(rowToEvent));
      if (rows.length < PAGE) return out;
    }
  }

  async listEventsPage(userId: string, after: EventPosition | null, limit: number): Promise<GameEvent[]> {
    let q = this.db
      .from('progress_events')
      .select('id,type,payload,client_at')
      .eq('user_id', userId)
      .order('client_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit);
    if (after) {
      // Keyset pagination on the (user_id, client_at, id) index. `id` is validated as a uuid by the caller.
      const t = new Date(after.at).toISOString();
      q = q.or(`client_at.gt.${t},and(client_at.eq.${t},id.gt.${after.id})`);
    }
    const { data, error } = await q;
    if (error) throw new Error(`list events page: ${error.message}`);
    return (data as Row[]).map(rowToEvent);
  }

  async saveState(userId: string, state: PlayerState, updatedAt: number): Promise<void> {
    const cur = await this.db.from('player_state').select('version').eq('user_id', userId).maybeSingle();
    if (cur.error) throw new Error(`read state: ${cur.error.message}`);
    const version = ((cur.data as { version: number } | null)?.version ?? 0) + 1;
    const { error } = await this.db
      .from('player_state')
      .upsert({ user_id: userId, state, version, updated_at: new Date(updatedAt).toISOString() }, { onConflict: 'user_id' });
    if (error) throw new Error(`save state: ${error.message}`);
  }
}
