// The leagues and Daily Incident calls of whoever is signed in. With nobody signed in (a guest, or sync not configured)
// every call answers { ok: false, reason: 'guest' }, which the screens turn into plain words.
import type { ApiClient } from '@stackopolis/api-client';

export type EngagementApi = Pick<
  ApiClient,
  'getLeague' | 'setLeagueOptIn' | 'getDailyIncident' | 'submitDailyIncident' | 'getDailyIncidentLeaderboard'
>;

const GUEST = { ok: false, reason: 'guest' } as const;

export function createEngagementApi(current: () => EngagementApi | null): EngagementApi {
  return {
    getLeague: async () => (current() ? current()!.getLeague() : GUEST),
    setLeagueOptIn: async (optIn) => (current() ? current()!.setLeagueOptIn(optIn) : GUEST),
    getDailyIncident: async (date) => (current() ? current()!.getDailyIncident(date) : GUEST),
    submitDailyIncident: async (s) => (current() ? current()!.submitDailyIncident(s) : GUEST),
    getDailyIncidentLeaderboard: async (date) => (current() ? current()!.getDailyIncidentLeaderboard(date) : GUEST),
  };
}
