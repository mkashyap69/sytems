import type { SyncStatus } from './scheduler';

/** Plain-words sync state for Profile. */
export function syncLabel(s: SyncStatus, now: number): string {
  if (!s.enabled || !s.signedIn) return 'Offline guest';
  if (s.pending > 0) return `Waiting to sync ${s.pending} ${s.pending === 1 ? 'change' : 'changes'}`;
  if (s.lastSyncedAt === null) return s.syncing ? 'Syncing' : 'Not synced yet';
  const min = Math.floor(Math.max(0, now - s.lastSyncedAt) / 60_000);
  if (min < 1) return 'Synced just now';
  if (min < 60) return `Synced ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Synced ${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.floor(h / 24);
  return `Synced ${d} ${d === 1 ? 'day' : 'days'} ago`;
}
