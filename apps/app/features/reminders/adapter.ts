// Turns game-core's planNotifications into scheduled local notifications. The notifications module (expo-notifications on
// native) is injected behind a small interface, so this is tested with a fake. Only notifications whose id starts with
// ID_PREFIX are ever touched.
import { localDate, type PlayerState } from '@stackopolis/game-core/core';
import { planNotifications, type NotificationPrefs, type PlannedNotification } from '@stackopolis/game-core/notifications';
import { reminderCopy } from './copy';
import { EMPTY_TRACKER, markOpened, parseTracker, resetOnActivity, resolveDue, setPlanned, type TrackerState } from './tracker';

export const ID_PREFIX = 'stackopolis:';
export const TRACKER_KEY = 'stackopolis.reminders.tracker.v1';

export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface ScheduledReminder {
  id: string;
  /** Epoch ms it will fire, or null when unknown. */
  at: number | null;
}

/** What the adapter needs from the platform. */
export interface NotificationsModule {
  getPermission(): Promise<PermissionStatus>;
  requestPermission(): Promise<PermissionStatus>;
  /** Only this app's reminders (ids starting with ID_PREFIX). */
  listScheduled(): Promise<ScheduledReminder[]>;
  schedule(n: { id: string; at: number; title: string; body: string }): Promise<void>;
  cancel(id: string): Promise<void>;
  /** The player tapped a reminder (id as scheduled). Returns an unsubscribe function. */
  onOpened(fn: (id: string) => void): () => void;
  /** The reminder that launched the app, if any (id as scheduled). */
  lastOpened(): Promise<string | null>;
}

export type SyncOutcome =
  | { status: 'unsupported' }
  | { status: 'no-permission'; cancelled: number }
  | { status: 'ok'; scheduled: number; cancelled: number; kept: number };

export type ReminderSettings = Omit<NotificationPrefs, 'tz' | 'ignoredInARow'>;

/** No reminders at night unless the player's own time says otherwise. */
export const DEFAULT_QUIET_HOURS = { start: '22:00', end: '08:00' } as const;

export function reminderSettings(reminderTime: string | null): ReminderSettings {
  return { enabled: reminderTime !== null, reminderTime: reminderTime ?? '19:00', quietHours: { ...DEFAULT_QUIET_HOURS } };
}

const idOf = (key: string) => `${ID_PREFIX}${key}`;
const keyOf = (id: string) => id.slice(ID_PREFIX.length);

export function createReminderAdapter(opts: {
  module: NotificationsModule | null;
  storage: { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> };
  now(): number;
}) {
  const { module: mod, storage } = opts;
  let tracker: TrackerState | null = null;
  let chain: Promise<unknown> = Promise.resolve();
  let unsubscribe: (() => void) | null = null;
  const listeners = new Set<() => void>();

  const load = async () => (tracker ??= parseTracker(await storage.getItem(TRACKER_KEY)));
  const save = async (t: TrackerState) => {
    tracker = t;
    await storage.setItem(TRACKER_KEY, JSON.stringify(t));
    listeners.forEach((l) => l());
  };
  /** Runs one step at a time, so a tap and a sync never interleave. */
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn);
    chain = run.catch(() => {});
    return run;
  };

  const api = {
    supported: mod !== null,
    permission: () => (mod ? mod.getPermission() : Promise.resolve<PermissionStatus>('denied')),
    /** Asks the system for permission (the end of onboarding's reminder step). */
    requestPermission: () => (mod ? mod.requestPermission() : Promise.resolve<PermissionStatus>('denied')),
    /** Consecutive ignored reminders so far. */
    async ignoredInARow() {
      return (await load()).ignoredInARow;
    },
    /** A reminder was tapped. */
    opened(id: string): Promise<void> {
      return serial(async () => {
        if (!id.startsWith(ID_PREFIX)) return;
        await save(markOpened(await load(), keyOf(id)));
      });
    },
    /**
     * Listens for taps while the app runs and picks up the tap that launched it. Call once at start.
     * The launch tap is handled before any sync so it is not counted as ignored.
     */
    start(): Promise<void> {
      if (!mod || unsubscribe) return Promise.resolve();
      unsubscribe = mod.onOpened((id) => void api.opened(id));
      return mod.lastOpened().then((id) => (id ? api.opened(id) : undefined)).catch(() => {});
    },
    /**
     * Makes the scheduled notifications match the plan. Call after progress changes, on foreground and after the
     * permission answer. Ignored reminders (due and not tapped) are counted first so the planner can back off.
     */
    sync(state: PlayerState, settings: ReminderSettings): Promise<SyncOutcome> {
      return serial(async () => {
        if (!mod) return { status: 'unsupported' } as const;
        const now = opts.now();
        const existing = await mod.listScheduled();
        if ((await mod.getPermission()) !== 'granted') {
          for (const e of existing) await mod.cancel(e.id);
          return { status: 'no-permission', cancelled: existing.length } as const;
        }

        let t = resolveDue(await load(), now);
        const tz = state.settings.tz;
        if (t.lastIgnoredAt !== null) {
          const lastDay = Object.keys(state.days).filter((d) => (state.days[d]?.xp ?? 0) > 0).sort().at(-1);
          t = resetOnActivity(t, lastDay !== undefined && lastDay > localDate(t.lastIgnoredAt, tz));
        }

        const plan = planNotifications(state, { ...settings, tz, ignoredInARow: t.ignoredInARow }, now);
        const want = new Map(plan.map((p) => [idOf(p.key), p]));
        let cancelled = 0;
        let kept = 0;
        const have = new Set<string>();
        for (const e of existing) {
          const p = want.get(e.id);
          if (p && e.at === p.at) {
            kept++;
            have.add(e.id);
          } else {
            await mod.cancel(e.id);
            cancelled++;
          }
        }
        let scheduled = 0;
        for (const [id, p] of want) {
          if (have.has(id)) continue;
          await mod.schedule({ id, at: p.at, ...reminderCopy(p.kind, p.variant) });
          scheduled++;
        }
        await save(setPlanned(t, plan.map((p: PlannedNotification) => ({ key: p.key, at: p.at })), now));
        return { status: 'ok', scheduled, cancelled, kept } as const;
      });
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    stop() {
      unsubscribe?.();
      unsubscribe = null;
    },
  };
  return api;
}

export type ReminderAdapter = ReturnType<typeof createReminderAdapter>;
export { EMPTY_TRACKER };
