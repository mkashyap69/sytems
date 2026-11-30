// Remembers which reminders were scheduled and which were opened, so the planner can back off after ignored ones.
// "Opened" means the player tapped the notification. Pure: state in, state out.
export interface Tracked {
  key: string;
  at: number;
}
export interface TrackerState {
  /** Scheduled and not yet resolved. */
  pending: Tracked[];
  /** Consecutive ignored reminders (feeds planNotifications' ignoredInARow). */
  ignoredInARow: number;
  /** When the latest ignored reminder was due, or null. */
  lastIgnoredAt: number | null;
}

export const EMPTY_TRACKER: TrackerState = { pending: [], ignoredInARow: 0, lastIgnoredAt: null };
/** Counting stops here: the planner pauses at 3 anyway. */
const MAX_COUNT = 5;

export function parseTracker(raw: string | null): TrackerState {
  if (!raw) return EMPTY_TRACKER;
  try {
    const v = JSON.parse(raw) as Partial<TrackerState> | null;
    const pending = Array.isArray(v?.pending) ? v.pending.filter((p): p is Tracked => !!p && typeof p.key === 'string' && typeof p.at === 'number') : [];
    const ignored = typeof v?.ignoredInARow === 'number' && v.ignoredInARow >= 0 ? Math.min(MAX_COUNT, Math.floor(v.ignoredInARow)) : 0;
    return { pending, ignoredInARow: ignored, lastIgnoredAt: typeof v?.lastIgnoredAt === 'number' ? v.lastIgnoredAt : null };
  } catch {
    return EMPTY_TRACKER;
  }
}

/** The player tapped a reminder: it was not ignored, and the streak of ignored ones ends. */
export function markOpened(s: TrackerState, key: string): TrackerState {
  return { pending: s.pending.filter((p) => p.key !== key), ignoredInARow: 0, lastIgnoredAt: null };
}

/** Reminders whose time has passed without being opened count as ignored. */
export function resolveDue(s: TrackerState, now: number): TrackerState {
  const due = s.pending.filter((p) => p.at <= now);
  if (due.length === 0) return s;
  const latest = Math.max(...due.map((p) => p.at));
  return {
    pending: s.pending.filter((p) => p.at > now),
    ignoredInARow: Math.min(MAX_COUNT, s.ignoredInARow + due.length),
    lastIgnoredAt: latest,
  };
}

/** After a new plan: future entries become exactly the planned ones (cancelled ones are forgotten, not ignored). */
export function setPlanned(s: TrackerState, planned: readonly Tracked[], now: number): TrackerState {
  return { ...s, pending: [...s.pending.filter((p) => p.at <= now), ...planned.map((p) => ({ key: p.key, at: p.at }))] };
}

/** The player was active on a later day than the last ignored reminder: start fresh. */
export function resetOnActivity(s: TrackerState, activeAfterIgnored: boolean): TrackerState {
  return activeAfterIgnored && s.ignoredInARow > 0 ? { ...s, ignoredInARow: 0, lastIgnoredAt: null } : s;
}
