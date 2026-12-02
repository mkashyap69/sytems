// Teams, the pure parts: invite links (there is no mailer yet, so the admin copies the one-time link), roles, and the
// admin progress dashboard in plain words.
import type { TeamMember, TeamProgress, TeamSummary } from '@stackopolis/api-client';
import { plural } from './social';
import { t } from '../i18n';

export const INVITE_PATH = '/team-invite';

export function inviteLink(token: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}${INVITE_PATH}/${encodeURIComponent(token)}`;
}

/** Accepts a whole link or just the token (what people paste). */
export function tokenFromInput(raw: string): string {
  const t = raw.trim();
  const m = /\/team-invite\/([^/?#\s]+)/.exec(t);
  return m ? decodeURIComponent(m[1]!) : t;
}

export const roleLabel = (r: 'admin' | 'member'): string => (r === 'admin' ? 'Admin' : 'Member');

export interface TeamCard {
  id: string;
  name: string;
  role: string;
  isAdmin: boolean;
  line: string;
  plan: string;
}

export function teamCard(t: TeamSummary): TeamCard {
  const seats = t.seats ?? 0;
  return {
    id: t.id,
    name: t.name,
    role: roleLabel(t.role),
    isAdmin: t.role === 'admin',
    line: plural(t.memberCount, 'member'),
    plan: t.planActive
      ? `Plan active${t.role === 'admin' ? `, ${plural(seats, 'seat')}${t.planExpiresAt ? `, until ${t.planExpiresAt.slice(0, 10)}` : ''}` : ''}`
      : 'No active plan yet. Invites open once seats are set up.',
  };
}

export function memberLine(m: TeamMember): string {
  return `${m.isMe ? 'You' : m.displayName}, ${roleLabel(m.role)}`;
}

const DAY = 86_400_000;
export function lastActive(at: string | null, now: number): string {
  if (!at) return t('community.teams.notActiveYet');
  const days = Math.floor((now - Date.parse(at)) / DAY);
  if (!Number.isFinite(days) || days <= 0) return t('community.teams.activeToday');
  return days === 1 ? t('community.teams.activeYesterday') : t('community.teams.activeDaysAgo', { days });
}

export interface DashboardView {
  summary: { label: string; value: string }[];
  rows: { id: string; name: string; role: string; levels: string; readiness: number; readinessText: string; active: string }[];
}

export function dashboardView(p: TeamProgress, now: number): DashboardView {
  const s = p.summary;
  return {
    summary: [
      { label: 'Members', value: String(s.memberCount) },
      { label: 'Active in the last 7 days', value: String(s.activeLast7Days) },
      { label: 'Average levels done', value: s.averageLevelsDone.toFixed(1) },
      { label: 'Average interview readiness', value: `${Math.round(s.averageReadiness)} of 100` },
    ],
    rows: [...p.members]
      .sort((a, b) => b.readiness - a.readiness || b.levelsDone - a.levelsDone)
      .map((m) => ({
        id: m.memberId,
        name: m.displayName,
        role: roleLabel(m.role),
        levels: plural(m.levelsDone, 'level') + ' done',
        readiness: Math.max(0, Math.min(100, m.readiness)),
        readinessText: `Readiness ${Math.round(m.readiness)} of 100`,
        active: lastActive(m.lastActiveAt, now),
      })),
  };
}
