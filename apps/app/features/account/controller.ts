// The account state machine: guest first, optionally upgraded to an email account, sign out keeps local progress.
// Pure of React; the auth service, the sync hooks and a small flag store are injected.
import type { AuthService, AuthSession } from './types';

export type AccountStatus =
  /** No auth provider configured: an offline guest. */
  | 'off'
  | 'starting'
  /** Signed in anonymously. Progress syncs to this guest user. */
  | 'guest'
  /** Asked for a link; waiting for the player to open the email. */
  | 'link-pending'
  /** Full account (email). */
  | 'member'
  /** The player signed out. Local progress stays; nothing syncs until they sign in again. */
  | 'signed-out'
  /** Provider configured but the first sign-in failed (offline, say). Retried on the next start. */
  | 'unavailable';

export interface AccountState {
  status: AccountStatus;
  userId: string | null;
  email: string | null;
  busy: boolean;
  /** A short message for the player, or null. */
  error: string | null;
}

export const OFF: AccountState = { status: 'off', userId: null, email: null, busy: false, error: null };

export interface SyncHooks {
  /** Attach (or detach, with null) the signed-in user to the sync client. */
  setAccount(account: { userId: string; getToken(): Promise<string> } | null): void;
  /** Guest to account: push everything now. */
  upgraded(account: { userId: string; getToken(): Promise<string> }): void | Promise<unknown>;
}

export interface Flag {
  get(): Promise<boolean>;
  set(v: boolean): Promise<void>;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;

/** A plain message; never includes the email or raw provider text beyond a short reason. */
function messageOf(e: unknown): string {
  const m = e instanceof Error ? e.message : '';
  return m && m.length < 120 ? m : 'Something went wrong. Check your connection and try again.';
}

export function createAccountController(opts: { service: AuthService | null; hooks: SyncHooks; signedOut: Flag }) {
  const { service, hooks, signedOut } = opts;
  let state: AccountState = service ? { ...OFF, status: 'starting' } : OFF;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<AccountState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const accountOf = (s: AuthSession) => ({ userId: s.userId, getToken: () => service!.getToken() });

  function adopt(s: AuthSession, upgraded: boolean) {
    const acc = accountOf(s);
    set({ status: s.isAnonymous ? 'guest' : 'member', userId: s.userId, email: s.email, busy: false, error: null });
    hooks.setAccount(acc);
    if (upgraded && !s.isAnonymous) void hooks.upgraded(acc);
  }

  async function run(fn: () => Promise<void>) {
    if (!service || state.busy) return;
    set({ busy: true, error: null });
    try {
      await fn();
    } catch (e) {
      set({ busy: false, error: messageOf(e) });
    }
  }

  const api = {
    getState: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },

    /** First launch signs in anonymously (guest). Later launches restore the session. */
    async start() {
      if (!service) return;
      service.onChange((s) => {
        // The player opened the email link: same user id, now a full account.
        if (s && !s.isAnonymous && state.status !== 'member') adopt(s, true);
      });
      try {
        const existing = await service.getSession();
        if (existing) return adopt(existing, false);
        if (await signedOut.get()) return set({ status: 'signed-out' });
        adopt(await service.signInAnonymously(), false);
      } catch {
        set({ status: 'unavailable' });
      }
    },

    /** Save progress with email + password. Keeps the guest's user id. */
    saveWithPassword(email: string, password: string) {
      if (!EMAIL_RE.test(email)) return Promise.resolve(set({ error: 'Enter a valid email address.' }));
      if (password.length < MIN_PASSWORD) return Promise.resolve(set({ error: `Use at least ${MIN_PASSWORD} characters for the password.` }));
      return link(email, password);
    },
    /** Save progress with an email link (no password). */
    saveWithMagicLink(email: string) {
      if (!EMAIL_RE.test(email)) return Promise.resolve(set({ error: 'Enter a valid email address.' }));
      return link(email);
    },

    /** An existing account: email + password, or a link when no password is given. */
    signIn(email: string, password?: string) {
      if (!EMAIL_RE.test(email)) return Promise.resolve(set({ error: 'Enter a valid email address.' }));
      return run(async () => {
        const r = await service!.signIn(email, password);
        if (r.status === 'link-sent') return set({ status: 'link-pending', email, busy: false });
        await signedOut.set(false);
        const s = await service!.getSession();
        if (s) adopt(s, true);
      });
    },

    /** Signs out of the account. Local progress and the unsent outbox stay on the device. */
    signOut() {
      return run(async () => {
        await service!.signOut();
        await signedOut.set(true);
        hooks.setAccount(null);
        set({ status: 'signed-out', userId: null, email: null, busy: false });
      });
    },

    /** Back to guest after signing out (a fresh anonymous user). */
    continueAsGuest() {
      return run(async () => {
        await signedOut.set(false);
        adopt(await service!.signInAnonymously(), false);
      });
    },
  };

  function link(email: string, password?: string) {
    return run(async () => {
      const r = await service!.linkEmail(email, password);
      if (r.status === 'confirm-email') return set({ status: 'link-pending', email, busy: false });
      const s = await service!.getSession();
      if (s) adopt(s, true);
    });
  }

  return api;
}

export type AccountController = ReturnType<typeof createAccountController>;
