// The leagues and Daily Incident calls of whoever is signed in. With nobody signed in (a guest, or sync not configured)
// every call answers { ok: false, reason: 'guest' }, which the screens turn into plain words.
import type { ApiClient } from '@stackopolis/api-client';
import { READY_WAIT_MS } from '../ai/api';

export type EngagementApi = Pick<
  ApiClient,
  'getLeague' | 'setLeagueOptIn' | 'getDailyIncident' | 'submitDailyIncident' | 'getDailyIncidentLeaderboard'
>;

const GUEST = { ok: false, reason: 'guest' } as const;

/**
 * `ready` gates the first call: right after launch the account is still being restored, and a call made in that window
 * (a reload or deep link straight onto Leagues or the Daily Incident) must wait for it instead of answering "guest".
 */
export function createEngagementApi(current: () => EngagementApi | null, ready?: () => Promise<unknown>): EngagementApi {
  const client = async (): Promise<EngagementApi | null> => {
    if (ready) {
      let timer: unknown;
      await Promise.race([
        ready(),
        new Promise((r) => {
          timer = setTimeout(r, READY_WAIT_MS);
        }),
      ]);
      clearTimeout(timer as never);
    }
    return current();
  };
  return {
    getLeague: async () => (await client())?.getLeague() ?? GUEST,
    setLeagueOptIn: async (optIn) => (await client())?.setLeagueOptIn(optIn) ?? GUEST,
    getDailyIncident: async (date) => (await client())?.getDailyIncident(date) ?? GUEST,
    submitDailyIncident: async (s) => (await client())?.submitDailyIncident(s) ?? GUEST,
    getDailyIncidentLeaderboard: async (date) => (await client())?.getDailyIncidentLeaderboard(date) ?? GUEST,
  };
}
