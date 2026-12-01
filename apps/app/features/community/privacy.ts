// Your data, the pure parts: the export file and the typed confirmation for deleting an account.
import type { AccountExport } from '@stackopolis/api-client';

/** The exact phrase the server requires. */
export const CONFIRM_PHRASE = 'DELETE MY ACCOUNT';

export const canDelete = (typed: string): boolean => typed.trim() === CONFIRM_PHRASE;

export function exportFileName(now: number): string {
  return `stackopolis-my-data-${new Date(now).toISOString().slice(0, 10)}.json`;
}

export function exportText(data: AccountExport): string {
  return JSON.stringify(data, null, 2);
}

export const WHAT_IS_REMOVED: readonly string[] = [
  'Your progress, streak, XP and Bytes on our servers.',
  'Every design in your gallery, their share links and the review requests on them.',
  'Your friendships, friend code and blocks. Your guild seat (a guild you own passes to its longest-standing member).',
  'Your league, event and Daily Incident entries, and your AI usage records.',
  'Your sign-in. You cannot sign in to this account again.',
];

export const WHAT_STAYS: readonly string[] = [
  'Reviews you wrote stay for the people they help, but no longer have your name (they show as "Former citizen").',
  'Designs other people remixed from yours stay with them. Their credit to you becomes "Former citizen".',
  'Progress saved on this device stays on this device unless you clear the app data.',
];

export const DELETE_BLOCKED_HINT = 'If you are the only admin of a team that has other members, make someone else an admin first.';
