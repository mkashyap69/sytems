// Pure: the Estimation Gym. One item at a time: read the scenario, guess on the log slider, see the steps, move on.
// Grading is scoreEstimate from @stackopolis/dojo (full credit within 2x of the reference).
import type { EstimationDrill } from '@stackopolis/content-schema';
import { scoreEstimate, type EstimateScore } from '@stackopolis/dojo/estimation';

type Item = EstimationDrill['items'][number];

export interface GymState {
  index: number;
  /** The guess typed or slid to for the item on screen. */
  guess: number | null;
  /** Scores of the items already checked, by item id. */
  scores: Record<string, EstimateScore>;
  /** The item on screen has been checked. */
  checked: boolean;
  finished: boolean;
}

export const initGym = (): GymState => ({ index: 0, guess: null, scores: {}, checked: false, finished: false });

export const setGuess = (s: GymState, guess: number | null): GymState => (s.checked || s.finished ? s : { ...s, guess });

export function checkItem(drill: Pick<EstimationDrill, 'items'>, s: GymState): GymState {
  const item = drill.items[s.index];
  if (!item || s.checked || s.finished || s.guess === null) return s;
  return { ...s, checked: true, scores: { ...s.scores, [item.id]: scoreEstimate(s.guess, item.accepted, item.answer, item.unit) } };
}

export function nextItem(drill: Pick<EstimationDrill, 'items'>, s: GymState): GymState {
  if (!s.checked || s.finished) return s;
  return s.index + 1 >= drill.items.length ? { ...s, finished: true } : { ...s, index: s.index + 1, guess: null, checked: false };
}

export interface GymSummary {
  /** Mean credit over all items, 0 to 1 (an item not reached counts 0). */
  credit: number;
  fullCredit: number;
  total: number;
  byCategory: { category: string; credit: number; count: number }[];
  /** The category with the lowest average, when there is more than one to compare. */
  weakest: string | undefined;
}

export function summarize(drill: Pick<EstimationDrill, 'items'>, s: GymState): GymSummary {
  const total = drill.items.length;
  const cats = new Map<string, { sum: number; count: number }>();
  let sum = 0;
  let full = 0;
  for (const it of drill.items) {
    const credit = s.scores[it.id]?.credit ?? 0;
    sum += credit;
    if (credit >= 1) full++;
    const c = cats.get(it.category) ?? { sum: 0, count: 0 };
    cats.set(it.category, { sum: c.sum + credit, count: c.count + 1 });
  }
  const byCategory = [...cats.entries()].map(([category, c]) => ({ category, credit: c.sum / c.count, count: c.count })).sort((a, b) => a.credit - b.credit || a.category.localeCompare(b.category));
  const weakest = byCategory.length > 1 && byCategory[0]!.credit < 1 ? byCategory[0]!.category : undefined;
  return { credit: total ? sum / total : 0, fullCredit: full, total, byCategory, weakest };
}

export const CATEGORY_LABEL: Record<string, string> = {
  qps: 'Requests per second',
  storage: 'Storage',
  bandwidth: 'Bandwidth',
  cacheSize: 'Cache size',
  servers: 'Number of servers',
  latency: 'Latency',
  availability: 'Availability',
  other: 'Other',
};

export const gymEvent = (drill: Pick<EstimationDrill, 'id'>, summary: Pick<GymSummary, 'credit'>) =>
  ({ type: 'InterviewScored' as const, conceptIds: [`gym:${drill.id}`], score: Math.min(1, Math.max(0, summary.credit)) });

export const itemOf = (drill: Pick<EstimationDrill, 'items'>, s: GymState): Item | undefined => drill.items[s.index];
