import { OAuth2Client } from 'google-auth-library';

/** Checks the Authorization header of a scheduler call. */
export type JobVerifier = (authorization: string | null) => Promise<boolean>;

/**
 * Cloud Scheduler signs an OIDC token as its service account. Accept it only when Google signed it for this service
 * (audience) and the token's email is the scheduler service account.
 */
export function createOidcJobVerifier(opts: { audience?: string; schedulerEmail?: string }): JobVerifier {
  const client = new OAuth2Client();
  return async (authorization) => {
    const { audience, schedulerEmail } = opts;
    if (!audience || !schedulerEmail) return false; // not configured: nobody may call the job
    const token = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1];
    if (!token) return false;
    try {
      const ticket = await client.verifyIdToken({ idToken: token, audience });
      const p = ticket.getPayload();
      return !!p && p.email === schedulerEmail && p.email_verified !== false;
    } catch {
      return false;
    }
  };
}
