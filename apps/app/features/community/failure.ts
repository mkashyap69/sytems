// What a failed community call means for the player, in plain words. One place, so every screen treats a missing
// sign-in, no connection, a Pro gate (402 pro_required) and a moderation refusal the same way.
import type { CallResult } from '@stackopolis/api-client';

export type Failed = Extract<CallResult<unknown>, { ok: false }>;
export type FailureKind = 'sign-in' | 'offline' | 'upsell' | 'refused' | 'error';
export interface FailureView {
  kind: FailureKind;
  message: string;
  /** The server's machine code, when it sent one (for tests; never shown). */
  code?: string;
}

export const PRO_MESSAGE = 'This is part of Stackopolis Pro. The core path (levels, reviews, Daily Incident, leagues) stays free forever.';

/** Fallback wording when the server sent a code without text. The server's own text wins when present. */
const WORDS: Record<string, string> = {
  link_not_allowed: 'Links and email addresses are not allowed here. Describe the idea in words instead.',
  language_not_allowed: 'Please keep it friendly. That wording is not allowed.',
  too_short: 'That is too short. Add a little more.',
  too_long: 'That is too long. Shorten it a little.',
  free_text_not_allowed: 'Writing public text is not available on this account.',
  gallery_full: 'Your gallery is full. Delete a design to save another.',
  guild_full: 'That guild is full.',
  already_in_guild: 'Leave your current guild first.',
  no_such_guild: 'No guild has that code.',
  no_such_code: 'No player has that friend code.',
  own_code: 'That is your own friend code.',
  already_friends: 'You are already friends.',
  already_requested: 'You already sent that request.',
  event_not_open: 'That event is not open right now.',
  not_shared: 'Share the design first, then ask for a review.',
  already_open: 'This design already has an open review request.',
  own_request: 'You cannot review your own design.',
  already_reviewed: 'You already reviewed this design.',
  request_closed: 'That review request is closed.',
  team_plan_inactive: 'This team has no active plan yet, so it cannot invite people. Ask us to set up seats.',
  no_seats: 'All seats are taken. Remove a member or an invite first.',
  transfer_admin: 'You are the only admin of a team that has other members. Make someone else an admin first.',
  last_admin: 'A team needs at least one admin.',
  removed_by_moderator: 'A moderator removed this design, so it cannot be shared.',
  not_configured: 'This is not switched on yet.',
};

export function failureView(res: Failed): FailureView {
  const code = res.error;
  const withCode = (v: FailureView): FailureView => (code ? { ...v, code } : v);
  switch (res.reason) {
    case 'guest':
      return { kind: 'sign-in', message: 'Sign in to use this. Your progress stays safe on this device until you do.' };
    case 'unauthorized':
      return { kind: 'sign-in', message: 'Your sign-in ran out. Sign in again to continue.' };
    case 'offline':
      return { kind: 'offline', message: 'No connection. Try again when you are back online.' };
    case 'server-error':
      return { kind: 'error', message: 'The town hall did not answer. Try again in a moment.' };
    case 'quota-exceeded':
      return withCode({ kind: 'upsell', message: res.message ?? "You have used today's free allowance. Stackopolis Pro raises it." });
    case 'not-found':
      return withCode({ kind: 'refused', message: res.message ?? 'We could not find that.' });
    default:
      if (code === 'pro_required') return withCode({ kind: 'upsell', message: PRO_MESSAGE });
      return withCode({ kind: 'refused', message: res.message ?? (code ? WORDS[code] : undefined) ?? 'That was not accepted.' });
  }
}

export type Attempt<T> = { ok: true; data: T } | { ok: false; failure: FailureView };

/** Runs a call and, on failure, returns the plain-words view instead. */
export async function attempt<T>(call: Promise<CallResult<T>>): Promise<Attempt<T>> {
  const res = await call;
  return res.ok ? res : { ok: false, failure: failureView(res) };
}
