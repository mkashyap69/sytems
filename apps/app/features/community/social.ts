// Friends and guilds, the pure parts: friend codes, plain-words rows, and the guild board.
import type { Friend, Guild, GuildBoardRow } from '@stackopolis/api-client';
import { k, t } from '../i18n';

/** Friend and guild codes use letters and digits without look-alikes. Typed codes are cleaned up before sending. */
export function normaliseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export const CODE_LENGTH = 8;

/** A message when the typed code cannot be right, else null. */
export function codeProblem(raw: string): string | null {
  const c = normaliseCode(raw);
  if (!c) return 'Type a code first.';
  if (c.length < CODE_LENGTH) return `A code has ${CODE_LENGTH} letters and digits. This one is shorter.`;
  if (c.length > CODE_LENGTH) return `A code has ${CODE_LENGTH} letters and digits. This one is longer.`;
  return null;
}

const COUNT_KEYS = {
  review: k('community.count.review'),
  building: k('community.count.building'),
  road: k('community.count.road'),
  member: k('community.count.member'),
  seat: k('community.count.seat'),
  level: k('community.count.level'),
  day: k('community.count.day'),
} as const;
/** "3 reviews": the count and the noun, in the active language. */
export const plural = (n: number, noun: keyof typeof COUNT_KEYS): string => t(COUNT_KEYS[noun], { n });

export interface FriendRow {
  id: string;
  name: string;
  line: string;
}

export function friendRow(f: Friend): FriendRow {
  return { id: f.id, name: f.displayName, line: t('community.social.friendLine', { xp: f.weeklyXp, streak: f.streak }) };
}

/** Friends with the most XP this week first. */
export function friendRows(friends: readonly Friend[]): FriendRow[] {
  return [...friends].sort((a, b) => b.weeklyXp - a.weeklyXp || a.displayName.localeCompare(b.displayName)).map(friendRow);
}

export interface GuildRowView {
  memberId: string;
  rank: number;
  name: string;
  role: string;
  xp: string;
  isMe: boolean;
}

export const guildRow = (r: GuildBoardRow): GuildRowView => ({
  memberId: r.memberId,
  rank: r.rank,
  name: r.isMe ? 'You' : r.displayName,
  role: r.role === 'owner' ? 'Owner' : 'Member',
  xp: `${r.weeklyXp} XP`,
  isMe: r.isMe,
});

export interface GuildView {
  name: string;
  code: string;
  size: string;
  total: string;
  rows: GuildRowView[];
  isOwner: boolean;
}

export function guildView(g: Guild): GuildView {
  return {
    name: g.name,
    code: g.joinCode,
    size: `${g.size} of ${g.maxSize} members`,
    total: `${g.totalWeeklyXp} XP together this week`,
    rows: g.board.map(guildRow),
    isOwner: g.role === 'owner',
  };
}

/** Leaving as the owner hands the guild on, so say so first. */
export function leaveWarning(g: Pick<Guild, 'role' | 'size'>): string {
  if (g.role !== 'owner') return 'You will leave this guild. You can join again with its code.';
  return g.size > 1 ? 'You own this guild. If you leave, it passes to its longest-standing member.' : 'You are the only member, so leaving closes the guild.';
}
