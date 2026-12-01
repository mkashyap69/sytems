import { ANONYMOUS_NAME } from '../league';
import type { Db } from './db';
import { selectOne } from './db';

/** Reports from this many different players hide a post until a moderator decides. */
export const AUTO_HIDE_AFTER_REPORTS = 3;

export const TEXT_LIMITS = {
  title: { min: 1, max: 80 },
  guildName: { min: 3, max: 30 },
  note: { min: 0, max: 300 },
  reviewBody: { min: 10, max: 1000 },
  reportNote: { min: 0, max: 300 },
  orgName: { min: 2, max: 60 },
} as const;
export type TextKind = keyof typeof TEXT_LIMITS;

export type TextCheck = { ok: true; text: string } | { ok: false; error: 'too_short' | 'too_long' | 'link_not_allowed' | 'language_not_allowed'; message: string };

// Links, bare domains on common (and commonly abused) TLDs, and email addresses. Free text is for design talk.
const LINK = /(https?:|ftp:|www\.|[a-z0-9-]+\.(?:com|net|org|dev|app|co|gg|ly|me|xyz|info|biz|ru|cn|tk|ml|ga|cf|gq|link|click|top|shop|site|online)\b|[\w.+-]+@[\w-]+\.\w)/i;

// A small list on purpose: it catches the obvious. Real moderation is the report flow and the moderators.
const BLOCKED = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'dick', 'slut', 'whore', 'nigger', 'nigga', 'faggot', 'retard', 'kys',
];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

function normalise(text: string): string {
  const mapped = [...text.toLowerCase()].map((c) => LEET[c] ?? c).join('');
  // letters only, repeats squeezed: "f.u.c.k" and "fuuuck" both read as "fuck"
  return mapped.replace(/[^a-z]+/g, ' ').replace(/(.)\1{2,}/g, '$1$1');
}

export function hasBlockedWord(text: string): boolean {
  // "f u c k" reads as one word; runs of single letters are joined
  const norm = normalise(text).replace(/\b(?:[a-z] )+[a-z]\b/g, (m) => m.replace(/ /g, ''));
  const words = norm.split(' ').filter(Boolean);
  const joined = words.join('');
  return BLOCKED.some((w) => {
    const w2 = w.replace(/(.)\1+/g, '$1$1');
    const hit = (x: string) => x === w || x === w2 || x === `${w}s` || x === `${w}ing` || x === `${w}ed`;
    // long words are also caught when glued to others ("assholes", "youbastard"); short ones only as whole words
    return words.some(hit) || (w.length >= 6 && joined.includes(w));
  });
}

/** Trim, strip control characters, enforce length, and reject links and blocked words. */
export function checkText(raw: string, kind: TextKind, opts: { multiline?: boolean } = {}): TextCheck {
  const { min, max } = TEXT_LIMITS[kind];
  // eslint-disable-next-line no-control-regex
  const stripped = raw.replace(opts.multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ');
  const text = stripped.trim().replace(/[ \t]{2,}/g, ' ');
  if (text.length < min) return { ok: false, error: 'too_short', message: `Please write at least ${min} characters.` };
  if (text.length > max) return { ok: false, error: 'too_long', message: `Please keep it under ${max} characters.` };
  if (LINK.test(text)) return { ok: false, error: 'link_not_allowed', message: 'Links and email addresses are not allowed here.' };
  if (hasBlockedWord(text)) return { ok: false, error: 'language_not_allowed', message: 'Please keep it friendly. That wording is not allowed.' };
  return { ok: true, text };
}

/**
 * Extension points. Both are optional; the defaults allow everything the built-in filter allows.
 * - canPostFreeText: return false for players who must not publish free text (for example under-age accounts).
 * - extraTextCheck: plug in a classifier. Return a plain-words refusal, or null to accept.
 */
export interface ModerationHooks {
  canPostFreeText?(userId: string): Promise<boolean>;
  extraTextCheck?(text: string, kind: TextKind): Promise<string | null>;
}

/** Display name for other players to see. A name that fails the text filter shows as the anonymous name. */
export function publicName(raw: string | null | undefined): string {
  const name = (raw ?? '').trim();
  if (!name || name.length > 60 || LINK.test(name) || hasBlockedWord(name)) return ANONYMOUS_NAME;
  return name;
}

export async function displayNames(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await db.select('profiles', { user_id: { in: unique } });
  const map = new Map<string, string>(unique.map((id) => [id, ANONYMOUS_NAME]));
  for (const r of rows) map.set(r.user_id, publicName(r.display_name));
  return map;
}

export async function isModerator(db: Db, userId: string): Promise<boolean> {
  return (await selectOne(db, 'moderators', { user_id: userId })) !== null;
}

/** Users who blocked `userId`, or whom `userId` blocked. */
export async function blockedPairs(db: Db, userId: string): Promise<Set<string>> {
  const [mine, theirs] = await Promise.all([db.select('blocks', { blocker_id: userId }), db.select('blocks', { blocked_id: userId })]);
  return new Set([...mine.map((b) => b.blocked_id as string), ...theirs.map((b) => b.blocker_id as string)]);
}
