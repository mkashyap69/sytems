import type { AuthService, AuthSession, LinkResult, SignInResult } from './types';

/** Minimal async key-value storage, so a fake session can survive a page reload in e2e. */
interface Store {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
}

const KEY = 'stackopolis.fakeauth.v1';
/** The account directory (email, user id, password): stands in for the auth server, so a second device can sign in. */
export const FAKE_ACCOUNTS_KEY = 'stackopolis.fakeauth.accounts.v1';

export const fakeToken = (userId: string) => `fake.${userId}`;
export const userIdFromFakeToken = (token: string | null): string | null => {
  const m = /^(?:Bearer )?fake\.(.+)$/.exec(token ?? '');
  return m ? m[1]! : null;
};

/** In-memory auth that behaves like Firebase for a guest upgrade. Never talks to the network. */
export class FakeAuth implements AuthService {
  private session: AuthSession | null = null;
  private loaded = false;
  private pendingEmail: string | null = null;
  private listeners = new Set<(s: AuthSession | null) => void>();
  private counter = 0;
  /** Accounts that exist (email to password or null for link-only), so signIn can be checked. */
  readonly accounts = new Map<string, { userId: string; password: string | null }>();
  /** Set to make the next call fail, to test error handling. */
  failNext: string | null = null;

  constructor(private readonly store?: Store, private readonly newUserId: () => string = () => `user-${++this.counter}`) {}

  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    const raw = await this.store?.getItem(KEY);
    if (raw) {
      try {
        this.session = JSON.parse(raw) as AuthSession | null;
      } catch {
        this.session = null;
      }
    }
    try {
      const raw2 = await this.store?.getItem(FAKE_ACCOUNTS_KEY);
      for (const [email, acc] of Object.entries(raw2 ? (JSON.parse(raw2) as Record<string, { userId: string; password: string | null }>) : {})) this.accounts.set(email, acc);
    } catch {
      // A damaged directory is ignored; accounts made from now on still work.
    }
  }
  private async set(s: AuthSession | null, notify = false) {
    this.session = s;
    if (s) await this.store?.setItem(KEY, JSON.stringify(s));
    else await this.store?.removeItem(KEY);
    if (notify) this.listeners.forEach((l) => l(s));
  }
  private check() {
    if (this.failNext) {
      const m = this.failNext;
      this.failNext = null;
      throw new Error(m);
    }
  }

  async getSession() {
    await this.load();
    return this.session;
  }
  async getToken() {
    await this.load();
    if (!this.session) throw new Error('no session');
    return fakeToken(this.session.userId);
  }
  async signInAnonymously() {
    await this.load();
    this.check();
    const s = { userId: this.newUserId(), email: null, isAnonymous: true };
    await this.set(s);
    return s;
  }
  async linkEmail(email: string, password?: string): Promise<LinkResult> {
    await this.load();
    this.check();
    if (!this.session) throw new Error('no session');
    if (this.accounts.has(email)) throw new Error('That email already has an account.');
    this.accounts.set(email, { userId: this.session.userId, password: password ?? null });
    await this.store?.setItem(FAKE_ACCOUNTS_KEY, JSON.stringify(Object.fromEntries(this.accounts)));
    if (password) {
      await this.set({ ...this.session, email, isAnonymous: false });
      return { status: 'linked' };
    }
    this.pendingEmail = email;
    return { status: 'confirm-email' };
  }
  /** Test helper: the player opened the email link. Same user id, now a full account. */
  async confirmEmail() {
    await this.load();
    if (!this.session || !this.pendingEmail) return;
    const email = this.pendingEmail;
    this.pendingEmail = null;
    await this.set({ ...this.session, email, isAnonymous: false }, true);
  }
  async signIn(email: string, password?: string): Promise<SignInResult> {
    await this.load();
    this.check();
    const acc = this.accounts.get(email);
    if (!acc) throw new Error('Wrong email or password.');
    if (!password) return { status: 'link-sent' };
    if (acc.password !== password) throw new Error('Wrong email or password.');
    await this.set({ userId: acc.userId, email, isAnonymous: false });
    return { status: 'signed-in' };
  }
  async signOut() {
    await this.load();
    await this.set(null);
  }
  onChange(cb: (s: AuthSession | null) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}
