// One sync client (outbox plus last server state) per signed-in user, so one account's events can never be sent as
// another's. The scheduler talks to the switcher as if it were a single client; it forwards to the active user's client
// and does nothing while nobody is signed in. Pure: the client factory is injected.
import type { Account, FlushResult, GameEvent, HydrateResult, PlayerState } from '@stackopolis/api-client';
import { initialState } from '@stackopolis/game-core/core';
import type { SyncClientLike } from './scheduler';

export interface UserClient extends SyncClientLike {
  setAccount(account: Account | null): void;
  upgradeGuest(account: Account): Promise<FlushResult>;
  rejected(): Promise<{ id: string }[]>;
  hydrate(localEvents: readonly GameEvent[]): Promise<HydrateResult>;
}

const NOT_SIGNED_IN: FlushResult = { ok: false, reason: 'guest', sent: 0, rejected: [] };

export function createClientSwitcher(create: (userId: string) => UserClient) {
  const clients = new Map<string, UserClient>();
  let active: { userId: string; client: UserClient } | null = null;
  const forUser = (userId: string) => {
    let c = clients.get(userId);
    if (!c) clients.set(userId, (c = create(userId)));
    return c;
  };

  const facade: SyncClientLike = {
    enqueue: async (e: GameEvent) => void (await active?.client.enqueue(e)),
    flush: async () => (active ? active.client.flush() : NOT_SIGNED_IN),
    pending: async () => (active ? active.client.pending() : []),
    getState: async (): Promise<PlayerState> => (active ? active.client.getState() : initialState()),
  };

  return {
    client: facade,
    activeUserId: () => active?.userId ?? null,
    /** The signed-in user's own client (for leagues and the Daily Incident), or null when nobody is signed in. */
    current: (): UserClient | null => active?.client ?? null,
    /**
     * Makes this user's client the active one (null: nobody). The previous client is detached first, so it cannot
     * flush again until its user signs back in. Its unsent events stay in its own outbox.
     */
    use(account: Account | null): UserClient | null {
      active?.client.setAccount(null);
      if (!account) {
        active = null;
        return null;
      }
      const client = forUser(account.userId);
      client.setAccount(account);
      active = { userId: account.userId, client };
      return client;
    },
    /** Events the active user's server already refused for good. */
    async rejectedIds(): Promise<Set<string>> {
      return new Set((await (active?.client.rejected() ?? Promise.resolve([]))).map((r) => r.id));
    },
    /**
     * Downloads this user's server log and merges it with `local`. Only for the user who is active right now: after a
     * switch to someone else the answer is 'guest' (no download), so a slow request can never feed another account.
     */
    hydrate(userId: string, local: readonly GameEvent[]): Promise<HydrateResult> {
      if (!active || active.userId !== userId) return Promise.resolve({ ok: false, reason: 'guest' });
      return active.client.hydrate(local);
    },
    upgradeGuest(account: Account): Promise<FlushResult> {
      const c = active && active.userId === account.userId ? active.client : this.use(account);
      return c ? c.upgradeGuest(account) : Promise.resolve(NOT_SIGNED_IN);
    },
  };
}

export type ClientSwitcher = ReturnType<typeof createClientSwitcher>;
