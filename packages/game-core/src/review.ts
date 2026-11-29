import type { CardState, PlayerState } from './types';
import { retrievability } from './fsrs';
import { DAY_MS } from './time';

export const MORNING_ROUNDS_DEFAULT_COUNT = 8;

export function dueCards(state: PlayerState, now: number): CardState[] {
  return Object.values(state.cards)
    .filter((c) => c.due <= now)
    .sort((a, b) => a.due - b.due || (a.cardId < b.cardId ? -1 : 1));
}

export function cardRetrievability(card: CardState, now: number): number | null {
  if (!card.fsrs || card.lastReview === null) return null;
  return retrievability((now - card.lastReview) / DAY_MS, card.fsrs.stability);
}

export interface MorningRoundsOptions {
  count?: number;
  /** Optional concept -> world id, to interleave across worlds. */
  worldOf?: (conceptId: string) => string | undefined;
}

/**
 * Pick up to N due cards: most overdue first, at most one card per concept until
 * every due concept is represented, then fill. With `worldOf`, round-robin across worlds.
 */
export function morningRounds(state: PlayerState, now: number, opts: MorningRoundsOptions = {}): CardState[] {
  const n = opts.count ?? MORNING_ROUNDS_DEFAULT_COUNT;
  const due = dueCards(state, now);
  const firstPerConcept: CardState[] = [];
  const rest: CardState[] = [];
  const seen = new Set<string>();
  for (const c of due) {
    if (seen.has(c.conceptId)) rest.push(c);
    else {
      seen.add(c.conceptId);
      firstPerConcept.push(c);
    }
  }
  let ordered = firstPerConcept;
  if (opts.worldOf) {
    const buckets = new Map<string, CardState[]>();
    for (const c of firstPerConcept) {
      const k = opts.worldOf(c.conceptId) ?? '';
      const list = buckets.get(k) ?? [];
      list.push(c);
      buckets.set(k, list);
    }
    ordered = [];
    const lists = [...buckets.values()];
    for (let i = 0; ordered.length < firstPerConcept.length; i++) {
      for (const l of lists) {
        const c = l[i];
        if (c) ordered.push(c);
      }
    }
  }
  return [...ordered, ...rest].slice(0, n);
}
