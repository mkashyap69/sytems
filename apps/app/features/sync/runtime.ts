// Wires the app's sync and account services from the build-time config. With no config, nothing here does anything:
// the app is an offline guest and every export is inert.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { ApiClient } from '@stackopolis/api-client';
import { getItem, removeItem, setItem } from '../../platform/storage';
import { randomUuid } from '../../platform/uuid';
import { createAccountController, OFF, type AccountController, type AccountState } from '../account/controller';
import { FakeAuth } from '../account/fake';
import { createSupabaseAuth } from '../account/supabase';
import type { AuthService } from '../account/types';
import { config, syncSetup } from '../config/env';
import { appNow } from '../progress/clock';
import { progress, profileSlots } from '../progress';
import { createEngagementApi, type EngagementApi } from '../engagement/api';
import { createSessionSync } from './session';
import { createClientSwitcher } from './switcher';
import { serverDifferences } from './diff';
import { onEventRecorded } from './bridge';
import { createSyncScheduler, type SyncReason, type SyncScheduler, type SyncStatus } from './scheduler';

const storage = { getItem, setItem, removeItem };
const setup = syncSetup(config);

// One client (outbox, server state) per user, in its own storage namespace: nothing crosses between accounts.
const switcher = createClientSwitcher(
  (userId) =>
    new ApiClient({
      baseUrl: setup!.baseUrl,
      storage,
      namespace: `stackopolis.sync.${userId}`,
      clock: { now: appNow, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) },
    }),
);

/** Leagues and Daily Incident calls for the signed-in user (guest answers for everyone else). */
export const engagementApi: EngagementApi = createEngagementApi(() => switcher.current() as unknown as EngagementApi | null);

export const scheduler: SyncScheduler | null = setup
  ? createSyncScheduler({
      client: switcher.client,
      now: appNow,
      timers: { setInterval: (f, ms) => setInterval(f, ms), clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>) },
      // The device keeps showing its own event log; server-authoritative differences only go to a dev log for now.
      onServerState(server) {
        const diffs = serverDifferences(progress.getSnapshot().state, server, appNow());
        if (__DEV__ && diffs.length > 0) console.debug(`[sync] server differs from this device: ${diffs.join('; ')}`);
      },
    })
  : null;

const session = createSessionSync({ slots: profileSlots, switcher, events: () => progress.getSnapshot().events, scheduler });

const service: AuthService | null = !setup
  ? null
  : setup.auth === 'fake'
    ? new FakeAuth(storage, randomUuid)
    : createSupabaseAuth(config.supabaseUrl!, config.supabaseAnonKey!);

const SIGNED_OUT_KEY = 'stackopolis.account.signedOut.v1';

export const account: AccountController = createAccountController({
  service,
  signedOut: { get: async () => (await getItem(SIGNED_OUT_KEY)) === '1', set: (v) => (v ? setItem(SIGNED_OUT_KEY, '1') : removeItem(SIGNED_OUT_KEY)) },
  hooks: {
    async setAccount(acc) {
      if (!setup) return;
      await session.select(acc); // log on screen + client switched; see features/sync/session.ts
      if (acc) void scheduler?.trigger('account');
    },
    async upgraded(acc) {
      if (!setup) return;
      await session.settled();
      await switcher.upgradeGuest(acc);
      await scheduler?.trigger('account');
    },
  },
});

// Every recorded event also goes to the outbox. Registered at import so none is missed while services start.
let enqueued: Promise<unknown> = Promise.resolve();
onEventRecorded((e) => {
  if (scheduler) enqueued = enqueued.then(() => scheduler.enqueue(e)).catch(() => {});
});

let started = false;
export function startServices(): void {
  if (started || !scheduler) return;
  started = true;
  void (async () => {
    await progress.load();
    // account.start() reports the signed-in user, which puts that user's log on screen and queues it for sync.
    await account.start();
    scheduler.start();
    void scheduler.trigger('start');
  })();
  AppState.addEventListener('change', (s) => {
    if (s === 'active') void scheduler.trigger('foreground');
  });
}

/** Flush soon after something worth saving, such as a finished level. */
export async function syncSoon(reason: SyncReason = 'level'): Promise<void> {
  if (!scheduler) return;
  await enqueued;
  await scheduler.trigger(reason);
}

const NO_SYNC: SyncStatus = { enabled: false, signedIn: false, pending: 0, lastSyncedAt: null, lastFailed: false, syncing: false };
const never = () => () => {};

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(scheduler ? (l) => scheduler.subscribe(l) : never, () => scheduler?.getStatus() ?? NO_SYNC, () => NO_SYNC);
}
export function useAccount(): AccountState {
  return useSyncExternalStore((l) => account.subscribe(l), account.getState, () => OFF);
}
