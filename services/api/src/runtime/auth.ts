import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Sql } from '../pg/sql';

/** What the server needs from the identity provider. Tests inject a fake; production uses Firebase. */
export interface AuthProvider {
  /** The Firebase uid for a valid ID token, or null. */
  verifyIdToken(token: string): Promise<string | null>;
  /** Delete the account at the identity provider. A missing user counts as deleted. */
  deleteUser(uid: string): Promise<void>;
  getEmail(uid: string): Promise<string | null>;
}

/** firebase-admin with Application Default Credentials (the Cloud Run service account). No key file. */
export function createFirebaseAuth(projectId?: string): AuthProvider {
  const app = getApps()[0] ?? initializeApp({ credential: applicationDefault(), ...(projectId ? { projectId } : {}) });
  const auth = getAuth(app);
  return {
    async verifyIdToken(token) {
      try {
        return (await auth.verifyIdToken(token)).uid;
      } catch {
        return null;
      }
    },
    async deleteUser(uid) {
      try {
        await auth.deleteUser(uid);
      } catch (e) {
        if ((e as { code?: string }).code !== 'auth/user-not-found') throw e;
      }
    },
    async getEmail(uid) {
      try {
        return (await auth.getUser(uid)).email ?? null;
      } catch {
        return null;
      }
    },
  };
}

const bearer = (authorization: string | null): string | null => /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1] ?? null;

/**
 * `authenticate(authorization)` for the handlers: verify the Firebase ID token, then make sure the player has a row in
 * `users` (and so a profile through the trigger) before any handler writes data that points at it.
 */
export function createAuthenticate(auth: AuthProvider, sql: Sql): (authorization: string | null) => Promise<string | null> {
  const known = new Set<string>();
  return async (authorization) => {
    const token = bearer(authorization);
    if (!token) return null;
    const uid = await auth.verifyIdToken(token);
    if (!uid) return null;
    if (!known.has(uid)) {
      await sql.query('insert into users (id) values ($1) on conflict (id) do nothing', [uid]);
      if (known.size > 50_000) known.clear();
      known.add(uid);
    }
    return uid;
  };
}
