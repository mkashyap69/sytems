// The AI mock interview calls of whoever is signed in. With nobody signed in (a guest, or sync not configured) every call
// answers { ok: false, reason: 'guest' }, which the screen turns into plain words. Same pattern as engagement/api.ts, plus a
// `ready` gate: right after launch the account is still being restored, and a call made in that window must wait for it
// instead of answering "guest" (a deep link or a reload can land straight on the interview screen).
import type { ApiClient } from '@stackopolis/api-client';

export type AiApi = Pick<ApiClient, 'getEntitlements' | 'interview'>;

const GUEST = { ok: false, reason: 'guest' } as const;
/** The longest a call waits for the account to come back before treating the player as a guest. */
export const READY_WAIT_MS = 10_000;

export function createAiApi(current: () => AiApi | null, ready?: () => Promise<unknown>): AiApi {
  const client = async (): Promise<AiApi | null> => {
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
    getEntitlements: async () => (await client())?.getEntitlements() ?? GUEST,
    interview: {
      start: async (capstoneId) => (await client())?.interview.start(capstoneId) ?? GUEST,
      turn: async (sessionId, message) => (await client())?.interview.turn(sessionId, message) ?? GUEST,
      finish: async (sessionId) => (await client())?.interview.finish(sessionId) ?? GUEST,
    },
  };
}
