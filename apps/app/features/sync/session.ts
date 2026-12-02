// What happens when the signed-in user changes. One place decides, in this order, so no event crosses between accounts:
//  1. stop sending (detach the previous user's client),
//  2. put the new user's local log on screen (features/progress/namespace.ts),
//  3. attach the new user's own client and queue that log into it (ids make this idempotent),
//  4. sync.
// Calls are queued, so two quick changes (sign out, then continue as guest) run in order.
import type { GameEvent } from '@stackopolis/game-core/core';
import type { ProfileSlots, SlotChange } from '../progress/namespace';
import type { ClientSwitcher } from './switcher';
import type { SyncReason } from './scheduler';

export interface SessionAccount {
  userId: string;
  isAnonymous: boolean;
  getToken(): Promise<string>;
}

export function createSessionSync(opts: {
  slots: ProfileSlots;
  switcher: ClientSwitcher;
  /** The log now on screen. */
  events(): readonly GameEvent[];
  scheduler: {
    setSignedIn(v: boolean): void;
    enqueue(...e: GameEvent[]): Promise<void>;
    trigger(reason: SyncReason): Promise<unknown>;
  } | null;
}) {
  const { slots, switcher, scheduler } = opts;
  let queue: Promise<unknown> = Promise.resolve();

  async function apply(acc: SessionAccount | null): Promise<SlotChange> {
    switcher.use(null);
    scheduler?.setSignedIn(false);
    const { change } = await slots.select(acc ? { userId: acc.userId, isAnonymous: acc.isAnonymous } : null);
    if (!acc) return change;
    // Only this user's own getToken: if the session has moved on to someone else, the token call fails instead of
    // sending this user's events under another identity.
    switcher.use({ userId: acc.userId, getToken: acc.getToken });
    scheduler?.setSignedIn(true);
    const refused = await switcher.rejectedIds();
    await scheduler?.enqueue(...opts.events().filter((e) => !refused.has(e.id)));
    return change;
  }

  return {
    /** Call whenever the signed-in user changes (the account controller's setAccount hook). */
    select(acc: SessionAccount | null): Promise<SlotChange> {
      const run = queue.then(() => apply(acc));
      queue = run.catch(() => {});
      return run;
    },
    /** Resolves when every queued change has been applied. */
    settled: () => queue,
  };
}

export type SessionSync = ReturnType<typeof createSessionSync>;
