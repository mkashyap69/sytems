import { diffDays } from './time';

/** Daily Incident #1 was published on this (UTC) date. */
export const DAILY_INCIDENT_EPOCH = '2026-01-01';

export function dailyIncidentNumber(date: string): number {
  return diffDays(DAILY_INCIDENT_EPOCH, date) + 1;
}

export type ShareKind = 'level-complete' | 'streak-milestone' | 'daily-incident';

export interface ShareStat {
  label: string;
  value: string;
}

/** What the app renders into a share image or text. Plain data: no names, ids or emails. */
export interface SharePayload {
  kind: ShareKind;
  title: string;
  /** Short plain-words line, city metaphor first. */
  line: string;
  stats: ShareStat[];
  /** 0 to 3, or null when the card has no stars. */
  stars: 0 | 1 | 2 | 3 | null;
  /** Current streak in days, or null to hide it. */
  streak: number | null;
  /** Daily Incident only: one cell per goal for the app to draw (a colored square plus a label). */
  cells?: { label: string; result: 'pass' | 'near' | 'fail' }[];
  /** Plain-text fallback, no emoji. */
  text: string;
}

const starsText = (n: number) => `${n} of 3 stars`;
const dayWord = (n: number) => (n === 1 ? 'day' : 'days');

export type ShareInput =
  | { kind: 'level-complete'; levelTitle: string; stars: 1 | 2 | 3; xp: number; streak?: number }
  | { kind: 'streak-milestone'; days: number }
  | {
      kind: 'daily-incident';
      date: string;
      stars: 0 | 1 | 2 | 3;
      costPerMonth: number;
      p99Ms: number;
      goals?: { label: string; passed: boolean; near?: boolean }[];
      streak?: number;
    };

function finish(p: Omit<SharePayload, 'text'>): SharePayload {
  const stats = p.stats.map((s) => `${s.label}: ${s.value}`).join(' | ');
  return { ...p, text: [p.title, p.line, stats].filter(Boolean).join('\n') };
}

/** Build the data for a share card. Pure and deterministic. */
export function buildSharePayload(input: ShareInput): SharePayload {
  switch (input.kind) {
    case 'level-complete': {
      const stats: ShareStat[] = [
        { label: 'Stars', value: starsText(input.stars) },
        { label: 'XP', value: String(input.xp) },
      ];
      if (input.streak && input.streak > 0) stats.push({ label: 'Streak', value: `${input.streak} ${dayWord(input.streak)}` });
      return finish({
        kind: 'level-complete',
        title: `Built: ${input.levelTitle}`,
        line: input.stars === 3 ? 'A clean build: it holds up under load.' : 'Another block in the town, and it works.',
        stats,
        stars: input.stars,
        streak: input.streak ?? null,
      });
    }
    case 'streak-milestone':
      return finish({
        kind: 'streak-milestone',
        title: `${input.days} ${dayWord(input.days)} in a row`,
        line: `The lights have been on for ${input.days} ${dayWord(input.days)} straight.`,
        stats: [{ label: 'Streak', value: `${input.days} ${dayWord(input.days)}` }],
        stars: null,
        streak: input.days,
      });
    case 'daily-incident': {
      const n = dailyIncidentNumber(input.date);
      const cells = input.goals?.map((g) => ({
        label: g.label,
        result: g.passed ? ('pass' as const) : g.near ? ('near' as const) : ('fail' as const),
      }));
      const stats: ShareStat[] = [
        { label: 'Stars', value: starsText(input.stars) },
        { label: 'Cost', value: `${Math.round(input.costPerMonth)} per month` },
        { label: 'Slowest 1 in 100 requests (p99)', value: `${Math.round(input.p99Ms)} ms` },
      ];
      if (input.streak && input.streak > 0) stats.push({ label: 'Streak', value: `${input.streak} ${dayWord(input.streak)}` });
      return finish({
        kind: 'daily-incident',
        title: `Incident #${n}`,
        line:
          input.stars > 0
            ? "The town stayed up through tonight's incident."
            : "Tonight's incident got the better of the town. Try again tomorrow.",
        stats,
        stars: input.stars,
        streak: input.streak ?? null,
        ...(cells ? { cells } : {}),
      });
    }
  }
}
