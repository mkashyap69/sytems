// The real auth service on Firebase Authentication (guest = anonymous user, email = email link or email + password).
// The Firebase SDK is imported lazily, so it stays out of the eager bundle and an unconfigured build never loads it.
// Not run against a real project in tests (see fake.ts); firebase.test.ts runs it with the SDK mocked.
//
// Email link flow
//   1. linkEmail / signIn without a password calls sendSignInLinkToEmail and remembers the email on this device.
//   2. The player opens the link in the email. It lands on `continueUrl()`. Completing it needs that same email, so the
//      link has to be opened on the device that asked for it.
//   3. Web: the page URL is the link; it is read once when the SDK starts. Native: the link arrives as a deep link
//      (expo-linking) and is completed as it arrives.
//   4. A guest is upgraded with linkWithCredential(EmailAuthProvider.credentialWithLink(...)), which keeps the uid.
//      If that email already has an account, we sign in to that account instead (a different uid; sync handles the switch).
//
// Native setup (see docs/08 and docs/06): Firebase wants an https continue URL, so the email link points at
// https://<authDomain>/profile. Make that URL open the app: add `<authDomain>` as an associated domain (iOS) and an
// https intent filter (Android) for the `stackopolis` app, and serve the matching apple-app-site-association /
// assetlinks.json from Firebase Hosting. Also add the domain under Authentication > Settings > Authorized domains,
// and enable the Email/Password provider with "Email link" on in the Firebase console.
import type { Auth, User } from 'firebase/auth';
import type { AuthSdk } from './sdk';
import { getItem, removeItem, setItem } from '../../platform/storage';
import type { FirebaseConfig } from '../config/env';
import type { AuthService, AuthSession, LinkResult, SignInResult } from './types';

export const PENDING_EMAIL_KEY = 'stackopolis.account.pendingEmail.v1';

const toSession = (u: User | null | undefined): AuthSession | null => (u ? { userId: u.uid, email: u.email ?? null, isAnonymous: u.isAnonymous } : null);

const hasWindowUrl = () => typeof window !== 'undefined' && !!window.location?.href;

/** Where the email link brings the player back to. Web: this site's profile page. Native: the same page on the auth domain, opened as a universal link. */
export function continueUrl(authDomain: string): string {
  if (hasWindowUrl() && window.location.origin) return `${window.location.origin}/profile`;
  return `https://${authDomain}/profile`;
}

const codeOf = (e: unknown): string => (typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : '');
const CONFLICT = new Set(['auth/email-already-in-use', 'auth/credential-already-in-use']);
const FRIENDLY: Record<string, string> = {
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/email-already-in-use': 'That email already has an account.',
  'auth/too-many-requests': 'Too many tries. Wait a moment and try again.',
  'auth/network-request-failed': 'Check your connection and try again.',
  'auth/expired-action-code': 'That link has expired. Ask for a new one.',
  'auth/invalid-action-code': 'That link was already used or is not valid. Ask for a new one.',
};
function friendly(e: unknown): Error {
  const known = FRIENDLY[codeOf(e)];
  return known ? new Error(known) : e instanceof Error ? e : new Error('Something went wrong.');
}

export function createFirebaseAuth(cfg: FirebaseConfig): AuthService {
  const listeners = new Set<(s: AuthSession | null) => void>();
  const emit = (s: AuthSession | null) => listeners.forEach((l) => l(s));

  let ready: Promise<{ auth: Auth; sdk: AuthSdk }> | null = null;
  const get = () =>
    (ready ??= (async () => {
      const { getApp, getApps, initializeApp, sessionPersistence, auth: sdk } = await import('./sdk');
      const app = getApps().length > 0 ? getApp() : initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId });
      const auth = sdk.initializeAuth(app, { persistence: sessionPersistence() });
      await auth.authStateReady();
      // Web: the page may have been opened from the email link.
      if (hasWindowUrl()) {
        const changed = await completeLink(auth, sdk, window.location.href).catch(() => false); // a bad link leaves the session as it was
        if (changed) {
          try {
            window.history?.replaceState?.(null, '', continueUrl(cfg.authDomain));
          } catch {
            // Cosmetic only.
          }
          queueMicrotask(() => emit(toSession(auth.currentUser)));
        }
      }
      // Native: links arrive while the app runs (or open it).
      if (!hasWindowUrl()) void watchDeepLinks(auth, sdk);
      return { auth, sdk };
    })().catch((e) => {
      ready = null; // let the next call try again (offline at start, say)
      throw e;
    }));

  /** Finishes an email-link sign-in if `url` is one and this device asked for it. True when the session changed. */
  async function completeLink(auth: Auth, sdk: AuthSdk, url: string): Promise<boolean> {
    if (!sdk.isSignInWithEmailLink(auth, url)) return false;
    const email = await getItem(PENDING_EMAIL_KEY);
    if (!email) return false; // opened on another device: nothing to finish here
    const cred = sdk.EmailAuthProvider.credentialWithLink(email, url);
    const current = auth.currentUser;
    try {
      if (current?.isAnonymous) {
        try {
          await sdk.linkWithCredential(current, cred); // keeps the uid
        } catch (e) {
          if (!CONFLICT.has(codeOf(e))) throw e;
          await sdk.signInWithCredential(auth, cred); // the email already has an account: plain sign-in
        }
      } else {
        await sdk.signInWithCredential(auth, cred);
      }
    } catch (e) {
      await removeItem(PENDING_EMAIL_KEY); // the link is spent or broken; do not retry it on every start
      throw friendly(e);
    }
    await removeItem(PENDING_EMAIL_KEY);
    return true;
  }

  let watching = false;
  async function watchDeepLinks(auth: Auth, sdk: AuthSdk) {
    if (watching) return;
    watching = true;
    try {
      const Linking = await import('expo-linking');
      const handle = async (url: string | null) => {
        if (!url) return;
        try {
          if (await completeLink(auth, sdk, url)) emit(toSession(auth.currentUser));
        } catch {
          // A bad link leaves the session as it was.
        }
      };
      Linking.addEventListener('url', (e) => void handle(e.url));
      void handle(await Linking.getInitialURL());
    } catch {
      watching = false;
    }
  }

  async function sendLink(email: string): Promise<void> {
    const { auth, sdk } = await get();
    try {
      await sdk.sendSignInLinkToEmail(auth, email, { url: continueUrl(cfg.authDomain), handleCodeInApp: true });
    } catch (e) {
      throw friendly(e);
    }
    await setItem(PENDING_EMAIL_KEY, email);
  }

  return {
    async getSession() {
      return toSession((await get()).auth.currentUser);
    },
    async getToken() {
      const user = (await get()).auth.currentUser;
      if (!user) throw new Error('no session');
      return user.getIdToken(); // refreshes itself when close to expiry
    },
    async signInAnonymously() {
      const { auth, sdk } = await get();
      try {
        const s = toSession((await sdk.signInAnonymously(auth)).user);
        if (!s) throw new Error('Could not start a guest session.');
        return s;
      } catch (e) {
        throw friendly(e);
      }
    },
    async linkEmail(email, password): Promise<LinkResult> {
      const { auth, sdk } = await get();
      if (!password) {
        await sendLink(email);
        return { status: 'confirm-email' };
      }
      const user = auth.currentUser;
      if (!user) throw new Error('no session');
      try {
        await sdk.linkWithCredential(user, sdk.EmailAuthProvider.credential(email, password)); // keeps the uid
      } catch (e) {
        throw friendly(e); // an email that already has an account is an error, as before
      }
      return { status: 'linked' };
    },
    async signIn(email, password): Promise<SignInResult> {
      if (!password) {
        await sendLink(email);
        return { status: 'link-sent' };
      }
      const { auth, sdk } = await get();
      try {
        await sdk.signInWithEmailAndPassword(auth, email, password);
      } catch (e) {
        throw friendly(e);
      }
      return { status: 'signed-in' };
    },
    async signOut() {
      const { auth, sdk } = await get();
      await sdk.signOut(auth);
    },
    onChange(cb) {
      listeners.add(cb);
      void get().catch(() => {}); // start the SDK so a link in the page URL is completed
      return () => {
        listeners.delete(cb);
      };
    },
  };
}
