// What a failed community call means for the player, in plain words. One place, so every screen treats a missing
// sign-in, no connection, a Pro gate (402 pro_required) and a moderation refusal the same way.
import type { CallResult } from '@stackopolis/api-client';
import { k, t } from '../i18n';

export type Failed = Extract<CallResult<unknown>, { ok: false }>;
export type FailureKind = 'sign-in' | 'offline' | 'upsell' | 'refused' | 'error';
export interface FailureView {
  kind: FailureKind;
  message: string;
  /** The server's machine code, when it sent one (for tests; never shown). */
  code?: string;
}

/** The Pro gate wording. A function, so it follows the active language. */
export const proMessage = (): string => t('community.failure.proRequired');

/** Fallback wording when the server sent a code without text. The server's own text wins when present. */
const WORDS: Record<string, string> = {
  link_not_allowed: k('community.failure.link_not_allowed'),
  language_not_allowed: k('community.failure.language_not_allowed'),
  too_short: k('community.failure.too_short'),
  too_long: k('community.failure.too_long'),
  free_text_not_allowed: k('community.failure.free_text_not_allowed'),
  gallery_full: k('community.failure.gallery_full'),
  guild_full: k('community.failure.guild_full'),
  already_in_guild: k('community.failure.already_in_guild'),
  no_such_guild: k('community.failure.no_such_guild'),
  no_such_code: k('community.failure.no_such_code'),
  own_code: k('community.failure.own_code'),
  already_friends: k('community.failure.already_friends'),
  already_requested: k('community.failure.already_requested'),
  event_not_open: k('community.failure.event_not_open'),
  not_shared: k('community.failure.not_shared'),
  already_open: k('community.failure.already_open'),
  own_request: k('community.failure.own_request'),
  already_reviewed: k('community.failure.already_reviewed'),
  request_closed: k('community.failure.request_closed'),
  team_plan_inactive: k('community.failure.team_plan_inactive'),
  no_seats: k('community.failure.no_seats'),
  transfer_admin: k('community.failure.transfer_admin'),
  last_admin: k('community.failure.last_admin'),
  removed_by_moderator: k('community.failure.removed_by_moderator'),
  not_configured: k('community.failure.not_configured'),
};

export function failureView(res: Failed): FailureView {
  const code = res.error;
  const withCode = (v: FailureView): FailureView => (code ? { ...v, code } : v);
  switch (res.reason) {
    case 'guest':
      return { kind: 'sign-in', message: t('community.failure.guest') };
    case 'unauthorized':
      return { kind: 'sign-in', message: t('community.failure.unauthorized') };
    case 'offline':
      return { kind: 'offline', message: t('community.failure.offline') };
    case 'server-error':
      return { kind: 'error', message: t('community.failure.serverError') };
    case 'quota-exceeded':
      return withCode({ kind: 'upsell', message: res.message ?? t('community.failure.quota') });
    case 'not-found':
      return withCode({ kind: 'refused', message: res.message ?? t('community.failure.notFound') });
    default:
      if (code === 'pro_required') return withCode({ kind: 'upsell', message: proMessage() });
      return withCode({ kind: 'refused', message: res.message ?? (code && WORDS[code] ? t(WORDS[code]) : undefined) ?? t('community.failure.refused') });
  }
}

export type Attempt<T> = { ok: true; data: T } | { ok: false; failure: FailureView };

/** Runs a call and, on failure, returns the plain-words view instead. */
export async function attempt<T>(call: Promise<CallResult<T>>): Promise<Attempt<T>> {
  const res = await call;
  return res.ok ? res : { ok: false, failure: failureView(res) };
}
