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
import { slotKeyForUser } from '../progress/namespace';
import { createHydrator, type HydrationState } from './hydrate';
import { createEngagementApi, type EngagementApi } from '../engagement/api';
import { createAiApi, type AiApi } from '../ai/api';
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

let markAccountReady: () => void = () => {};
const accountReady = new Promise<void>((r) => (markAccountReady = r));

/** Leagues and Daily Incident calls for the signed-in user (guest answers for everyone else). */
export const engagementApi: EngagementApi = createEngagementApi(
  () => switcher.current() as unknown as EngagementApi | null,
  // Without a sync setup nobody can sign in, so there is nothing to wait for.
  () => (setup ? accountReady : Promise.resolve()),
);

/** AI mock interviews and the plan check for the signed-in user (guest answers for everyone else). */
export const aiApi: AiApi = createAiApi(
  () => switcher.current() as unknown as AiApi | null,
  // Without a sync setup nobody can sign in, so there is nothing to wait for.
  () => (setup ? accountReady : Promise.resolve()),
);
let anonymous: ApiClient | null = null;
/**
 * The full client of whoever is signed in (guests are anonymous accounts, so they count). With nobody signed in, a client
 * that can still open shared links; its other calls answer 'guest'. Null when sync is not configured. A page opened
 * straight from a link waits a moment (up to 5 s) for the first sign-in to finish.
 */
export async function communityClient(): Promise<ApiClient | null> {
  if (!setup) return null;
  const pendingSignIn = () => {
    const s = account.getState().status;
    return s === 'starting' || ((s === 'guest' || s === 'member') && !switcher.current());
  };
  for (let waited = 0; waited < 5000 && pendingSignIn(); waited += 25) await new Promise((r) => setTimeout(r, 25));
  const current = switcher.current() as unknown as ApiClient | null;
  if (current) return current;
  anonymous ??= new ApiClient({
    baseUrl: setup.baseUrl,
    storage,
    namespace: 'stackopolis.sync.anonymous',
    clock: { now: appNow, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) },
  });
  return anonymous;
}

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

// Progress download for members (new device, empty or old local log). Never touches a guest log; see hydrate.ts.
export const hydrator = createHydrator({
  switcher,
  store: progress,
  storage,
  slotKeyForUser,
  now: appNow,
  timers: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) },
});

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
      const change = await session.select(acc); // log on screen + client switched; see features/sync/session.ts
      if (!acc) hydrator.stop();
      // A guest and a guest that just became a member already hold their whole log: nothing to download.
      else if (acc.isAnonymous || change === 'upgraded') void scheduler?.trigger('account');
      else
        // Download first, then send: the pull marks what the server already has, so only new events go up.
        void hydrator.run(acc).then(
          () => scheduler?.trigger('account'),
          () => scheduler?.trigger('account'),
        );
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

/** After the server deleted the account: end the local sign-in (progress on this device stays). */
export async function signOutLocal(): Promise<void> {
  await account.signOut();
}

let started = false;
export function startServices(): void {
  if (started || !scheduler) return;
  started = true;
  void (async () => {
    await progress.load();
    // account.start() reports the signed-in user, which puts that user's log on screen and queues it for sync.
    try {
      await account.start();
    } finally {
      markAccountReady();
    }
    scheduler.start();
    void scheduler.trigger('start');
  })();
  AppState.addEventListener('change', (s) => {
    if (s === 'active') {
      const again = hydrator.retryNow();
      void (again ? again.then(() => scheduler.trigger('foreground')) : scheduler.trigger('foreground'));
    }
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
const IDLE_HYDRATION: HydrationState = { status: 'idle', userId: null };
/** "Restoring your progress..." while a member's download runs (or waits to retry). */
export function useHydration(): HydrationState {
  return useSyncExternalStore((l) => hydrator.subscribe(l), hydrator.getState, () => IDLE_HYDRATION);
}
export function useAccount(): AccountState {
  return useSyncExternalStore((l) => account.subscribe(l), account.getState, () => OFF);
}
