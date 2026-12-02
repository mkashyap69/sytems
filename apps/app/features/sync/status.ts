import { t } from '../i18n';
import type { SyncStatus } from './scheduler';

/** Plain-words sync state for Profile. */
export function syncLabel(s: SyncStatus, now: number): string {
  if (!s.enabled || !s.signedIn) return t('services.sync.offlineGuest');
  if (s.pending > 0) return t('services.sync.waiting', { n: s.pending });
  if (s.lastSyncedAt === null) return s.syncing ? t('services.sync.syncing') : t('services.sync.notSyncedYet');
  const min = Math.floor(Math.max(0, now - s.lastSyncedAt) / 60_000);
  if (min < 1) return t('services.sync.justNow');
  if (min < 60) return t('services.sync.minAgo', { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return t('services.sync.hoursAgo', { n: h });
  const d = Math.floor(h / 24);
  return t('services.sync.daysAgo', { n: d });
}
