import type { PlayerState } from '@stackopolis/game-core';
import type { VerifySubmission } from '../daily-incident';
import type { EventRepository } from '../types';
import type { Db } from './db';
import type { ModerationHooks } from './moderation';
import type { Reply } from './util';

/** Sends the team invite email. The plain token is only ever handed to this hook. */
export interface InviteMailer {
  sendInvite(invite: { email: string; token: string; orgName: string; role: 'admin' | 'member'; expiresAt: string }): Promise<void>;
}

export interface CommunityDeps {
  authenticate(authorization: string | null): Promise<string | null>;
  now(): number;
  db: Db;
  /** Progress events, for weekly XP, streaks and team progress. Never a client number. */
  events: EventRepository;
  /** Defaults to the sim-engine verifier (same as the Daily Incident). */
  verify?: VerifySubmission;
  /** Webhook secrets, from the environment. A webhook without its secret answers 503. */
  stripeWebhookSecret?: string;
  revenueCatWebhookSecret?: string;
  /** Without a mailer the invite token is returned to the admin who created it. */
  mailer?: InviteMailer;
  /** The caller's email, to check an invite was meant for them. Optional. */
  userEmail?(userId: string): Promise<string | null>;
  /** Account deletion removes the auth user last (Supabase: auth.admin.deleteUser). Without it deletion answers 501. */
  deleteAuthUser?(userId: string): Promise<void>;
  hooks?: ModerationHooks;
  /** Distinct reporters needed to hide a post. Default 3. */
  autoHideAfter?: number;
  /** Interview readiness 0 to 100 for the team dashboard. Default: a mastery-based proxy. */
  readiness?(state: PlayerState): number;
}

export interface Ctx {
  userId: string;
  deps: CommunityDeps;
  now: number;
  url: URL;
  params: Record<string, string>;
  body: unknown;
}

export type RouteHandler = (c: Ctx) => Promise<Reply>;
