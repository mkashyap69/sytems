// The community calls (gallery, events, friends, guilds, reviews, teams, plans, privacy) of whoever is signed in.
// The real ApiClient lives in the lazy services chunk, so eager code only holds this thin stand-in: every call waits for
// the chunk, then forwards to the same method on the real client. With no client (sync is not set up) every call answers
// { ok: false, reason: 'guest' }, which the screens turn into plain words.
import type { ApiClient } from '@stackopolis/api-client';

export type CommunityApi = ApiClient;
export type ClientLoader = () => Promise<ApiClient | null>;

const GUEST = { ok: false, reason: 'guest' } as const;

export function lazyApi(load: ClientLoader): ApiClient {
  const make = (path: readonly string[]): unknown =>
    new Proxy(function stub() {}, {
      get: (_t, key) => (typeof key === 'string' && key !== 'then' ? make([...path, key]) : undefined),
      apply: async (_t, _this, args: unknown[]) => {
        const root = await load();
        if (!root) return GUEST;
        let parent: any = root;
        let fn: any = root;
        for (const p of path) {
          parent = fn;
          fn = fn?.[p];
        }
        return typeof fn === 'function' ? fn.apply(parent, args) : GUEST;
      },
    });
  return make([]) as ApiClient;
}
