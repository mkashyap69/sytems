// The real auth service on Supabase Auth. Only created when EXPO_PUBLIC_SUPABASE_URL and the anon key are set;
// supabase-js is imported lazily so an unconfigured build never loads it. Not run in tests (see fake.ts).
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { getItem, removeItem, setItem } from '../../platform/storage';
import type { AuthService, AuthSession, LinkResult, SignInResult } from './types';

const toSession = (u: User | null | undefined): AuthSession | null =>
  u ? { userId: u.id, email: u.email ?? null, isAnonymous: u.is_anonymous === true } : null;

/** Where the email link brings the player back to. Web: this site. Native: the app's scheme (add it to the Supabase redirect list). */
function redirectUrl(): string | undefined {
  if (typeof window !== 'undefined' && window.location?.origin) return `${window.location.origin}/profile`;
  return 'stackopolis://profile';
}

export function createSupabaseAuth(url: string, anonKey: string): AuthService {
  let client: Promise<SupabaseClient> | null = null;
  const get = () =>
    (client ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(url, anonKey, {
        auth: {
          storage: { getItem, setItem, removeItem },
          autoRefreshToken: true,
          persistSession: true,
          // On web the magic link lands with tokens in the URL; on native there is no URL to read.
          detectSessionInUrl: typeof window !== 'undefined' && !!window.location,
        },
      }),
    ));
  const fail = (e: { message: string } | null) => {
    if (e) throw new Error(e.message);
  };

  return {
    async getSession() {
      const { data, error } = await (await get()).auth.getSession();
      fail(error);
      return toSession(data.session?.user);
    },
    async getToken() {
      const { data, error } = await (await get()).auth.getSession();
      fail(error);
      if (!data.session) throw new Error('no session');
      return data.session.access_token;
    },
    async signInAnonymously() {
      const { data, error } = await (await get()).auth.signInAnonymously();
      fail(error);
      const s = toSession(data.user);
      if (!s) throw new Error('Could not start a guest session.');
      return s;
    },
    async linkEmail(email, password): Promise<LinkResult> {
      // updateUser on an anonymous user links the identity and keeps the user id. With email confirmation
      // on (the default for hosted projects) the user stays anonymous until the link in the email is opened.
      const auth = (await get()).auth;
      const { data, error } = await auth.updateUser({ email, ...(password ? { password } : {}) }, { emailRedirectTo: redirectUrl() });
      fail(error);
      return toSession(data.user)?.isAnonymous === false ? { status: 'linked' } : { status: 'confirm-email' };
    },
    async signIn(email, password): Promise<SignInResult> {
      const auth = (await get()).auth;
      if (password) {
        const { error } = await auth.signInWithPassword({ email, password });
        fail(error);
        return { status: 'signed-in' };
      }
      const { error } = await auth.signInWithOtp({ email, options: { emailRedirectTo: redirectUrl(), shouldCreateUser: false } });
      fail(error);
      return { status: 'link-sent' };
    },
    async signOut() {
      // Local scope: end this device's session only.
      const { error } = await (await get()).auth.signOut({ scope: 'local' });
      fail(error);
    },
    onChange(cb) {
      let off = () => {};
      let cancelled = false;
      void get().then((c) => {
        if (cancelled) return;
        const { data } = c.auth.onAuthStateChange((_event, session) => cb(toSession(session?.user)));
        off = () => data.subscription.unsubscribe();
      });
      return () => {
        cancelled = true;
        off();
      };
    },
  };
}
