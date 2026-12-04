import type { GameEvent, PlayerState } from '@stackopolis/game-core';
import type { EventPosition, EventRepository } from '../types';
import { param, toMs } from './sql';
import type { Sql } from './sql';

interface Row {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  client_at: string | Date;
}

export function rowToEvent(row: Row): GameEvent {
  return { ...row.payload, id: row.id, type: row.type, at: toMs(row.client_at) } as GameEvent;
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

const CHUNK = 500;
const COLS = 'id, type, payload, client_at';

export class PgEventRepository implements EventRepository {
  constructor(private readonly sql: Sql) {}

  async insertEvents(userId: string, events: readonly GameEvent[], receivedAt: number): Promise<string[]> {
    const inserted: string[] = [];
    for (let i = 0; i < events.length; i += CHUNK) {
      const rows = events.slice(i, i + CHUNK).map((e) => eventToRow(userId, e, receivedAt));
      const params: unknown[] = [];
      const values = rows.map((r) => {
        const base = params.length;
        params.push(r.id, r.user_id, r.type, param(r.payload), r.client_at, r.received_at);
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
      });
      // ON CONFLICT (user_id, id) DO NOTHING: ids are unique per user, not globally. RETURNING lists only inserted rows.
      const res = await this.sql.query<{ id: string }>(
        `insert into progress_events (id, user_id, type, payload, client_at, received_at) values ${values.join(', ')}
         on conflict (user_id, id) do nothing returning id`,
        params,
      );
      inserted.push(...res.rows.map((r) => r.id));
    }
    return inserted;
  }

  async listEvents(userId: string): Promise<GameEvent[]> {
    const res = await this.sql.query<Row>(`select ${COLS} from progress_events where user_id = $1 order by client_at, id`, [userId]);
    return res.rows.map(rowToEvent);
  }

  async listEventsPage(userId: string, after: EventPosition | null, limit: number): Promise<GameEvent[]> {
    const lim = Math.max(1, Math.floor(limit));
    const res = after
      ? await this.sql.query<Row>(
          // Keyset pagination on the (user_id, client_at, id) index. `id` is validated as a uuid by the caller.
          `select ${COLS} from progress_events where user_id = $1
             and (client_at > $2::timestamptz or (client_at = $2::timestamptz and id > $3::uuid))
           order by client_at, id limit $4`,
          [userId, new Date(after.at).toISOString(), after.id, lim],
        )
      : await this.sql.query<Row>(`select ${COLS} from progress_events where user_id = $1 order by client_at, id limit $2`, [userId, lim]);
    return res.rows.map(rowToEvent);
  }

  async saveState(userId: string, state: PlayerState, updatedAt: number): Promise<void> {
    await this.sql.query(
      `insert into player_state (user_id, state, version, updated_at) values ($1, $2, 1, $3)
       on conflict (user_id) do update set state = excluded.state, version = player_state.version + 1, updated_at = excluded.updated_at`,
      [userId, param(state), new Date(updatedAt).toISOString()],
    );
  }
}
