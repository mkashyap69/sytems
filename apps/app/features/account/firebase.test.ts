import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('../../platform/storage', () => ({
  getItem: async (k: string) => mem.get(k) ?? null,
  setItem: async (k: string, v: string) => void mem.set(k, v),
  removeItem: async (k: string) => void mem.delete(k),
}));

type U = { uid: string; email: string | null; isAnonymous: boolean; getIdToken: ReturnType<typeof vi.fn> };
const mk = (uid: string, email: string | null, isAnonymous: boolean): U => ({ uid, email, isAnonymous, getIdToken: vi.fn(async () => `jwt-${uid}`) });

const h = vi.hoisted(() => ({
  auth: { currentUser: null as unknown, authStateReady: async () => {} },
  linkHandlers: [] as Array<(e: { url: string }) => void>,
  initialUrl: null as string | null,
}));
const sdk = vi.hoisted(() => ({
  initializeAuth: vi.fn(),
  signInAnonymously: vi.fn(),
  sendSignInLinkToEmail: vi.fn(),
  isSignInWithEmailLink: vi.fn((_a: unknown, url: string) => url.includes('oobCode=')),
  linkWithCredential: vi.fn(),
  signInWithCredential: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  credentialWithLink: vi.fn((email: string, url: string) => ({ kind: 'link', email, url })),
  credential: vi.fn((email: string, password: string) => ({ kind: 'password', email, password })),
}));

vi.mock('firebase/app', () => ({ getApps: () => [], getApp: () => ({}), initializeApp: vi.fn(() => ({})) }));
vi.mock('firebase/auth', () => ({
  ...sdk,
  EmailAuthProvider: { credentialWithLink: sdk.credentialWithLink, credential: sdk.credential },
}));
vi.mock('./persistence', () => ({ sessionPersistence: () => [] }));
vi.mock('expo-linking', () => ({
  addEventListener: (_: string, fn: (e: { url: string }) => void) => void h.linkHandlers.push(fn),
  getInitialURL: async () => h.initialUrl,
}));

import { continueUrl, createFirebaseAuth, PENDING_EMAIL_KEY } from './firebase';

const cfg = { apiKey: 'k', authDomain: 'p.firebaseapp.com', projectId: 'p', appId: 'a' };
const code = (c: string) => Object.assign(new Error(c), { code: c });
const LINK = 'https://p.firebaseapp.com/profile?apiKey=k&oobCode=abc&mode=signIn';

beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 5)); // let the last test's deep-link listener register before clearing
  mem.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  h.auth.currentUser = null;
  h.linkHandlers.length = 0;
  h.initialUrl = null;
  sdk.initializeAuth.mockReturnValue(h.auth);
});

// Dynamic imports (expo-linking, the SDK) can take over a second when the whole suite runs in parallel.
const WAIT = { timeout: 5000 };

describe('firebase auth provider', () => {
  it('has no session at first, then signs in as a guest and reports it', async () => {
    const svc = createFirebaseAuth(cfg);
    expect(await svc.getSession()).toBeNull();
    sdk.signInAnonymously.mockImplementation(async () => ({ user: (h.auth.currentUser = mk('u1', null, true)) }));
    expect(await svc.signInAnonymously()).toEqual({ userId: 'u1', email: null, isAnonymous: true });
    expect(await svc.getSession()).toEqual({ userId: 'u1', email: null, isAnonymous: true });
  });

  it('restores a saved session and gets a fresh token from the user', async () => {
    const u = mk('u1', 'a@b.co', false);
    h.auth.currentUser = u;
    const svc = createFirebaseAuth(cfg);
    expect(await svc.getSession()).toEqual({ userId: 'u1', email: 'a@b.co', isAnonymous: false });
    expect(await svc.getToken()).toBe('jwt-u1');
    expect(u.getIdToken).toHaveBeenCalledTimes(1);
  });

  it('getToken fails without a session', async () => {
    await expect(createFirebaseAuth(cfg).getToken()).rejects.toThrow('no session');
  });

  it('linkEmail without a password sends a sign-in link and remembers the email', async () => {
    h.auth.currentUser = mk('u1', null, true);
    const svc = createFirebaseAuth(cfg);
    expect(await svc.linkEmail('a@b.co')).toEqual({ status: 'confirm-email' });
    expect(sdk.sendSignInLinkToEmail).toHaveBeenCalledWith(h.auth, 'a@b.co', { url: 'https://p.firebaseapp.com/profile', handleCodeInApp: true });
    expect(mem.get(PENDING_EMAIL_KEY)).toBe('a@b.co');
  });

  it('signIn without a password also sends a link', async () => {
    const svc = createFirebaseAuth(cfg);
    expect(await svc.signIn('a@b.co')).toEqual({ status: 'link-sent' });
    expect(sdk.sendSignInLinkToEmail).toHaveBeenCalledTimes(1);
  });

  it('does not remember the email when sending fails', async () => {
    sdk.sendSignInLinkToEmail.mockRejectedValueOnce(code('auth/invalid-email'));
    await expect(createFirebaseAuth(cfg).signIn('nope')).rejects.toThrow('Enter a valid email address.');
    expect(mem.has(PENDING_EMAIL_KEY)).toBe(false);
  });

  it('completing the link as a guest upgrades with linkWithCredential and keeps the uid (native deep link)', async () => {
    const guest = mk('u1', null, true);
    h.auth.currentUser = guest;
    mem.set(PENDING_EMAIL_KEY, 'a@b.co');
    sdk.linkWithCredential.mockImplementation(async () => {
      h.auth.currentUser = mk('u1', 'a@b.co', false);
    });
    const svc = createFirebaseAuth(cfg);
    const seen: unknown[] = [];
    svc.onChange((s) => seen.push(s));
    await svc.getSession();
    await vi.waitFor(() => expect(h.linkHandlers.length).toBe(1), WAIT);
    h.linkHandlers[0]!({ url: LINK });
    await vi.waitFor(() => expect(seen).toHaveLength(1), WAIT);
    expect(sdk.credentialWithLink).toHaveBeenCalledWith('a@b.co', LINK);
    expect(sdk.linkWithCredential).toHaveBeenCalledWith(guest, { kind: 'link', email: 'a@b.co', url: LINK });
    expect(sdk.signInWithCredential).not.toHaveBeenCalled();
    expect(seen[0]).toEqual({ userId: 'u1', email: 'a@b.co', isAnonymous: false });
    expect(mem.has(PENDING_EMAIL_KEY)).toBe(false);
  });

  it('completes a link found in the page URL on web', async () => {
    const replaceState = vi.fn();
    vi.stubGlobal('window', { location: { href: LINK, origin: 'https://p.web.app' }, history: { replaceState } });
    h.auth.currentUser = mk('u1', null, true);
    mem.set(PENDING_EMAIL_KEY, 'a@b.co');
    sdk.linkWithCredential.mockImplementation(async () => {
      h.auth.currentUser = mk('u1', 'a@b.co', false);
    });
    const svc = createFirebaseAuth(cfg);
    const seen: unknown[] = [];
    svc.onChange((s) => seen.push(s));
    expect(await svc.getSession()).toEqual({ userId: 'u1', email: 'a@b.co', isAnonymous: false });
    await vi.waitFor(() => expect(seen).toHaveLength(1), WAIT);
    expect(replaceState).toHaveBeenCalledWith(null, '', 'https://p.web.app/profile');
    expect(h.linkHandlers).toHaveLength(0); // no deep-link listener on web
    expect(continueUrl('p.firebaseapp.com')).toBe('https://p.web.app/profile');
  });

  it('falls back to plain sign-in when the email already has an account', async () => {
    h.auth.currentUser = mk('guest', null, true);
    mem.set(PENDING_EMAIL_KEY, 'a@b.co');
    sdk.linkWithCredential.mockRejectedValueOnce(code('auth/email-already-in-use'));
    sdk.signInWithCredential.mockImplementation(async () => {
      h.auth.currentUser = mk('old-account', 'a@b.co', false);
    });
    const svc = createFirebaseAuth(cfg);
    const seen: Array<{ userId: string } | null> = [];
    svc.onChange((s) => seen.push(s));
    await svc.getSession();
    await vi.waitFor(() => expect(h.linkHandlers.length).toBe(1), WAIT);
    h.linkHandlers[0]!({ url: LINK });
    await vi.waitFor(() => expect(seen).toHaveLength(1), WAIT);
    expect(sdk.signInWithCredential).toHaveBeenCalledWith(h.auth, { kind: 'link', email: 'a@b.co', url: LINK });
    expect(seen[0]?.userId).toBe('old-account');
  });

  it('ignores a link when this device never asked for one', async () => {
    h.auth.currentUser = mk('u1', null, true);
    const svc = createFirebaseAuth(cfg);
    await svc.getSession();
    await vi.waitFor(() => expect(h.linkHandlers.length).toBe(1), WAIT);
    h.linkHandlers[0]!({ url: LINK });
    await new Promise((r) => setTimeout(r, 5));
    expect(sdk.linkWithCredential).not.toHaveBeenCalled();
    expect(sdk.signInWithCredential).not.toHaveBeenCalled();
  });

  it('linkEmail with a password links the credential right away and keeps the uid', async () => {
    const guest = mk('u1', null, true);
    h.auth.currentUser = guest;
    const svc = createFirebaseAuth(cfg);
    expect(await svc.linkEmail('a@b.co', 'secret123')).toEqual({ status: 'linked' });
    expect(sdk.linkWithCredential).toHaveBeenCalledWith(guest, { kind: 'password', email: 'a@b.co', password: 'secret123' });
  });

  it('linkEmail with a password for an email that already has an account is an error', async () => {
    h.auth.currentUser = mk('u1', null, true);
    sdk.linkWithCredential.mockRejectedValueOnce(code('auth/email-already-in-use'));
    await expect(createFirebaseAuth(cfg).linkEmail('a@b.co', 'secret123')).rejects.toThrow('That email already has an account.');
  });

  it('signs in with email and password; a wrong password gives a plain message', async () => {
    const svc = createFirebaseAuth(cfg);
    expect(await svc.signIn('a@b.co', 'pw123456')).toEqual({ status: 'signed-in' });
    expect(sdk.signInWithEmailAndPassword).toHaveBeenCalledWith(h.auth, 'a@b.co', 'pw123456');
    sdk.signInWithEmailAndPassword.mockRejectedValueOnce(code('auth/invalid-credential'));
    await expect(svc.signIn('a@b.co', 'bad')).rejects.toThrow('Wrong email or password.');
  });

  it('signs out through the SDK', async () => {
    await createFirebaseAuth(cfg).signOut();
    expect(sdk.signOut).toHaveBeenCalledWith(h.auth);
  });

  it('a failed start can be retried', async () => {
    sdk.initializeAuth.mockImplementationOnce(() => {
      throw new Error('offline');
    });
    const svc = createFirebaseAuth(cfg);
    await expect(svc.getSession()).rejects.toThrow('offline');
    expect(await svc.getSession()).toBeNull();
  });
});
