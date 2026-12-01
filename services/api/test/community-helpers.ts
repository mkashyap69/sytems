import { InMemoryDb, InMemoryRepository, createCommunityHandler } from '../src';
import type { CommunityDeps } from '../src';

export const NOW = Date.UTC(2026, 5, 15, 12, 0, 0); // a Monday
export const H = 3_600_000;
export const D = 24 * H;

export const USERS = {
  ada: '00000000-0000-4000-8000-00000000a001',
  bo: '00000000-0000-4000-8000-00000000a002',
  cy: '00000000-0000-4000-8000-00000000a003',
  di: '00000000-0000-4000-8000-00000000a004',
  mod: '00000000-0000-4000-8000-00000000a0ff',
} as const;
export type UserName = keyof typeof USERS;
const NAMES: Record<UserName, string> = { ada: 'Ada', bo: 'Bo', cy: 'Cy', di: 'Di', mod: 'Moderator Mo' };

export interface Harness {
  db: InMemoryDb;
  events: InMemoryRepository;
  deps: CommunityDeps;
  clock: { now: number };
  deleted: string[];
  mails: { email: string; token: string }[];
  call(user: UserName | null, method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; body: any }>;
  raw(method: string, path: string, text: string, headers?: Record<string, string>): Promise<{ status: number; body: any }>;
}

export async function harness(over: Partial<CommunityDeps> = {}): Promise<Harness> {
  const db = new InMemoryDb();
  const events = new InMemoryRepository();
  const clock = { now: NOW };
  const deleted: string[] = [];
  const mails: { email: string; token: string }[] = [];
  const ids = new Set<string>(Object.values(USERS));
  for (const [k, id] of Object.entries(USERS)) await db.insert('profiles', { user_id: id, display_name: NAMES[k as UserName] });
  await db.insert('moderators', { user_id: USERS.mod, granted_at: new Date(NOW).toISOString() });
  const deps: CommunityDeps = {
    db,
    events,
    now: () => clock.now,
    authenticate: async (a) => {
      const id = a?.replace(/^Bearer /, '') ?? '';
      return ids.has(id) ? id : null;
    },
    async deleteAuthUser(id) {
      deleted.push(id);
    },
    mailer: { sendInvite: async (i) => void mails.push({ email: i.email, token: i.token }) },
    ...over,
  };
  const handler = createCommunityHandler(deps);
  const send = async (req: Request) => {
    const res = await handler(req);
    if (!res) throw new Error(`not a community route: ${req.url}`);
    return { status: res.status, body: await res.json() };
  };
  return {
    db, events, deps, clock, deleted, mails,
    call: (user, method, path, body, headers = {}) =>
      send(new Request(`http://api${path}`, {
        method,
        headers: { ...(user ? { authorization: `Bearer ${USERS[user]}` } : {}), ...headers },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })),
    raw: (method, path, text, headers = {}) => send(new Request(`http://api${path}`, { method, headers, body: text })),
  };
}

/** Give a user synced XP this week and a streak of consecutive days. */
export async function giveProgress(h: Harness, user: UserName, opts: { xp?: number; levels?: number; daysBack?: number } = {}) {
  const uid = USERS[user];
  const evs = [];
  const levels = opts.levels ?? 1;
  for (let i = 0; i < levels; i++) {
    evs.push({ id: `00000000-0000-4000-8000-${user.charCodeAt(0).toString(16).padStart(4, '0')}${String((opts.daysBack ?? 0) * 100 + i).padStart(8, '0')}`, type: 'LevelCompleted', at: NOW - (opts.daysBack ?? 0) * D - H - i * 1000, levelId: `L${opts.daysBack ?? 0}-${i}`, stars: 2, xp: opts.xp ?? 50 } as const);
  }
  await h.events.insertEvents(uid, evs as never, NOW);
}
