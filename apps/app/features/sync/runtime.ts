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
import { progress } from '../progress';
import { serverDifferences } from './diff';
import { onEventRecorded } from './bridge';
import { createSyncScheduler, type SyncReason, type SyncScheduler, type SyncStatus } from './scheduler';

const storage = { getItem, setItem, removeItem };
const setup = syncSetup(config);

const client = setup ? new ApiClient({ baseUrl: setup.baseUrl, storage, clock: { now: appNow, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) } }) : null;

export const scheduler: SyncScheduler | null = client
  ? createSyncScheduler({
      client,
      now: appNow,
      timers: { setInterval: (f, ms) => setInterval(f, ms), clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>) },
      // The device keeps showing its own event log; server-authoritative differences only go to a dev log for now.
      onServerState(server) {
        const diffs = serverDifferences(progress.getSnapshot().state, server, appNow());
        if (__DEV__ && diffs.length > 0) console.debug(`[sync] server differs from this device: ${diffs.join('; ')}`);
      },
    })
  : null;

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
    setAccount(acc) {
      client?.setAccount(acc);
      scheduler?.setSignedIn(acc !== null);
      if (acc) void scheduler?.trigger('account');
    },
    async upgraded(acc) {
      await client?.upgradeGuest(acc);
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
  if (started || !scheduler || !client) return;
  started = true;
  void (async () => {
    await progress.load();
    // Events from before sync existed (or recorded while signed out) join the outbox. Ids make this idempotent.
    const refused = new Set((await client.rejected()).map((r) => r.id));
    await scheduler.enqueue(...progress.getSnapshot().events.filter((e) => !refused.has(e.id)));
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
