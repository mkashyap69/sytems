// The only door to the heavy runtime (sync, accounts, hydration, engagement API client, reminders, telemetry bridge,
// achievement toasts, banners). Everything behind `import('./index')` becomes ONE async chunk: Metro hoists modules that
// two async chunks share into the eager __common chunk, so nothing outside this folder may import those modules
// statically. Eager code uses this file (type-only imports and thin wrappers) instead.
import type { AiApi } from '../ai/api';
import type { EngagementApi } from '../engagement/api';
import type { SyncReason } from '../sync/scheduler';

export type Services = typeof import('./index');

let pending: Promise<Services> | undefined;

/** Loads the services chunk once. On native, Metro bundles it with the app and this resolves at once. */
export function loadServices(): Promise<Services> {
  pending ??= import('./index');
  return pending;
}

/** Flush soon after something worth saving, such as a finished level. */
export async function syncSoon(reason: SyncReason = 'level'): Promise<void> {
  await (await loadServices()).syncSoon(reason);
}

/** The end of onboarding's reminder step: save the choice, then ask for permission (native) and schedule. */
export async function enableReminders(reminderTime: string | null): Promise<'granted' | 'denied' | 'undetermined' | 'off'> {
  if (reminderTime === null) return 'off';
  return (await loadServices()).enableReminders(reminderTime);
}

/** The signed-in user's full API client (or one that can only read shared links), or null when sync is not set up. */
export async function loadApiClient(): Promise<import('@stackopolis/api-client').ApiClient | null> {
  return (await loadServices()).communityClient();
}

/** Ends the local sign-in after the account was deleted on the server. */
export async function signOutLocal(): Promise<void> {
  await (await loadServices()).signOutLocal();
}

/** Leagues and Daily Incident calls; the real client loads on first call. */
export const engagementApi: EngagementApi = {
  getLeague: async () => (await loadServices()).engagementApi.getLeague(),
  setLeagueOptIn: async (optIn) => (await loadServices()).engagementApi.setLeagueOptIn(optIn),
  getDailyIncident: async (date) => (await loadServices()).engagementApi.getDailyIncident(date),
  submitDailyIncident: async (s) => (await loadServices()).engagementApi.submitDailyIncident(s),
  getDailyIncidentLeaderboard: async (date) => (await loadServices()).engagementApi.getDailyIncidentLeaderboard(date),
};

/** Mock interviews with Wren and the plan check; the real client loads on first call. The only way the app reaches the ApiClient for AI. */
export const aiApi: AiApi = {
  getEntitlements: async () => (await loadServices()).aiApi.getEntitlements(),
  interview: {
    start: async (capstoneId) => (await loadServices()).aiApi.interview.start(capstoneId),
    turn: async (sessionId, message) => (await loadServices()).aiApi.interview.turn(sessionId, message),
    finish: async (sessionId) => (await loadServices()).aiApi.interview.finish(sessionId),
  },
};
