// Everything the app needs from an auth provider. Real: supabase.ts. Fake: fake.ts (tests and e2e).
export interface AuthSession {
  userId: string;
  email: string | null;
  /** True until the player saves their progress with an email. */
  isAnonymous: boolean;
}

export type LinkResult = { status: 'linked' } | { status: 'confirm-email' };
export type SignInResult = { status: 'signed-in' } | { status: 'link-sent' };

export interface AuthService {
  getSession(): Promise<AuthSession | null>;
  /** A fresh access token (JWT) for the current session. */
  getToken(): Promise<string>;
  signInAnonymously(): Promise<AuthSession>;
  /**
   * Turns the guest into a full account, keeping the same user id. With a password, email + password;
   * without, an email link (the player confirms from their inbox, then the session changes).
   */
  linkEmail(email: string, password?: string): Promise<LinkResult>;
  /** Returning player: email + password, or a magic link when no password is given. */
  signIn(email: string, password?: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  /** Called when the session changes outside our own calls (the player confirmed the email link). */
  onChange(cb: (session: AuthSession | null) => void): () => void;
}
